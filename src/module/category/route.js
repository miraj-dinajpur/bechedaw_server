import express from "express";
import { getCategories, createCategory, updateCategory, deleteCategory } from "./controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyAdmin.js";
const router = express.Router();
async function optionalToken(req, res, next) {
  if (req.headers.authorization) { try { await verifyToken(req, res, () => next()); return; } catch { return next(); } }
  next();
}
router.get("/", optionalToken, getCategories);
router.post("/", verifyToken, verifyAdmin, createCategory);
router.patch("/:id", verifyToken, verifyAdmin, updateCategory);
router.delete("/:id", verifyToken, verifyAdmin, deleteCategory);
export default router;
