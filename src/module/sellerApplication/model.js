import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
const coll = () => getDB().collection("sellerApplications");
export const createApplicationInDB = (d) => coll().insertOne(d);
export const getApplicationByUserInDB = (userId) => coll().findOne({ userId: String(userId) });
export const getApplicationsFromDB = (status) => coll().find(status ? { status } : {}).sort({ createdAt: -1 }).toArray();
export const getApplicationByIdFromDB = (id) => coll().findOne({ _id: new ObjectId(id) });
export const updateApplicationInDB = (id, d) => coll().updateOne({ _id: new ObjectId(id) }, { $set: d });
