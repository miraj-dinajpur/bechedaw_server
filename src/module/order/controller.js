import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { isValidId } from "../../utils/helpers.js";
import { notify } from "../../utils/notify.js";
import { getOrderByIdFromDB, getOrdersByBuyerFromDB, getOrdersBySellerFromDB, updateOrderInDB, transitionOrderInDB } from "./model.js";
async function enrichOrders(orders) {
  const db = getDB();
  const ids = [...new Set(orders.flatMap((o) => [o.buyerId, o.sellerId]))].filter(isValidId);
  const users = ids.length ? await db.collection("user").find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }).toArray() : [];
  const map = Object.fromEntries(users.map((u) => [String(u._id), { name: u.name, email: u.email, image: u.image || null, businessName: u.businessName || "" }]));
  return orders.map((o) => ({ ...o, buyer: map[String(o.buyerId)] || null, seller: map[String(o.sellerId)] || null }));
}
export async function getMyOrders(req, res) {
  try { res.json({ success: true, items: await enrichOrders(await getOrdersByBuyerFromDB(req.dbUser._id)) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getSellerSales(req, res) {
  try {
    const items = await enrichOrders(await getOrdersBySellerFromDB(req.dbUser._id));
    res.json({ success: true, items });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getOrderById(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid order ID" });
    const order = await getOrderByIdFromDB(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });
    const me = String(req.dbUser._id);
    if (req.dbUser.role !== "admin" && String(order.buyerId) !== me && String(order.sellerId) !== me)
      return res.status(403).json({ success: false, message: "You cannot view this order" });
    const [item] = await enrichOrders([order]);
    res.json({ success: true, item });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function cancelOrder(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid order ID" });
    const order = await getOrderByIdFromDB(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });
    if (String(order.buyerId) !== String(req.dbUser._id)) return res.status(403).json({ success: false, message: "You can only cancel your own orders" });
    if (!["pending"].includes(order.status)) return res.status(400).json({ success: false, message: "Only pending orders can be cancelled" });
    const r = await transitionOrderInDB(order._id, ["pending"], { status: "cancelled", updatedAt: new Date() });
    if (!r.modifiedCount) return res.status(400).json({ success: false, message: "Order cannot be cancelled now" });
    await notify(order.sellerId, "Order cancelled", `Order for "${order.listingTitle}" was cancelled by the buyer.`, "warning");
    res.json({ success: true, message: "Order cancelled" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function markDelivered(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid order ID" });
    const order = await getOrderByIdFromDB(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });
    const me = String(req.dbUser._id);
    if (String(order.buyerId) !== me && String(order.sellerId) !== me) return res.status(403).json({ success: false, message: "You cannot update this order" });
    if (order.status !== "shipped") return res.status(400).json({ success: false, message: "Order must be shipped before it can be delivered" });
    const r = await transitionOrderInDB(order._id, ["shipped"], { status: "delivered", updatedAt: new Date() });
    if (!r.modifiedCount) return res.status(400).json({ success: false, message: "Order cannot be delivered in its current state" });
    await notify(order.sellerId, "Order delivered", `"${order.listingTitle}" was marked as delivered. You can request a review goodness later via buyer reviews.`, "success");
    res.json({ success: true, message: "Order marked as delivered" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function sellerShipOrder(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid order ID" });
    const order = await getOrderByIdFromDB(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });
    if (String(order.sellerId) !== String(req.dbUser._id)) return res.status(403).json({ success: false, message: "You can only ship your own sales" });
    if (order.status !== "confirmed") return res.status(400).json({ success: false, message: "Only confirmed (paid) orders can be shipped" });
    const r = await transitionOrderInDB(order._id, ["confirmed"], { status: "shipped", updatedAt: new Date() });
    if (!r.modifiedCount) return res.status(400).json({ success: false, message: "Order cannot be shipped now" });
    await notify(order.buyerId, "Order shipped", `"${order.listingTitle}" has been shipped by the seller.`, "info");
    res.json({ success: true, message: "Order marked as shipped" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
