import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import Vendor from "./models/Vendor.js";
import runsRouter from "./routes/runs.js";
import extractRouter from "./routes/extract.js";

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true, gemini: !!process.env.GEMINI_API_KEY }));
app.use("/api/extract", extractRouter);
app.use("/api", runsRouter);

app.use((err, _req, res, _next) => {
  console.error(err);
  if (!res.headersSent) res.status(500).json({ error: "Something went wrong on the server." });
});

const PORT = process.env.PORT || 5000;
const URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/vendor_desk";

async function main() {
  await mongoose.connect(URI);
  // Seed the existing vendor master so the duplicate-detection edge cases work out of the box.
  await Vendor.updateOne(
    { taxId: "07AAACG1234A1Z2" },
    { $setOnInsert: { vendor: "Globex Supplies Ltd", taxId: "07AAACG1234A1Z2", account: "123456789012" } },
    { upsert: true }
  );
  app.listen(PORT, () => console.log(`API ready on http://localhost:${PORT}`));
}
main().catch((e) => { console.error("Could not start:", e.message); process.exit(1); });
