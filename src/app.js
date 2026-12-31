import express from "express";
import cors from "cors";
import { databaseMiddleware } from "./middleware/databaseMiddleware.js";
import userRoutes from "./module/user/route.js";
import categoryRoutes from "./module/category/route.js";
import listingRoutes from "./module/listing/route.js";
import orderRoutes from "./module/order/route.js";
import paymentRoutes from "./module/payment/route.js";
import reviewRoutes from "./module/review/route.js";
import sellerApplicationRoutes from "./module/sellerApplication/route.js";
import adminRoutes from "./module/admin/route.js";
import uploadRoutes from "./module/upload/route.js";

const app = express();
const allowed = (process.env.CLIENT_URL || "http://localhost:3000").split(",").map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin: allowed.length ? allowed : true, credentials: true }));
app.use(express.json());
app.get("/", (req, res) => res.send("Bechedaw.com API — Community Buy & Sell Marketplace"));
app.get("/api/health", (req, res) => res.json({ status: "ok", ts: new Date().toISOString() }));
app.use(databaseMiddleware);
app.use("/api/users", userRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/listings", listingRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/seller-applications", sellerApplicationRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/upload", uploadRoutes);
app.use((req, res) => res.status(404).json({ success: false, message: "Route not found" }));
// Centralized error handler
app.use((err, req, res, _next) => {
  console.error("[api]", err);
  res.status(err.status || 500).json({ success: false, message: err.message || "Server error" });
});
export default app;
