import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
const coll = () => getDB().collection("reviews");
export const createReviewInDB = (d) => coll().insertOne(d);
export const getReviewByOrderInDB = (orderId) => coll().findOne({ orderId: String(orderId) });
export const getReviewsByReviewerInDB = (id) => coll().find({ reviewerId: String(id) }).sort({ createdAt: -1 }).toArray();
export const getReviewsBySellerInDB = (id) => coll().find({ sellerId: String(id) }).sort({ createdAt: -1 }).toArray();
export const distinctReviewerNames = async (items) => items;
