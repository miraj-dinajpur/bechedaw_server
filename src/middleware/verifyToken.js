import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";
let JWKS;
function getJWKS() {
  if (JWKS) return JWKS;
  if (!process.env.CLIENT_URL) throw new Error("CLIENT_URL is not configured");
  JWKS = createRemoteJWKSet(new URL(`${process.env.CLIENT_URL.replace(/\/+$/, "")}/api/auth/jwks`));
  return JWKS;
}
// Verifies the Better Auth JWT via remote JWKS, then loads the FRESH user
// document so role / sellerStatus / isBanned changes apply immediately.
export async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ success: false, message: "Authorization token is required" });
  const [scheme, token] = authHeader.split(" ");
  if (scheme !== "Bearer" || !token) return res.status(401).json({ success: false, message: "Use: Bearer <token>" });
  try {
    const { payload } = await jwtVerify(token, getJWKS());
    req.user = payload;
    req.userId = String(payload.sub || payload.id);
    const db = getDB();
    let dbUser = null;
    try { dbUser = await db.collection("user").findOne({ _id: new ObjectId(req.userId) }); } catch { dbUser = null; }
    if (!dbUser) dbUser = await db.collection("user").findOne({ _id: req.userId });
    if (!dbUser) return res.status(401).json({ success: false, message: "User not found" });
    if (dbUser.isBanned) return res.status(403).json({ success: false, message: "Your account has been banned" });
    req.dbUser = dbUser;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: "Invalid or expired token" });
  }
}
