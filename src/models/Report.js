import mongoose from "mongoose";
import { QINDEESSAA_VALUES } from "../constants/departments.js";

const serviceSchema = new mongoose.Schema(
  {
    sector: String,
    service: String,
    resource: String,
    peopleServed: Number,
    employee: String,
    date: Date,
    remark: String,
  },
  { _id: false },
);

const reportSchema = new mongoose.Schema(
  {
    coordinatorName: String,
    coordinatorDate: Date,
    signature: String,
    services: [serviceSchema],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    qindeessaa: {
      type: String,
      enum: QINDEESSAA_VALUES,
    },
    extractedTotal: {
      type: Number,
      default: null,
    },
    extractedPeopleCounts: {
      type: [Number],
      default: [],
    },
    signatureImage: {
      type: String,
    },
    generatedFileName: {
      type: String,
    },
    uploadedFileName: {
      type: String,
    },
    generatedFileUrl: {
      type: String,
    },
    generatedFilePublicId: {
      type: String, // For generating signed URLs later
    },
    uploadedFileUrl: {
      type: String, // For user-uploaded files
    },
  },
  { timestamps: true },
);

export default mongoose.model("Report", reportSchema);