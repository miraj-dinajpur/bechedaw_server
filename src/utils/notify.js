import { getDB } from "../config/db.js";
export async function notify(userId, title, message, type = "info") {
  try {
    await getDB().collection("notifications").insertOne({
      userId: String(userId), title, message, type, isRead: false, createdAt: new Date(),
    });
  } catch { /* notifications must never break the main flow */ }
}
