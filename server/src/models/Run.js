import mongoose from "mongoose";

const runSchema = new mongoose.Schema(
  {
    vendor: { type: String, default: "(unnamed)" },
    country: { type: String, default: "" },
    taxId: { type: String, default: "" },
    bankAccount: { type: String, default: "" },
    status: { type: String, enum: ["approved", "pending", "rejected"], required: true, index: true },
    summary: { type: String, default: "" },
    submission: { type: mongoose.Schema.Types.Mixed, required: true },
    stages: { type: [mongoose.Schema.Types.Mixed], default: [] },
    email: { type: mongoose.Schema.Types.Mixed, default: {} },
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: "Run", default: null },
    override: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

export default mongoose.model("Run", runSchema);
