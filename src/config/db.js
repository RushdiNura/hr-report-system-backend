import mongoose from "mongoose";

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
    });

    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error("❌ DB ERROR:", error.message);

    // Deliberately not calling process.exit(1) here: on some hosts
    // (e.g. Render free tier) the DB can take a moment to become reachable
    // after boot, and we'd rather stay up and let requests fail with a
    // clear 503 (see the dbGuard middleware in server.js) than crash-loop.
  }
};

export default connectDB;
