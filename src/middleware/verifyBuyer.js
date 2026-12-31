// Buyers: plain users and sellers (sellers also have buyer capabilities). Admins cannot buy.
export function verifyBuyer(req, res, next) {
  if (!req.dbUser) return res.status(401).json({ success: false, message: "Please log in first" });
  if (req.dbUser.role === "admin") return res.status(403).json({ success: false, message: "Admins cannot place orders" });
  next();
}
