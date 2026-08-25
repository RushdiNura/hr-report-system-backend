import express from "express";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";

import {
  createReport,
  getReports,
  getStats,
  getHeadStats,
} from "../controllers/reportController.js";

// import {
//   createReport,
//   getReports,
//   getStats,
//   getHeadStats,
//   downloadReport,
// } from "../controllers/reportController.js";

import { UPLOAD_DIR } from "../utils/uploadPath.js";
import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";
import { validate } from "../middleware/validate.js";
import { createReportSchema } from "../validators/reportValidators.js";

const router = express.Router();


const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname));
  },
});

// Reports only ever attach a supporting Word/PDF document or a photo of a
// signed paper form — never trust the browser-supplied MIME type alone,
// since it's just a header the client controls, so we also check the file
// extension.
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
]);
const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".jpg",
  ".jpeg",
  ".png",
]);
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15MB

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (
      !ALLOWED_MIME_TYPES.has(file.mimetype) ||
      !ALLOWED_EXTENSIONS.has(ext)
    ) {
      return cb(
        new Error(
          "Unsupported file type. Please upload a PDF, Word document, or image.",
        ),
      );
    }
    cb(null, true);
  },
});


router.post(
  "/",
  authMiddleware,
  roleMiddleware("head"),
  upload.single("uploadedFile"),
  validate(createReportSchema),
  createReport,
);

router.get("/", authMiddleware, roleMiddleware("hr"), getReports);
router.get("/stats", authMiddleware, roleMiddleware("hr"), getStats);
router.get("/head-stats", authMiddleware, roleMiddleware("hr"), getHeadStats);
// router.get("/:id/download", authMiddleware, downloadReport);

export default router;