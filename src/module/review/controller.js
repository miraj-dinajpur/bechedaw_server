import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { isValidId } from "../../utils/helpers.js";
import { notify } from "../../utils/notify.js";
import { getOrderByIdFromDB } from "../order/model.js";
import { createReviewInDB, getReviewByOrderInDB, getReviewsByReviewerInDB, getReviewsBySellerInDB } from "./model.js";
async function enrich(reviews) {
  const db = getDB();
  const ids = [...new Set(reviews.map((r) => String(r.reviewerId)))].filter(isValidId);
  const users = ids.length ? await db.collection("user").find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }).toArray() : [];
  const map = Object.fromEntries(users.map((u) => [String(u._id), { name: u.name, image: u.image || null }]));
  return reviews.map((r) => ({ ...r, reviewer: map[String(r.reviewerId)] || null }));
}
export async function createReview(req, res) {
  try {
    const { orderId, rating, comment } = req.body || {};
    if (!isValidId(orderId)) return res.status(400).json({ success: false, message: "Valid orderId is required" });
    const r = Number(rating);
    if (!r || r < 1 || r > 5) return res.status(400).json({ success: false, message: "Rating must be between 1 and 5" });
    const order = await getOrderByIdFromDB(orderId);
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });
    if (String(order.buyerId) !== String(req.dbUser._id)) return res.status(403).json({ success: false, message: "Only the buyer of this order can review it" });
    if (order.status !== "delivered") return res.status(400).json({ success: false, message: "You can review only delivered orders" });
    const existing = await getReviewByOrderInDB(orderId);
    if (existing) return res.status(409).json({ success: false, message: "You already reviewed this order" });
    const doc = {
      orderId: String(orderId), reviewerId: String(req.dbUser._id), sellerId: String(order.sellerId),
      listingId: String(order.listingId), rating: r, comment: (comment || "").trim().slice(0, 500), createdAt: new Date(),
    };
    const result = await createReviewInDB(doc);
    await notify(order.sellerId, "New review", `You received a ${r}-star review for "${order.listingTitle}".`, "success");
    res.status(201).json({ success: true, insertedId: result.insertedId });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getMyReviews(req, res) {
  try { res.json({ success: true, items: await enrich(await getReviewsByReviewerInDB(req.dbUser._id)) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getSellerReviews(req, res) {
  try {
    if (!isValidId(req.params.sellerId)) return res.status(400).json({ success: false, message: "Invalid seller ID" });
    res.json({ success: true, items: await enrich(await getReviewsBySellerInDB(req.params.sellerId)) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getReviewForOrder(req, res) {
  try {
    const r = await getReviewByOrderInDB(req.params.orderId);
    res.json({ success: true, item: r });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
