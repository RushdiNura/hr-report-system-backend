import mongoose from "mongoose";
import { QINDEESSAA_VALUES } from "../constants/departments.js";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    role: {
      type: String,
      enum: ["hr", "head"],
      required: true,
      default: "head",
    },
    qindeessaa: {
      type: String,
      enum: QINDEESSAA_VALUES,
      default: "foddaa1",
    },
  },
  { timestamps: true },
);

export default mongoose.model("User", userSchema);

