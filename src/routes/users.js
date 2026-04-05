const express = require("express");
const bcrypt = require("bcryptjs");
const { getDb } = require("../config/database");
const { authenticate } = require("../middleware/auth");
const { requireRole } = require("../middleware/roles");
const { validate } = require("../middleware/validate");
const { createUserSchema, updateUserSchema } = require("../validators/schemas");

const router = express.Router();

// All routes in this file require authentication + admin role
router.use(authenticate, requireRole("admin"));

// ── GET /api/users ────────────────────────────────────────────────────────────
router.get("/", (req, res) => {
  const db = getDb();
  const { role, status, search } = req.query;

  let sql =
    "SELECT id, name, email, role, status, created_at FROM users WHERE 1=1";
  const params = [];

  if (role) {
    sql += " AND role = ?";
    params.push(role);
  }
  if (status) {
    sql += " AND status = ?";
    params.push(status);
  }
  if (search) {
    sql += " AND (name LIKE ? OR email LIKE ?)";
    params.push(`%${search}%`, `%${search}%`);
  }

  sql += " ORDER BY created_at DESC";
  const users = db.prepare(sql).all(...params);
  res.json({ users, total: users.length });
});

// ── GET /api/users/:id ────────────────────────────────────────────────────────
router.get("/:id", (req, res) => {
  const db = getDb();
  const user = db
    .prepare(
      "SELECT id, name, email, role, status, created_at FROM users WHERE id = ?"
    )
    .get(parseInt(req.params.id));

  if (!user) return res.status(404).json({ error: "User not found" });
  res.json({ user });
});

// ── POST /api/users ───────────────────────────────────────────────────────────
router.post("/", validate(createUserSchema), (req, res) => {
  const { name, email, password, role, status } = req.validatedBody;
  const db = getDb();

  const existing = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get(email);
  if (existing)
    return res.status(409).json({ error: "Email already registered" });

  const hash = bcrypt.hashSync(password, 10);
  const { lastInsertRowid } = db
    .prepare(
      "INSERT INTO users (name, email, password_hash, role, status) VALUES (?,?,?,?,?)"
    )
    .run(name, email, hash, role, status);

  const user = db
    .prepare(
      "SELECT id, name, email, role, status, created_at FROM users WHERE id = ?"
    )
    .get(lastInsertRowid);

  res.status(201).json({ message: "User created", user });
});

// ── PATCH /api/users/:id ──────────────────────────────────────────────────────
router.patch("/:id", validate(updateUserSchema), (req, res) => {
  const db = getDb();
  const userId = parseInt(req.params.id);

  const existing = db
    .prepare("SELECT id FROM users WHERE id = ?")
    .get(userId);
  if (!existing) return res.status(404).json({ error: "User not found" });

  const { name, role, status } = req.validatedBody;
  const setClauses = [];
  const params = [];

  if (name !== undefined) { setClauses.push("name = ?"); params.push(name); }
  if (role !== undefined) { setClauses.push("role = ?"); params.push(role); }
  if (status !== undefined) { setClauses.push("status = ?"); params.push(status); }

  params.push(userId);
  db.prepare(`UPDATE users SET ${setClauses.join(", ")} WHERE id = ?`).run(
    ...params
  );

  const user = db
    .prepare(
      "SELECT id, name, email, role, status, created_at FROM users WHERE id = ?"
    )
    .get(userId);

  res.json({ message: "User updated", user });
});

// ── DELETE /api/users/:id ─────────────────────────────────────────────────────
router.delete("/:id", (req, res) => {
  const db = getDb();
  const userId = parseInt(req.params.id);

  if (userId === req.user.id)
    return res.status(400).json({ error: "You cannot delete your own account" });

  const existing = db
    .prepare("SELECT id FROM users WHERE id = ?")
    .get(userId);
  if (!existing) return res.status(404).json({ error: "User not found" });

  db.prepare("DELETE FROM users WHERE id = ?").run(userId);
  res.json({ message: "User deleted" });
});

module.exports = router;
