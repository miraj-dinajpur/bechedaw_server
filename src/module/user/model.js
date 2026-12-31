import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
const users = () => getDB().collection("user");
export const getUserByIdFromDB = (id) => users().findOne({ _id: new ObjectId(id) });
export const updateUserInDB = (id, d) => users().updateOne({ _id: new ObjectId(id) }, { $set: d });
export const toggleWishlistInDB = async (id, listingId) => {
  const u = await getUserByIdFromDB(id);
  const list = (u.wishlist || []).map(String);
  const exists = list.includes(String(listingId));
  const nextList = exists ? list.filter((x) => x !== String(listingId)) : [...list, String(listingId)];
  await users().updateOne({ _id: new ObjectId(id) }, { $set: { wishlist: nextList } });
  return { added: !exists, wishlist: nextList };
};
export const addToWishlistInDB = async (id, listingId) => {
  const u = await getUserByIdFromDB(id);
  const list = (u.wishlist || []).map(String);
  if (!list.includes(String(listingId))) list.push(String(listingId));
  await users().updateOne({ _id: new ObjectId(id) }, { $set: { wishlist: list } });
  return list;
};
export const removeFromWishlistInDB = async (id, listingId) => {
  const u = await getUserByIdFromDB(id);
  const list = (u.wishlist || []).map(String).filter((x) => x !== String(listingId));
  await users().updateOne({ _id: new ObjectId(id) }, { $set: { wishlist: list } });
  return list;
};
