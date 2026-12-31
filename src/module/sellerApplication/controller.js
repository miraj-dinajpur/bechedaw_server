import { getDB } from "../../config/db.js";
import { notify } from "../../utils/notify.js";
import { createApplicationInDB, getApplicationByUserInDB } from "./model.js";
export async function createApplication(req, res) {
  try {
    const me = req.dbUser;
    if (me.role === "admin") return res.status(400).json({ success: false, message: "Admins cannot apply as sellers" });
    if (me.role === "seller" && me.sellerStatus === "approved") return res.status(400).json({ success: false, message: "You are already an approved seller" });
    const existing = await getApplicationByUserInDB(me._id);
    if (existing?.status === "pending") return res.status(409).json({ success: false, message: "Your application is already pending review" });
    const { businessName, businessDescription, nidOrDocument } = req.body || {};
    if (!businessName?.trim()) return res.status(400).json({ success: false, message: "Business name is required" });
    const doc = {
      userId: String(me._id), businessName: businessName.trim(),
      businessDescription: (businessDescription || "").trim(),
      nidOrDocument: nidOrDocument || "", status: "pending",
      reviewedBy: null, reviewedAt: null, createdAt: new Date(),
    };
    const r = await createApplicationInDB(doc);
    // Pending sellers: also reflect on the user document
    if (me.role === "user") await getDB().collection("user").updateOne({ _id: me._id }, { $set: { businessName: doc.businessName, businessDescription: doc.businessDescription } });
    res.status(201).json({ success: true, insertedId: r.insertedId, message: "Seller application submitted" });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export async function getMyApplication(req, res) {
  try {
    const item = await getApplicationByUserInDB(req.dbUser._id);
    res.json({ success: true, item });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
}
export { notify };
