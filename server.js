import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createServer } from "http";
import { Server } from "socket.io";
import multer from "multer";
import helmet from "helmet";
import mongoose from "mongoose";

import connectDB from "./src/config/db.js";
import authRoutes from "./src/routes/authRoutes.js";
import reportRoutes from "./src/routes/reportRoutes.js";
import employeeRoutes from "./src/routes/employeeRoutes.js";

dotenv.config();
connectDB();

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Frontend origins allowed to call this API and to open a Socket.io
// connection. Configurable via env so staging/production can differ from
// local dev without editing code.

// const allowedOrigins = process.env.CORS_ORIGINS
//   || "http://localhost:5173,https://hr-report-system-frontend.vercel.app"
//   .split(",")
//   .map((origin) => origin.trim())
//   .filter(Boolean);

app.set("trust proxy", 1);

const corsOriginsEnv =
  process.env.CORS_ORIGINS ||
  "http://localhost:5173,https://hr-report-system-frontend.vercel.app";

const allowedOrigins = corsOriginsEnv
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin: allowedOrigins,
  credentials: true,
};

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: { ...corsOptions, methods: ["GET", "POST"] },
});

io.on("connection", (socket) => {
  console.log("✅ Client connected:", socket.id);

  socket.on("disconnect", () => {
    console.log("❌ Client disconnected:", socket.id);
  });
});

// Make io available to routes
app.set("io", io);

// Middleware
app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json({ limit: "50mb" })); // Increase limit for base64 images
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Create uploads folder if it doesn't exist
if (!fs.existsSync("uploads")) {
  fs.mkdirSync("uploads");
}
if (!fs.existsSync("uploads/signatures")) {
  fs.mkdirSync("uploads/signatures");
}

// Static files
app.use("/files", express.static(path.join(__dirname, "uploads")));
app.use(
  "/files/signatures",
  express.static(path.join(__dirname, "uploads/signatures")),
);

if (!fs.existsSync("uploads/reports")) {
  fs.mkdirSync("uploads/reports");
}

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", uptime: process.uptime() });
});


const dbGuard = (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      message:
        "The service is temporarily unavailable. Please try again shortly.",
    });
  }
  next();
};

// Routes
app.use("/api/auth", dbGuard, authRoutes);
app.use("/api/reports", dbGuard, reportRoutes);
app.use("/api/employees", dbGuard, employeeRoutes);


app.use((err, req, res, next) => {
  console.error("Error:", err);

  if (err instanceof multer.MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "That file is too large. Please upload a file under 15MB."
        : "There was a problem with your file upload.";
    return res.status(400).json({ message });
  }


  if (err.message?.startsWith("Unsupported file type")) {
    return res.status(400).json({ message: err.message });
  }

  // Mongoose schema validation — safe to summarize back to the user.
  if (err.name === "ValidationError") {
    const details = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ message: "Invalid data.", errors: details });
  }

  // Mongoose duplicate key (e.g. email already registered).
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || "value";
    return res
      .status(409)
      .json({ message: `That ${field} is already in use.` });
  }

  const message =
    process.env.NODE_ENV === "production"
      ? "Something went wrong on our end. Please try again."
      : err.message;

  res.status(500).json({ message });
});

const PORT = process.env.PORT || 5000;

// Use httpServer instead of app.listen — required for socket.io
httpServer.listen(PORT, () => console.log(`🚀 Server running on ${PORT}`));
