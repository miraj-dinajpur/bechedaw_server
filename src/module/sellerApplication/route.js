import express from "express";
import { createApplication, getMyApplication } from "./controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
const router = express.Router();
router.post("/", verifyToken, createApplication);
router.get("/my", verifyToken, getMyApplication);
export default router;
