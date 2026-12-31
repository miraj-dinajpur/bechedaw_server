import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
const coll = () => getDB().collection("categories");
export const getCategoriesFromDB = (activeOnly) =>
  coll().find(activeOnly ? { isActive: { $ne: false } } : {}).sort({ name: 1 }).toArray();
export const getCategoryByIdFromDB = (id) => coll().findOne({ _id: new ObjectId(id) });
export const createCategoryInDB = (d) => coll().insertOne(d);
export const updateCategoryInDB = (id, d) => coll().updateOne({ _id: new ObjectId(id) }, { $set: d });
export const deleteCategoryFromDB = (id) => coll().deleteOne({ _id: new ObjectId(id) });
export const countListingsInCategory = (id) => getDB().collection("listings").countDocuments({ categoryId: String(id) });
