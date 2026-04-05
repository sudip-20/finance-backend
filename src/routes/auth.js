const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { getDb } = require("../config/database");
const { authenticate, JWT_SECRET } = require("../middleware/auth");
const { validate } = require("../middleware/validate");
const { registerSchema, loginSchema } = require("../validators/schemas");

const router = express.Router();

// ── POST /api/auth/register ───────────────────────────────────────────────────
router.post("/register", validate(registerSchema), (req, res) => {
  const { name, email, password } = req.validatedBody;
  const db = getDb();

  const existing = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get(email);
  if (existing)
    return res.status(409).json({ error: "Email already registered" });

  const hash = bcrypt.hashSync(password, 10);
  // Public registration always sets role to 'viewer' for security
  const { lastInsertRowid } = db
    .prepare(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,'viewer')"
    )
    .run(name, email, hash);

  const user = db
    .prepare(
      "SELECT id, name, email, role, status, created_at FROM users WHERE id = ?"
    )
    .get(lastInsertRowid);

  res.status(201).json({ message: "User registered successfully", user });
});

// ── POST /api/auth/login ──────────────────────────────────────────────────────
router.post("/login", validate(loginSchema), (req, res) => {
  const { email, password } = req.validatedBody;
  const db = getDb();

  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  if (user.status === "inactive") {
    return res.status(403).json({ error: "Account is inactive" });
  }

  const token = jwt.sign({ userId: user.id }, JWT_SECRET, {
    expiresIn: "24h",
  });

  res.json({
    token,
    expiresIn: "24h",
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });
});

// ── GET /api/auth/me ──────────────────────────────────────────────────────────
router.get("/me", authenticate, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
