import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { isValidId, cleanUser } from "../../utils/helpers.js";
import { getUserByIdFromDB, updateUserInDB, toggleWishlistInDB } from "./model.js";
export async function getMe(req, res) {
  const fresh = await getUserByIdFromDB(req.dbUser._id);
  res.json({ success: true, user: cleanUser(fresh || req.dbUser) });
}
export async function updateMe(req, res) {
  try {
    const allowed = {};
    for (const k of ["name", "phone", "address", "image", "businessName", "businessDescription"])
      if (req.body[k] !== undefined) allowed[k] = req.body[k];
    // role/status can never be self-updated
    allowed.updatedAt = new Date();
    await updateUserInDB(req.dbUser._id, allowed);
    const fresh = await getUserByIdFromDB(req.dbUser._id);
    res.json({ success: true, user: cleanUser(fresh) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getMyStats(req, res) {
  try {
    const db = getDB();
    const buyerId = String(req.dbUser._id);
    const [agg] = await db.collection("orders").aggregate([
      { $match: { buyerId, paymentStatus: "paid" } },
      { $group: { _id: null, spent: { $sum: "$amount" } } },
    ]).toArray();
    const totalOrders = await db.collection("orders").countDocuments({ buyerId });
    const recentOrders = await db.collection("orders").find({ buyerId }).sort({ createdAt: -1 }).limit(5).toArray();
    const recentReviews = await db.collection("reviews").find({ reviewerId: buyerId }).sort({ createdAt: -1 }).limit(5).toArray();
    res.json({ success: true, stats: { totalOrders, totalSpent: agg?.spent || 0, wishlistCount: (req.dbUser.wishlist || []).length }, recentOrders, recentReviews });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function toggleWishlist(req, res) {
  try {
    if (!isValidId(req.body?.listingId)) return res.status(400).json({ success: false, message: "Valid listingId is required" });
    const r = await toggleWishlistInDB(req.dbUser._id, req.body.listingId);
    res.json({ success: true, ...r });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getWishlist(req, res) {
  try {
    const db = getDB();
    const ids = (req.dbUser.wishlist || []).map(String).filter(isValidId);
    const items = ids.length ? await db.collection("listings").find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }).toArray() : [];
    // enrich category names
    const catIds = [...new Set(items.map((i) => String(i.categoryId)))].filter(isValidId);
    const cats = catIds.length ? await db.collection("categories").find({ _id: { $in: catIds.map((id) => new ObjectId(id)) } }).toArray() : [];
    const catMap = Object.fromEntries(cats.map((c) => [String(c._id), c.name]));
    res.json({ success: true, items: items.map((i) => ({ ...i, categoryName: catMap[String(i.categoryId)] || "General" })) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getPublicSeller(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid user ID" });
    const db = getDB();
    const seller = await getUserByIdFromDB(req.params.id);
    if (!seller) return res.status(404).json({ success: false, message: "User not found" });
    const [agg] = await db.collection("reviews").aggregate([
      { $match: { sellerId: String(seller._id) } }, { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]).toArray();
    const listingsCount = await db.collection("listings").countDocuments({ sellerId: String(seller._id), status: { $in: ["approved", "active"] } });
    res.json({ success: true, seller: { _id: String(seller._id), name: seller.name, businessName: seller.businessName || seller.name, image: seller.image || null, role: seller.role, sellerStatus: seller.sellerStatus, createdAt: seller.createdAt }, rating: agg ? { avg: Math.round(agg.avg * 10) / 10, count: agg.count } : { avg: 0, count: 0 }, listingsCount });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getNotifications(req, res) {
  try {
    const items = await getDB().collection("notifications").find({ userId: String(req.dbUser._id) }).sort({ createdAt: -1 }).limit(30).toArray();
    res.json({ success: true, items });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function markNotificationsRead(req, res) {
  try {
    await getDB().collection("notifications").updateMany({ userId: String(req.dbUser._id) }, { $set: { isRead: true } });
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}

export async function getSellerStats(req, res) {
  try {
    const db = getDB();
    const sellerId = String(req.dbUser._id);
    const [rev] = await db.collection("payments").aggregate([
      { $match: { sellerId, status: "paid" } }, { $group: { _id: null, total: { $sum: "$amount" } } },
    ]).toArray();
    const byStatus = await db.collection("listings").aggregate([
      { $match: { sellerId } }, { $group: { _id: "$status", n: { $sum: 1 } } },
    ]).toArray();
    const monthlySales = await db.collection("orders").aggregate([
      { $match: { sellerId, paymentStatus: "paid" } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, total: { $sum: "$amount" }, n: { $sum: 1 } } },
      { $sort: { _id: 1 } }, { $limit: 12 },
    ]).toArray();
    const totalOrders = await db.collection("orders").countDocuments({ sellerId });
    const pendingShipments = await db.collection("orders").countDocuments({ sellerId, status: "confirmed", paymentStatus: "paid" });
    const totalListings = await db.collection("listings").countDocuments({ sellerId });
    const recentOrders = await db.collection("orders").find({ sellerId }).sort({ createdAt: -1 }).limit(5).toArray();
    res.json({ success: true, stats: { totalListings, totalOrders, totalRevenue: rev?.total || 0, pendingShipments, listingStatus: byStatus, monthlySales }, recentOrders });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
