import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
const coll = () => getDB().collection("listings");
export const PUBLIC_STATUSES = ["approved", "active"];
export function buildListingQuery(q) {
  const filter = { status: { $in: PUBLIC_STATUSES }, isActive: { $ne: false } };
  if (q.search) filter.$or = [{ title: { $regex: q.search, $options: "i" } }, { description: { $regex: q.search, $options: "i" } }];
  if (q.categoryId) filter.categoryId = q.categoryId;
  if (q.condition) filter.condition = q.condition;
  if (q.location) filter.location = { $regex: q.location, $options: "i" };
  const price = {};
  if (q.minPrice !== undefined && q.minPrice !== "") price.$gte = Number(q.minPrice);
  if (q.maxPrice !== undefined && q.maxPrice !== "") price.$lte = Number(q.maxPrice);
  if (Object.keys(price).length) filter.price = price;
  return filter;
}
export function sortOption(sort) {
  switch (sort) {
    case "price_asc": return { price: 1 };
    case "price_desc": return { price: -1 };
    case "popular": return { views: -1 };
    default: return { createdAt: -1 };
  }
}
export async function queryListings(filter, sort, page = 1, limit = 12) {
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    coll().find(filter).sort(sort).skip(skip).limit(limit).toArray(),
    coll().countDocuments(filter),
  ]);
  return { items, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) };
}
export const getListingByIdFromDB = (id) => coll().findOne({ _id: new ObjectId(id) });
export const createListingInDB = (d) => coll().insertOne(d);
export const updateListingInDB = (id, d) => coll().updateOne({ _id: new ObjectId(id) }, { $set: d });
export const deleteListingFromDB = (id) => coll().deleteOne({ _id: new ObjectId(id) });
export const getSellerListingsFromDB = (sellerId) => coll().find({ sellerId: String(sellerId) }).sort({ createdAt: -1 }).toArray();
export const incrementViews = (id) => coll().updateOne({ _id: new ObjectId(id) }, { $inc: { views: 1 } });
export const featuredListings = (limit = 8) =>
  coll().find({ status: { $in: PUBLIC_STATUSES }, isActive: { $ne: false }, isFeatured: true }).sort({ views: -1, createdAt: -1 }).limit(limit).toArray();
export const distinctLocations = () => coll().distinct("location", { status: { $in: PUBLIC_STATUSES } });
