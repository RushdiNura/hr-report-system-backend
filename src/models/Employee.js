import mongoose from "mongoose";
import { QINDEESSAA_VALUES } from "../constants/departments.js";

const employeeSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    qindeessaa: {
      type: String,
      enum: QINDEESSAA_VALUES,
      required: true,
    },
  },
  { timestamps: true },
);

export default mongoose.model("Employee", employeeSchema);
