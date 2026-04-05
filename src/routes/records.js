const express = require("express");
const { getDb } = require("../config/database");
const { authenticate } = require("../middleware/auth");
const { requireRole } = require("../middleware/roles");
const { validate, validateQuery } = require("../middleware/validate");
const {
  createRecordSchema,
  updateRecordSchema,
  recordQuerySchema,
} = require("../validators/schemas");

const router = express.Router();

router.use(authenticate);

// ── GET /api/records ──────────────────────────────────────────────────────────
// Viewers, analysts, and admins can list records
router.get(
  "/",
  requireRole("viewer+"),
  validateQuery(recordQuerySchema),
  (req, res) => {
    const db = getDb();
    const { type, category, from, to, search, page, limit } =
      req.validatedQuery;
    const offset = (page - 1) * limit;

    let baseWhere =
      "FROM financial_records r JOIN users u ON r.created_by = u.id WHERE r.deleted_at IS NULL";
    const params = [];

    if (type) { baseWhere += " AND r.type = ?"; params.push(type); }
    if (category) { baseWhere += " AND r.category LIKE ?"; params.push(`%${category}%`); }
    if (from) { baseWhere += " AND r.date >= ?"; params.push(from); }
    if (to) { baseWhere += " AND r.date <= ?"; params.push(to); }
    if (search) {
      baseWhere += " AND (r.notes LIKE ? OR r.category LIKE ?)";
      params.push(`%${search}%`, `%${search}%`);
    }

    const { total } = db
      .prepare(`SELECT COUNT(*) as total ${baseWhere}`)
      .get(...params);

    const records = db
      .prepare(
        `SELECT r.id, r.amount, r.type, r.category, r.date, r.notes,
                r.created_at, r.updated_at, u.name as created_by
         ${baseWhere}
         ORDER BY r.date DESC, r.created_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    res.json({
      records,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    });
  }
);

// ── GET /api/records/:id ──────────────────────────────────────────────────────
router.get("/:id", requireRole("viewer+"), (req, res) => {
  const db = getDb();
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid record ID" });

  const record = db
    .prepare(
      `SELECT r.*, u.name as created_by_name
       FROM financial_records r
       JOIN users u ON r.created_by = u.id
       WHERE r.id = ? AND r.deleted_at IS NULL`
    )
    .get(id);

  if (!record) return res.status(404).json({ error: "Record not found" });
  res.json({ record });
});

// ── POST /api/records ─────────────────────────────────────────────────────────
// Analysts and admins can create records
router.post(
  "/",
  requireRole("analyst+"),
  validate(createRecordSchema),
  (req, res) => {
    const db = getDb();
    const { amount, type, category, date, notes } = req.validatedBody;

    const { lastInsertRowid } = db
      .prepare(
        "INSERT INTO financial_records (created_by, amount, type, category, date, notes) VALUES (?,?,?,?,?,?)"
      )
      .run(req.user.id, amount, type, category, date, notes ?? null);

    const record = db
      .prepare("SELECT * FROM financial_records WHERE id = ?")
      .get(lastInsertRowid);

    res.status(201).json({ message: "Record created", record });
  }
);

// ── PATCH /api/records/:id ────────────────────────────────────────────────────
// Analysts can update their own records; admins can update any
router.patch(
  "/:id",
  requireRole("analyst+"),
  validate(updateRecordSchema),
  (req, res) => {
    const db = getDb();
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid record ID" });

    const record = db
      .prepare(
        "SELECT * FROM financial_records WHERE id = ? AND deleted_at IS NULL"
      )
      .get(id);
    if (!record) return res.status(404).json({ error: "Record not found" });

    // Ownership check for analysts
    if (req.user.role === "analyst" && record.created_by !== req.user.id) {
      return res
        .status(403)
        .json({ error: "Analysts may only update records they created" });
    }

    const { amount, type, category, date, notes } = req.validatedBody;
    const setClauses = ["updated_at = datetime('now')"];
    const params = [];

    if (amount !== undefined) { setClauses.push("amount = ?"); params.push(amount); }
    if (type !== undefined) { setClauses.push("type = ?"); params.push(type); }
    if (category !== undefined) { setClauses.push("category = ?"); params.push(category); }
    if (date !== undefined) { setClauses.push("date = ?"); params.push(date); }
    if (notes !== undefined) { setClauses.push("notes = ?"); params.push(notes); }

    params.push(id);
    db.prepare(
      `UPDATE financial_records SET ${setClauses.join(", ")} WHERE id = ?`
    ).run(...params);

    const updated = db
      .prepare("SELECT * FROM financial_records WHERE id = ?")
      .get(id);

    res.json({ message: "Record updated", record: updated });
  }
);

// ── DELETE /api/records/:id ───────────────────────────────────────────────────
// Soft delete — admin only
router.delete("/:id", requireRole("admin"), (req, res) => {
  const db = getDb();
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid record ID" });

  const record = db
    .prepare(
      "SELECT id FROM financial_records WHERE id = ? AND deleted_at IS NULL"
    )
    .get(id);
  if (!record) return res.status(404).json({ error: "Record not found" });

  db.prepare(
    "UPDATE financial_records SET deleted_at = datetime('now') WHERE id = ?"
  ).run(id);

  res.json({ message: "Record deleted (soft)" });
});

module.exports = router;
