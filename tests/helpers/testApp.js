// Builds the same route/middleware stack as server.js, minus the parts
// that only matter for a real running process (socket.io, listen(), the
// uploads-folder bootstrap). Used by every integration test file so we're
// exercising the real routes and real middleware chain, not a reimplementation
// of it.

import express from "express";
import cors from "cors";
import helmet from "helmet";
import multer from "multer";

import authRoutes from "../../src/routes/authRoutes.js";
import reportRoutes from "../../src/routes/reportRoutes.js";
import employeeRoutes from "../../src/routes/employeeRoutes.js";

export const buildTestApp = () => {
  const app = express();
  app.use(helmet());
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.get("/api/health", (req, res) => res.json({ status: "ok" }));

  // Deliberately NOT using the dbGuard middleware from server.js here.
  // In production it's correct to short-circuit with a 503 when the DB is
  // down — but auth/role/validation middleware runs BEFORE any DB query
  // and should be testable on their own merits regardless of whether a
  // test database happens to be configured. Tests that genuinely need the
  // DB check hasTestDb() themselves and skip if it's not available.
  app.use("/api/auth", authRoutes);
  app.use("/api/reports", reportRoutes);
  app.use("/api/employees", employeeRoutes);

  app.use((err, req, res, next) => {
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
    if (err.name === "ValidationError") {
      const details = Object.values(err.errors).map((e) => e.message);
      return res.status(400).json({ message: "Invalid data.", errors: details });
    }
    if (err.code === 11000) {
      const field = Object.keys(err.keyPattern || {})[0] || "value";
      return res.status(409).json({ message: `That ${field} is already in use.` });
    }
    res.status(500).json({ message: err.message });
  });

  return app;
};
