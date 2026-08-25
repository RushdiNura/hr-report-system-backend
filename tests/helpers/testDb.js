// Integration tests that touch the database connect to TEST_MONGO_URI
// (see .env.test.example). This is DELIBERATELY separate from MONGO_URI —
// tests create and delete real documents, so they must never run against
// your actual production/dev database.
//
// If TEST_MONGO_URI isn't set, DB-dependent tests skip themselves with a
// clear message instead of silently passing or crashing the whole suite —
// see hasTestDb() usage in the integration test files.

import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config({ path: ".env.test" });
dotenv.config(); // fall back to .env for JWT_SECRET etc. if .env.test doesn't set it

let connected = false;

export const hasTestDb = () => Boolean(process.env.TEST_MONGO_URI);

export const connectTestDb = async () => {
  if (!hasTestDb() || connected) return;
  await mongoose.connect(process.env.TEST_MONGO_URI, {
    serverSelectionTimeoutMS: 8000,
  });
  connected = true;
};

export const clearTestDb = async () => {
  if (!connected) return;
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
};

export const disconnectTestDb = async () => {
  if (!connected) return;
  await mongoose.connection.close();
  connected = false;
};
