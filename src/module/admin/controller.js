import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { isValidId, cleanUser } from "../../utils/helpers.js";
import { notify } from "../../utils/notify.js";
import { getApplicationsFromDB, getApplicationByIdFromDB, updateApplicationInDB } from "../sellerApplication/model.js";
import { getListingByIdFromDB, updateListingInDB, deleteListingFromDB } from "../listing/model.js";
import { usersColl, listingsColl, ordersColl, paymentsColl } from "./model.js";

export async function getStats(req, res) {
  try {
    const db = getDB();
    const [totalUsers, totalSellers, pendingSellers, totalListings, totalOrders, revenueAgg] = await Promise.all([
      usersColl().countDocuments({}),
      usersColl().countDocuments({ role: "seller" }),
      db.collection("sellerApplications").countDocuments({ status: "pending" }),
      listingsColl().countDocuments({}),
      ordersColl().countDocuments({}),
      paymentsColl().aggregate([{ $match: { status: "paid" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]).toArray(),
    ]);
    const listingStatus = await listingsColl().aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]).toArray();
    const monthlyOrders = await ordersColl().aggregate([
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, n: { $sum: 1 } } },
      { $sort: { _id: 1 } }, { $limit: 12 },
    ]).toArray();
    const monthlyListings = await listingsColl().aggregate([
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, n: { $sum: 1 } } },
      { $sort: { _id: 1 } }, { $limit: 12 },
    ]).toArray();
    const monthlyRevenue = await paymentsColl().aggregate([
      { $match: { status: "paid" } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, total: { $sum: "$amount" } } },
      { $sort: { _id: 1 } }, { $limit: 12 },
    ]).toArray();
    const popularCategories = await listingsColl().aggregate([
      { $group: { _id: "$categoryId", n: { $sum: 1 } } },
      { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "cat" } },
      { $project: { _id: 0, n: 1, name: { $ifNull: [{ $arrayElemAt: ["$cat.name", 0] }, "General"] } } },
      { $sort: { n: -1 } }, { $limit: 6 },
    ]).toArray().catch(async () => {
      // categoryId stored as string; fallback manual count via categories collection names
      const cats = await db.collection("categories").find({}).toArray();
      const out = [];
      for (const c of cats) out.push({ name: c.name, n: await listingsColl().countDocuments({ categoryId: String(c._id) }) });
      return out.sort((a, b) => b.n - a.n).slice(0, 6);
    });
    const sellerApprovalTrend = await db.collection("sellerApplications").aggregate([
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, n: { $sum: 1 } } },
      { $sort: { _id: 1 } }, { $limit: 12 },
    ]).toArray();
    res.json({ success: true, stats: {
      totalUsers, totalSellers, pendingSellers, totalListings, totalOrders,
      totalRevenue: revenueAgg[0]?.total || 0, listingStatus, monthlyOrders,
      monthlyListings, monthlyRevenue, popularCategories, sellerApprovalTrend,
    }});
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getUsers(req, res) {
  try {
    const { search, role } = req.query;
    const filter = {};
    if (role) filter.role = role;
    if (search) filter.$or = [{ name: { $regex: search, $options: "i" } }, { email: { $regex: search, $options: "i" } }];
    const items = await usersColl().find(filter).sort({ createdAt: -1 }).limit(100).toArray();
    res.json({ success: true, items: items.map((u) => ({ ...cleanUser(u), isBanned: !!u.isBanned, createdAt: u.createdAt })) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function setUserBanned(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid user ID" });
    if (String(req.params.id) === String(req.dbUser._id)) return res.status(400).json({ success: false, message: "You cannot ban yourself" });
    const target = await usersColl().findOne({ _id: new ObjectId(req.params.id) });
    if (!target) return res.status(404).json({ success: false, message: "User not found" });
    await usersColl().updateOne({ _id: target._id }, { $set: { isBanned: !!req.body.banned, updatedAt: new Date() } });
    await notify(target._id, req.body.banned ? "Account banned" : "Account restored", req.body.banned ? "Your account has been banned by an admin." : "Your account has been restored.", "warning");
    res.json({ success: true, message: req.body.banned ? "User banned" : "User unbanned" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function promoteToSeller(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid user ID" });
    const target = await usersColl().findOne({ _id: new ObjectId(req.params.id) });
    if (!target) return res.status(404).json({ success: false, message: "User not found" });
    if (target.role === "admin") return res.status(400).json({ success: false, message: "Cannot promote an admin" });
    await usersColl().updateOne({ _id: target._id }, { $set: { role: "seller", sellerStatus: "approved", updatedAt: new Date() } });
    await notify(target._id, "Seller approved", "You are now an approved seller. You can create listings.", "success");
    res.json({ success: true, message: "User promoted to approved seller" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getSellers(req, res) {
  try {
    const { status } = req.query;
    const filter = { role: "seller" };
    if (status) filter.sellerStatus = status;
    const items = await usersColl().find(filter).sort({ createdAt: -1 }).limit(100).toArray();
    res.json({ success: true, items: items.map((u) => ({ ...cleanUser(u), isBanned: !!u.isBanned, createdAt: u.createdAt })) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getApplications(req, res) {
  try {
    const items = await getApplicationsFromDB(req.query.status || undefined);
    const db = getDB();
    const ids = [...new Set(items.map((a) => String(a.userId)))].filter(isValidId);
    const users = ids.length ? await db.collection("user").find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }).toArray() : [];
    const map = Object.fromEntries(users.map((u) => [String(u._id), { name: u.name, email: u.email, image: u.image || null, role: u.role, sellerStatus: u.sellerStatus }]));
    res.json({ success: true, items: items.map((a) => ({ ...a, applicant: map[String(a.userId)] || null })) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function reviewApplication(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid application ID" });
    const app = await getApplicationByIdFromDB(req.params.id);
    if (!app) return res.status(404).json({ success: false, message: "Application not found" });
    const approve = req.body.action === "approve";
    const reviewedAt = new Date();
    await updateApplicationInDB(app._id, { status: approve ? "approved" : "rejected", reviewedBy: String(req.dbUser._id), reviewedAt });
    if (approve) {
      await usersColl().updateOne({ _id: new ObjectId(app.userId) }, { $set: { role: "seller", sellerStatus: "approved", businessName: app.businessName, businessDescription: app.businessDescription, updatedAt: reviewedAt } });
    } else {
      await usersColl().updateOne({ _id: new ObjectId(app.userId) }, { $set: { sellerStatus: "rejected", updatedAt: reviewedAt } });
    }
    await notify(app.userId, approve ? "Seller application approved" : "Seller application rejected",
      approve ? "Congratulations! You are now an approved seller." : "Your seller application was rejected. You remain a buyer and may reapply.", approve ? "success" : "warning");
    res.json({ success: true, message: approve ? "Application approved" : "Application rejected" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getAdminListings(req, res) {
  try {
    const { search, status, categoryId } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (categoryId) filter.categoryId = categoryId;
    if (search) filter.$or = [{ title: { $regex: search, $options: "i" } }, { description: { $regex: search, $options: "i" } }];
    const items = await listingsColl().find(filter).sort({ createdAt: -1 }).limit(100).toArray();
    const db = getDB();
    const catIds = [...new Set(items.map((i) => String(i.categoryId)))].filter(isValidId);
    const cats = catIds.length ? await db.collection("categories").find({ _id: { $in: catIds.map((id) => new ObjectId(id)) } }).toArray() : [];
    const catMap = Object.fromEntries(cats.map((c) => [String(c._id), c.name]));
    res.json({ success: true, items: items.map((i) => ({ ...i, categoryName: catMap[String(i.categoryId)] || "General" })) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function setListingStatus(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid listing ID" });
    const listing = await getListingByIdFromDB(req.params.id);
    if (!listing) return res.status(404).json({ success: false, message: "Listing not found" });
    const { status, isFeatured } = req.body || {};
    const data = { updatedAt: new Date() };
    if (status) {
      if (!["pending", "approved", "rejected", "sold", "active"].includes(status)) return res.status(400).json({ success: false, message: "Invalid status" });
      data.status = status;
    }
    if (isFeatured !== undefined) data.isFeatured = !!isFeatured && (status ? status !== "rejected" : listing.status !== "rejected");
    await updateListingInDB(listing._id, data);
    if (status === "approved") await notify(listing.sellerId, "Listing approved", `"${listing.title}" is now live on the marketplace.`, "success");
    if (status === "rejected") await notify(listing.sellerId, "Listing rejected", `"${listing.title}" was rejected by an admin.`, "warning");
    res.json({ success: true, message: "Listing updated" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function removeListing(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid listing ID" });
    const listing = await getListingByIdFromDB(req.params.id);
    if (!listing) return res.status(404).json({ success: false, message: "Listing not found" });
    await deleteListingFromDB(listing._id);
    await notify(listing.sellerId, "Listing removed", `"${listing.title}" was removed by an admin.`, "warning");
    res.json({ success: true, message: "Listing removed" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getAdminOrders(req, res) {
  try {
    const { search, status, paymentStatus } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (paymentStatus) filter.paymentStatus = paymentStatus;
    const items = await ordersColl().find(filter).sort({ createdAt: -1 }).limit(100).toArray();
    let out = items;
    if (search) out = items.filter((o) => String(o._id).includes(search) || String(o.buyerId).includes(search) || (o.listingTitle || "").toLowerCase().includes(search.toLowerCase()));
    res.json({ success: true, items: out });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function refundOrder(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid order ID" });
    const order = await ordersColl().findOne({ _id: new ObjectId(req.params.id) });
    if (!order) return res.status(404).json({ success: false, message: "Order not found" });
    if (order.paymentStatus !== "paid") return res.status(400).json({ success: false, message: "Only paid orders can be refunded" });
    await ordersColl().updateOne({ _id: order._id }, { $set: { status: "refunded", paymentStatus: "refunded", updatedAt: new Date() } });
    await paymentsColl().updateOne({ orderId: String(order._id) }, { $set: { status: "refunded" } });
    await notify(order.buyerId, "Order refunded", `Order for "${order.listingTitle}" was refunded by admin.`, "warning");
    res.json({ success: true, message: "Order refunded" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getTransactions(req, res) {
  try {
    const db = getDB();
    const items = await paymentsColl().find({}).sort({ createdAt: -1 }).limit(100).toArray();
    const ids = [...new Set(items.flatMap((p) => [p.buyerId, p.sellerId]))].filter(isValidId);
    const users = ids.length ? await db.collection("user").find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }).toArray() : [];
    const map = Object.fromEntries(users.map((u) => [String(u._id), { name: u.name, email: u.email }]));
    res.json({ success: true, items: items.map((p) => ({ ...p, buyer: map[String(p.buyerId)] || null, seller: map[String(p.sellerId)] || null })) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getAdminReviews(req, res) {
  try {
    const items = await getDB().collection("reviews").find({}).sort({ createdAt: -1 }).limit(100).toArray();
    res.json({ success: true, items });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function deleteReview(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid review ID" });
    const r = await getDB().collection("reviews").deleteOne({ _id: new ObjectId(req.params.id) });
    if (!r.deletedCount) return res.status(404).json({ success: false, message: "Review not found" });
    res.json({ success: true, message: "Review removed" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
