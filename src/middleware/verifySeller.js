// Approved sellers only (pending/rejected sellers cannot use seller APIs)
export function verifySeller(req, res, next) {
  if (!req.dbUser) return res.status(401).json({ success: false, message: "Please log in first" });
  if (req.dbUser.role !== "seller" || req.dbUser.sellerStatus !== "approved")
    return res.status(403).json({ success: false, message: "Only approved sellers can do this. Your seller application must be approved first." });
  next();
}
