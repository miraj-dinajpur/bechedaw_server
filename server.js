import "dotenv/config";
import app from "./src/app.js";
import { connectDB } from "./src/config/db.js";
const PORT = process.env.PORT || 8000;
connectDB().then(() => {
  app.listen(PORT, () => console.log(`Bechedaw server listening on port ${PORT}`));
}).catch((e) => { console.error("Failed to start server:", e); process.exit(1); });
export default app;
