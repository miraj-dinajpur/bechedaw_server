import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { isValidId } from "../../utils/helpers.js";
import { notify } from "../../utils/notify.js";
import { buildListingQuery, sortOption, queryListings, getListingByIdFromDB, createListingInDB, updateListingInDB, deleteListingFromDB, getSellerListingsFromDB, incrementViews, featuredListings, distinctLocations, PUBLIC_STATUSES } from "./model.js";
// Attach category name + seller name for display (single $lookup-free enrichment)
async function enrich(items, db) {
  db = db || getDB();
  const catIds = [...new Set(items.map((i) => String(i.categoryId)))].filter(isValidId);
  const cats = catIds.length ? await db.collection("categories").find({ _id: { $in: catIds.map((id) => new ObjectId(id)) } }).toArray() : [];
  const catMap = Object.fromEntries(cats.map((c) => [String(c._id), c.name]));
  const sellerIds = [...new Set(items.map((i) => String(i.sellerId)))].filter(isValidId);
  const sellers = sellerIds.length ? await db.collection("user").find({ _id: { $in: sellerIds.map((id) => new ObjectId(id)) } }).toArray() : [];
  const sellerMap = Object.fromEntries(sellers.map((x) => [String(x._id), { name: x.name, businessName: x.businessName || x.name, image: x.image || null }]));
  return items.map((i) => ({ ...i, categoryName: catMap[String(i.categoryId)] || i.categoryName || "General", seller: sellerMap[String(i.sellerId)] || null }));
}
export async function getListings(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(24, Math.max(1, parseInt(req.query.limit) || 12));
    const filter = buildListingQuery(req.query);
    const data = await queryListings(filter, sortOption(req.query.sort), page, limit);
    data.items = await enrich(data.items, getDB());
    res.json({ success: true, ...data });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getFeatured(req, res) {
  try {
    let items = await featuredListings(8);
    if (items.length < 4) { // fall back to most-viewed approved so homepage is never blank
      const extra = await queryListings({ status: { $in: PUBLIC_STATUSES }, isActive: { $ne: false } }, { views: -1 }, 1, 8);
      const seen = new Set(items.map((i) => String(i._id)));
      items = [...items, ...extra.items.filter((i) => !seen.has(String(i._id)))].slice(0, 8);
    }
    res.json({ success: true, items: await enrich(items, getDB()) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getLocations(req, res) {
  try { res.json({ success: true, locations: (await distinctLocations()).filter(Boolean) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getListingById(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid listing ID" });
    const listing = await getListingByIdFromDB(req.params.id);
    if (!listing) return res.status(404).json({ success: false, message: "Listing not found" });
    const isOwner = req.dbUser && String(listing.sellerId) === String(req.dbUser._id);
    const isAdmin = req.dbUser?.role === "admin";
    if (!PUBLIC_STATUSES.includes(listing.status) && !isOwner && !isAdmin) return res.status(404).json({ success: false, message: "Listing not found" });
    if (PUBLIC_STATUSES.includes(listing.status)) await incrementViews(listing._id);
    const [item] = await enrich([{ ...listing, views: (listing.views || 0) + 1 }], getDB());
    // seller reviews summary
    const db = getDB();
    const ratingAgg = await db.collection("reviews").aggregate([
      { $match: { sellerId: String(listing.sellerId) } },
      { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]).toArray();
    res.json({ success: true, item, sellerRating: ratingAgg[0] ? { avg: Math.round(ratingAgg[0].avg * 10) / 10, count: ratingAgg[0].count } : { avg: 0, count: 0 } });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
const CONDITIONS = ["new", "like-new", "used", "refurbished"];
export async function createListing(req, res) {
  try {
    const { title, description, categoryId, condition, price, location, images } = req.body || {};
    if (!title?.trim() || !description?.trim()) return res.status(400).json({ success: false, message: "Title and description are required" });
    if (!isValidId(categoryId)) return res.status(400).json({ success: false, message: "Please select a valid category" });
    if (!CONDITIONS.includes(condition)) return res.status(400).json({ success: false, message: "Please select a valid condition" });
    const p = Number(price);
    if (!p || p <= 0) return res.status(400).json({ success: false, message: "Valid price is required" });
    if (!location?.trim()) return res.status(400).json({ success: false, message: "Location is required" });
    if (!Array.isArray(images) || !images.length) return res.status(400).json({ success: false, message: "At least one image is required" });
    const doc = {
      title: title.trim(), description: description.trim(), categoryId: String(categoryId), condition,
      price: p, location: location.trim(), images: images.slice(0, 6),
      sellerId: String(req.dbUser._id), status: "pending", isFeatured: false, isActive: true,
      views: 0, createdAt: new Date(), updatedAt: new Date(),
    };
    const r = await createListingInDB(doc);
    res.status(201).json({ success: true, message: "Listing submitted for admin approval", insertedId: r.insertedId });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getMyListings(req, res) {
  try {
    const items = await getSellerListingsFromDB(req.dbUser._id);
    res.json({ success: true, items: await enrich(items, getDB()) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function updateMyListing(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid listing ID" });
    const listing = await getListingByIdFromDB(req.params.id);
    if (!listing) return res.status(404).json({ success: false, message: "Listing not found" });
    if (String(listing.sellerId) !== String(req.dbUser._id)) return res.status(403).json({ success: false, message: "You can only edit your own listings" });
    const allowed = ["title", "description", "categoryId", "condition", "price", "location", "images"];
    const data = {};
    for (const k of allowed) if (req.body[k] !== undefined) data[k] = k === "price" ? Number(req.body[k]) : req.body[k];
    if (data.price !== undefined && (!data.price || data.price <= 0)) return res.status(400).json({ success: false, message: "Valid price is required" });
    // Editing an approved listing sends it back to pending for re-moderation unless already sold
    if (["approved", "active"].includes(listing.status)) data.status = "pending";
    data.isFeatured = listing.status === "sold" ? listing.isFeatured : (["approved","active"].includes(listing.status) ? false : listing.isFeatured);
    data.updatedAt = new Date();
    await updateListingInDB(req.params.id, data);
    res.json({ success: true, message: "Listing updated" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function deleteMyListing(req, res) {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid listing ID" });
    const listing = await getListingByIdFromDB(req.params.id);
    if (!listing) return res.status(404).json({ success: false, message: "Listing not found" });
    if (String(listing.sellerId) !== String(req.dbUser._id)) return res.status(403).json({ success: false, message: "You can only delete your own listings" });
    // Historical orders keep their title/price snapshot, so deleting the listing is safe.
    await deleteListingFromDB(req.params.id);
    res.json({ success: true, message: "Listing deleted" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export { notify };
