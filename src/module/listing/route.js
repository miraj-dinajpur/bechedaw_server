import express from "express";
import { getListings, getFeatured, getLocations, getListingById, createListing, getMyListings, updateMyListing, deleteMyListing } from "./controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifySeller } from "../../middleware/verifySeller.js";
const router = express.Router();
// Optional-token variant for detail view counting (public-safe)
async function optionalToken(req, res, next) {
  if (req.headers.authorization) { try { await verifyToken(req, res, () => next()); return; } catch { return next(); } }
  next();
}
router.get("/featured", getFeatured);
router.get("/locations", getLocations);
router.get("/seller/mine", verifyToken, verifySeller, getMyListings);
router.post("/", verifyToken, verifySeller, createListing);
router.put("/seller/:id", verifyToken, verifySeller, updateMyListing);
router.delete("/seller/:id", verifyToken, verifySeller, deleteMyListing);
router.get("/", getListings);
router.get("/:id", optionalToken, getListingById);
export default router;
