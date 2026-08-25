import express from "express";
import rateLimit from "express-rate-limit";

import { register, login, logout, getHead, deleteHead } from "../controllers/authController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import roleMiddleware from "../middleware/roleMiddleware.js";
import { validate } from "../middleware/validate.js";
import { registerSchema, loginSchema } from "../validators/authValidators.js";

const router = express.Router();

// Login is the classic brute-force target: cap attempts per IP rather than
// per account, since we don't want to let an attacker lock a real user out
// just by hammering their email.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many login attempts. Please try again in a few minutes." },
});

// Register is already HR-only (see below), so the risk is lower, but it's
// still worth capping to blunt a compromised HR token being used to spam
// account creation.
const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many accounts created from this connection. Please try again later." },
});

// Registration creates HR or Head accounts — this is an internal admin action,
// not public self-signup. Only an authenticated HR user may call it.
// (The very first HR account is created via `npm run seed:admin`, not this route.)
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
