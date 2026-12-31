import Stripe from "stripe";
import { getDB } from "../../config/db.js";
import { isValidId } from "../../utils/helpers.js";
import { notify } from "../../utils/notify.js";
import { getListingByIdFromDB, updateListingInDB } from "../listing/model.js";
import { createOrderInDB, getOrderByIdFromDB, updateOrderInDB, findActiveOrderForListing } from "../order/model.js";
import { createPaymentInDB, getPaymentBySessionInDB, getPaymentByOrderInDB, getPaymentsByBuyerInDB, updatePaymentBySessionInDB } from "./model.js";
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
const clientUrl = () => (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/+$/, "");
// Buy Now: amount + seller always from DB. Creates pending order + payment, then Stripe session.
export async function createCheckout(req, res) {
  try {
    if (!stripe) return res.status(503).json({ success: false, message: "Stripe is not configured on the server" });
    const { listingId, shippingAddress } = req.body || {};
    if (!isValidId(listingId)) return res.status(400).json({ success: false, message: "Valid listingId is required" });
    if (!shippingAddress?.trim()) return res.status(400).json({ success: false, message: "Shipping address is required" });
    const listing = await getListingByIdFromDB(listingId);
    if (!listing || !["approved", "active"].includes(listing.status) || listing.isActive === false)
      return res.status(404).json({ success: false, message: "Listing is not available for purchase" });
    const buyerId = String(req.dbUser._id);
    if (String(listing.sellerId) === buyerId) return res.status(400).json({ success: false, message: "You cannot buy your own listing" });
    const existingActive = await findActiveOrderForListing(buyerId, listing._id);
    if (existingActive) return res.status(409).json({ success: false, message: "You already have an active order for this item", orderId: String(existingActive._id) });
    const amount = Number(listing.price);
    const now = new Date();
    const orderDoc = {
      buyerId, sellerId: String(listing.sellerId), listingId: String(listing._id),
      listingTitle: listing.title, listingImage: listing.images?.[0] || "",
      amount, status: "pending", paymentStatus: "unpaid",
      shippingAddress: shippingAddress.trim(), createdAt: now, updatedAt: now,
    };
    const orderRes = await createOrderInDB(orderDoc);
    const orderId = String(orderRes.insertedId);
    const paymentDoc = {
      orderId, buyerId, sellerId: String(listing.sellerId), listingId: String(listing._id),
      transactionId: null, sessionId: null, amount, currency: "usd", method: "stripe",
      status: "pending", gatewayResponse: null, createdAt: now,
    };
    const payRes = await createPaymentInDB(paymentDoc);
    let session;
    try {
      session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: req.dbUser.email || undefined,
        line_items: [{
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(amount * 100),
            product_data: { name: listing.title, images: listing.images?.slice(0, 1) || [] },
          },
        }],
        success_url: `${clientUrl()}/payment-success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${clientUrl()}/payment-cancel?orderId=${orderId}`,
        metadata: { orderId, listingId: String(listing._id), buyerId, sellerId: String(listing.sellerId), productTitle: listing.title },
        client_reference_id: orderId,
      });
    } catch (e) {
      await getDB().collection("payments").updateOne({ _id: payRes.insertedId }, { $set: { status: "failed", gatewayResponse: { error: e.message } } });
      await updateOrderInDB(orderId, { status: "cancelled", paymentStatus: "failed" });
      return res.status(502).json({ success: false, message: "Stripe session creation failed" });
    }
    await getDB().collection("payments").updateOne({ _id: payRes.insertedId }, { $set: { sessionId: session.id, transactionId: session.id } });
    res.json({ success: true, url: session.url, sessionId: session.id, orderId });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
