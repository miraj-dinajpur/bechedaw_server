import express from "express";
import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import { verifyToken } from "../../middleware/verifyToken.js";
const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
if (process.env.CLOUDINARY_URL) cloudinary.config({ secure: true });
router.post("/image", verifyToken, upload.single("image"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: "No image file received" });
    if (!process.env.CLOUDINARY_URL) return res.status(503).json({ success: false, message: "Image upload is not configured" });
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: "bechedaw", resource_type: "image", transformation: [{ width: 1200, crop: "limit" }, { quality: "auto:good" }, { fetch_format: "jpg" }] },
        (err, r) => (err ? reject(err) : resolve(r))
      );
      stream.end(req.file.buffer);
    });
    res.json({ success: true, url: result.secure_url });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
export default router;
