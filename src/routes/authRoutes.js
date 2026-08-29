import express from "express";
import rateLimit from "express-rate-limit";

import { register, login, logout, getHead, deleteHead } from "../controllers/authController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";
import { validate } from "../middleware/validate.js";
import { registerSchema, loginSchema } from "../validators/authValidators.js";

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many login attempts. Please try again in a few minutes." },
});

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many accounts created from this connection. Please try again later." },
});

router.post(
  "/register",
  registerLimiter,
  authMiddleware,
  roleMiddleware("hr"),
  validate(registerSchema),
  register,
);
router.post("/login", loginLimiter, validate(loginSchema), login);
router.post("/logout", logout);
router.get("/heads", authMiddleware, roleMiddleware("hr"), getHead);
router.delete("/heads/:id", authMiddleware, roleMiddleware("hr"), deleteHead);

export default router;
