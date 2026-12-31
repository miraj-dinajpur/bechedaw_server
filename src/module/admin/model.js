import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
export const usersColl = () => getDB().collection("user");
export const listingsColl = () => getDB().collection("listings");
export const ordersColl = () => getDB().collection("orders");
export const paymentsColl = () => getDB().collection("payments");