// Server-side verification (NO webhook, per assignment helper): retrieve session from Stripe,
// verify ownership + amount, then idempotently flip pending -> paid.
export async function checkoutVerify(req, res) {
  try {
    if (!stripe) return res.status(503).json({ success: false, message: "Stripe is not configured" });
    const { sessionId } = req.body || {};
    if (!sessionId) return res.status(400).json({ success: false, message: "Session ID is required" });
    const payment = await getPaymentBySessionInDB(sessionId);
    if (!payment) return res.status(404).json({ success: false, message: "Payment record not found for this session" });
    if (String(payment.buyerId) !== String(req.dbUser._id)) return res.status(403).json({ success: false, message: "This session does not belong to you" });
    if (payment.status === "paid") return res.json({ success: true, message: "Payment already verified", alreadyVerified: true, orderId: payment.orderId });
    let session;
    try { session = await stripe.checkout.sessions.retrieve(sessionId); }
    catch { return res.status(400).json({ success: false, message: "Invalid session ID" }); }
    if (session.status !== "complete" || session.payment_status !== "paid") {
      // Keep pending so it can be re-checked; never fake-fail a paid-later session
      if (session.status === "expired") await updatePaymentBySessionInDB(sessionId, { status: "failed", gatewayResponse: { status: session.status, payment_status: session.payment_status } });
      return res.status(400).json({ success: false, message: "Payment is not completed yet", stripeStatus: session.status, paymentStatus: session.payment_status });
    }
    const meta = session.metadata || {};
    const expectedAmount = Math.round(Number(payment.amount) * 100);
    if (meta.buyerId && String(meta.buyerId) !== String(req.dbUser._id)) return res.status(403).json({ success: false, message: "Session owner mismatch" });
    if (String(meta.orderId) !== String(payment.orderId)) return res.status(400).json({ success: false, message: "Order mismatch" });
    if (session.amount_total !== expectedAmount || (session.currency && session.currency.toLowerCase() !== "usd"))
      return res.status(400).json({ success: false, message: "Amount/currency mismatch - payment not accepted" });
    const transactionId = typeof session.payment_intent === "string" ? session.payment_intent : session.id;
    const upd = await getDB().collection("payments").updateOne(
      { sessionId, status: "pending" },
      { $set: { status: "paid", transactionId, gatewayResponse: { status: session.status, payment_status: session.payment_status, customer_email: session.customer_email, payment_intent: session.payment_intent }, paidAt: new Date() } }
    );
    if (!upd.modifiedCount) {
      const again = await getPaymentBySessionInDB(sessionId);
      if (again?.status === "paid") return res.json({ success: true, message: "Payment already verified", alreadyVerified: true, orderId: payment.orderId });
      return res.status(409).json({ success: false, message: "Payment record could not be updated" });
    }
    await updateOrderInDB(payment.orderId, { status: "confirmed", paymentStatus: "paid", updatedAt: new Date() });
    // Mark listing sold so it cannot be bought twice
    try { await updateListingInDB(payment.listingId, { status: "sold", updatedAt: new Date() }); } catch { /* listing may already be sold/deleted */ }
    await notify(payment.sellerId, "New sale!", `Payment received for "${meta.productTitle || "your listing"}". Please ship the item.`, "success");
    await notify(payment.buyerId, "Payment successful", "Your payment was verified. The seller will ship your item soon.", "success");
    res.json({ success: true, message: "Payment verified successfully", orderId: payment.orderId });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
// Re-sync a pending order's payment from Stripe (safe retry / polling endpoint)
export async function syncPayment(req, res) {
  try {
    if (!stripe) return res.status(503).json({ success: false, message: "Stripe is not configured" });
    const orderId = req.params.orderId;
    if (!isValidId(orderId)) return res.status(400).json({ success: false, message: "Invalid order ID" });
    const order = await getOrderByIdFromDB(orderId);
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });
    const me = String(req.dbUser._id);
    if (req.dbUser.role !== "admin" && String(order.buyerId) !== me && String(order.sellerId) !== me)
      return res.status(403).json({ success: false, message: "Not your order" });
    const payment = await getPaymentByOrderInDB(orderId);
    if (!payment) return res.status(404).json({ success: false, message: "Payment not found" });
    if (payment.status === "paid") return res.json({ success: true, status: "paid", order });
    if (!payment.sessionId) return res.json({ success: true, status: payment.status, order });
    const session = await stripe.checkout.sessions.retrieve(payment.sessionId);
    if (session.status === "complete" && session.payment_status === "paid" && String(session.metadata?.buyerId || "") === String(order.buyerId)) {
      return checkoutVerify({ body: { sessionId: payment.sessionId }, dbUser: { _id: order.buyerId } }, res);
    }
    res.json({ success: true, status: payment.status, stripeStatus: session.status, order });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getMyPayments(req, res) {
  try { res.json({ success: true, items: await getPaymentsByBuyerInDB(req.dbUser._id) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
