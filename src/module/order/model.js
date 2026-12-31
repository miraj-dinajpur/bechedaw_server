import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
const coll = () => getDB().collection("orders");
export const createOrderInDB = (d) => coll().insertOne(d);
export const getOrderByIdFromDB = (id) => coll().findOne({ _id: new ObjectId(id) });
export const getOrdersByBuyerFromDB = (buyerId) => coll().find({ buyerId: String(buyerId) }).sort({ createdAt: -1 }).toArray();
export const getOrdersBySellerFromDB = (sellerId) => coll().find({ sellerId: String(sellerId) }).sort({ createdAt: -1 }).toArray();
export const updateOrderInDB = (id, d) => coll().updateOne({ _id: new ObjectId(id) }, { $set: d });
// Conditional status transition (safe against double-clicks / stale state)
export const transitionOrderInDB = (id, fromStatuses, d) =>
  coll().updateOne({ _id: new ObjectId(id), status: { $in: fromStatuses } }, { $set: d });
export const findActiveOrderForListing = (buyerId, listingId) =>
  coll().findOne({ buyerId: String(buyerId), listingId: String(listingId), status: { $in: ["pending", "confirmed", "shipped"] } });
