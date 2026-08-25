import User from "../models/User.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

export const register = async (req, res, next) => {
  try {
    const { name, email, password, role, qindeessaa } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: "Name, email, and password are required." });
    }

    const exists = await User.findOne({ email });
    if (exists) return res.status(409).json({ message: "A user with that email already exists." });

    const hashed = await bcrypt.hash(password, 10);

    const userFields = {
      name,
      email,
      password: hashed,
      role: role === "hr" ? "hr" : "head",
    };

    // Only assign qindeessaa if the user is NOT an HR
    if (userFields.role !== "hr") {
      userFields.qindeessaa = qindeessaa || "foddaa1";
    }

    const user = await User.create(userFields);

    res.status(201).json({
      message: `${user.role.toUpperCase()} account created successfully`,
      user: { id: user._id, email: user.email, role: user.role },
    });
  } catch (e) {
    next(e);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required." });
    }

    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ message: "Invalid email or password." });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ message: "Invalid email or password." });

    const token = jwt.sign(
      { id: user._id, role: user.role, qindeessaa: user.qindeessaa },
      process.env.JWT_SECRET,
      { expiresIn: "7d" },
    );

    res.json({
      token,
      role: user.role,
      name: user.name,
      qindeessaa: user.qindeessaa || null,
    });
  } catch (e) {
    next(e);
  }
};

export const logout = async (req, res) => {
  // Stateless JWTs: there's nothing to invalidate server-side. The client
  // is responsible for discarding the token. This endpoint exists mainly
  // so the frontend has a consistent place to call and to leave room for
  // a token-blacklist/refresh-token approach later if needed.
  res.json({ message: "Logged out successfully" });
};

export const getHead = async (req, res, next) => {
  try {
    const heads = await User.find({ role: "head" }).select("-password");
    res.json(heads);
  } catch (e) {
    next(e);
  }
};

export const deleteHead = async (req, res, next) => {
  try {
    const { id } = req.params;

    const user = await User.findById(id);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.role !== "head") {
      return res.status(400).json({ message: "Can only delete head users" });
    }

    if (user._id.toString() === req.user.id) {
      return res.status(400).json({ message: "Cannot delete your own account" });
    }

    await User.findByIdAndDelete(id);

    res.json({ message: "Head user deleted successfully" });
  } catch (e) {
    next(e);
  }
};
