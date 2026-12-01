import mongoose from "mongoose";

// Existing vendor master data used for duplicate detection.
const vendorSchema = new mongoose.Schema({
  vendor: { type: String, required: true },
  taxId: { type: String, required: true, unique: true },
  account: { type: String, required: true },
});

export default mongoose.model("Vendor", vendorSchema);
