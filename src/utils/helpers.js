export const isValidId = (id) => /^[0-9a-fA-F]{24}$/.test(String(id || ""));
export const cleanUser = (u) => u ? ({
  _id: String(u._id), name: u.name, email: u.email, image: u.image || null,
  role: u.role, sellerStatus: u.sellerStatus || null, phone: u.phone || "",
  address: u.address || "", businessName: u.businessName || "",
  businessDescription: u.businessDescription || "", wishlist: (u.wishlist || []).map(String),
}) : null;
