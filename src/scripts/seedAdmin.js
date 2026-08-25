// One-time bootstrap: creates the first HR account from the command line.
//
// Registration is intentionally NOT a public API route (see authRoutes.js) —
// only an authenticated HR user can create new accounts, which means the
// very first HR account has to come from somewhere else. This script is that
// "somewhere else." Run it once per environment, then delete/rotate the
// password via the app afterwards if you like.
//
// Usage:
//   node src/scripts/seedAdmin.js "Full Name" "email@example.com" "StrongPassword123!"

import mongoose from "mongoose";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import User from "../models/User.js";

dotenv.config();

const [, , name, email, password] = process.argv;

if (!name || !email || !password) {
  console.error(
    'Usage: node src/scripts/seedAdmin.js "Full Name" "email@example.com" "StrongPassword123!"',
  );
  process.exit(1);
}

if (password.length < 8) {
  console.error("Password must be at least 8 characters.");
  process.exit(1);
}

const run = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
    });

    const existing = await User.findOne({ email });
    if (existing) {
      console.error(`A user with email "${email}" already exists. Aborting.`);
      process.exit(1);
    }

    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      password: hashed,
      role: "hr",
    });

    console.log(`✅ HR account created: ${user.email} (id: ${user._id})`);
    console.log("You can now log in and use the app to create Head accounts.");
  } catch (error) {
    console.error("❌ Failed to create HR account:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

run();
