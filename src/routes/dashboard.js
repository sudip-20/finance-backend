const express = require("express");
const { getDb } = require("../config/database");
const { authenticate } = require("../middleware/auth");
const { requireRole } = require("../middleware/roles");

const router = express.Router();

router.use(authenticate);

// Helper to build a WHERE clause from optional date filters
function dateFilter(from, to) {
  const clauses = ["deleted_at IS NULL"];
  const params = [];
  if (from) { clauses.push("date >= ?"); params.push(from); }
  if (to) { clauses.push("date <= ?"); params.push(to); }
  return { where: "WHERE " + clauses.join(" AND "), params };
}

// ── GET /api/dashboard/summary ────────────────────────────────────────────────
// Returns total income, expenses, net balance, and transaction count
// Access: viewer+
router.get("/summary", requireRole("viewer+"), (req, res) => {
  const db = getDb();
  const { from, to } = req.query;
  const { where, params } = dateFilter(from, to);

  const summary = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'income'  THEN amount ELSE 0 END), 0) AS total_income,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS total_expenses,
         COUNT(*) AS total_records
       FROM financial_records
       ${where}`
    )
    .get(...params);

  summary.net_balance = +(
    summary.total_income - summary.total_expenses
  ).toFixed(2);
  summary.total_income = +summary.total_income.toFixed(2);
  summary.total_expenses = +summary.total_expenses.toFixed(2);

  res.json({ summary, filters: { from: from || null, to: to || null } });
});

// ── GET /api/dashboard/categories ────────────────────────────────────────────
// Category-wise totals broken down by type
// Access: analyst+
router.get("/categories", requireRole("analyst+"), (req, res) => {
  const db = getDb();
  const { from, to, type } = req.query;
  const { where, params } = dateFilter(from, to);

  let sql = `
    SELECT category, type,
           ROUND(SUM(amount), 2)  AS total,
           COUNT(*)               AS count
    FROM financial_records
    ${where}`;

  if (type) {
    sql += " AND type = ?";
    params.push(type);
  }

  sql += " GROUP BY category, type ORDER BY total DESC";

  const categories = db.prepare(sql).all(...params);

  // Also compute top-level totals per category across both types
  const byCategory = {};
  for (const row of categories) {
    if (!byCategory[row.category]) {
      byCategory[row.category] = { category: row.category, total: 0, breakdown: [] };
    }
    byCategory[row.category].total += row.total;
    byCategory[row.category].breakdown.push({
      type: row.type,
      total: row.total,
      count: row.count,
    });
  }

  res.json({
    categories: Object.values(byCategory).sort((a, b) => b.total - a.total),
  });
});

// ── GET /api/dashboard/trends ─────────────────────────────────────────────────
// Monthly or weekly income vs expenses trend (last 12 periods)
// Access: analyst+
router.get("/trends", requireRole("analyst+"), (req, res) => {
  const db = getDb();
  const period = req.query.period === "weekly" ? "weekly" : "monthly";

  const groupExpr =
    period === "weekly"
      ? "strftime('%Y-W%W', date)"
      : "strftime('%Y-%m', date)";

  const trends = db
    .prepare(
      `SELECT
         ${groupExpr}                                                          AS period,
         ROUND(SUM(CASE WHEN type='income'  THEN amount ELSE 0 END), 2)  AS income,
         ROUND(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END), 2)  AS expenses,
         ROUND(SUM(CASE WHEN type='income'  THEN amount ELSE 0 END) -
               SUM(CASE WHEN type='expense' THEN amount ELSE 0 END), 2)  AS net,
         COUNT(*)                                                          AS transactions
       FROM financial_records
       WHERE deleted_at IS NULL
       GROUP BY ${groupExpr}
       ORDER BY period DESC
       LIMIT 12`
    )
    .all();

  // Return in ascending order so charts render left-to-right
  res.json({ period, trends: trends.reverse() });
});

// ── GET /api/dashboard/recent ─────────────────────────────────────────────────
// Most recent N transactions (default 10, max 50)
// Access: viewer+
router.get("/recent", requireRole("viewer+"), (req, res) => {
  const db = getDb();
  const limit = Math.min(parseInt(req.query.limit) || 10, 50);

  const records = db
    .prepare(
      `SELECT r.id, r.amount, r.type, r.category, r.date, r.notes,
              r.created_at, u.name AS created_by
       FROM financial_records r
       JOIN users u ON r.created_by = u.id
       WHERE r.deleted_at IS NULL
       ORDER BY r.created_at DESC
       LIMIT ?`
    )
    .all(limit);

  res.json({ records });
});

// ── GET /api/dashboard/overview ───────────────────────────────────────────────
// Combines summary + recent + top categories in one call for dashboard load
// Access: viewer+ (categories section only shown to analyst+)
router.get("/overview", requireRole("viewer+"), (req, res) => {
  const db = getDb();

  const summary = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN type='income'  THEN amount ELSE 0 END), 0) AS total_income,
         COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END), 0) AS total_expenses,
         COUNT(*) AS total_records
       FROM financial_records WHERE deleted_at IS NULL`
    )
    .get();

  summary.net_balance = +(summary.total_income - summary.total_expenses).toFixed(2);
  summary.total_income = +summary.total_income.toFixed(2);
  summary.total_expenses = +summary.total_expenses.toFixed(2);

  const recent = db
    .prepare(
      `SELECT r.id, r.amount, r.type, r.category, r.date, u.name AS created_by
       FROM financial_records r
       JOIN users u ON r.created_by = u.id
       WHERE r.deleted_at IS NULL
       ORDER BY r.created_at DESC LIMIT 5`
    )
    .all();

  const response = { summary, recent };

  // Include category breakdown for analyst+
  const userRank = { viewer: 1, analyst: 2, admin: 3 }[req.user.role] ?? 0;
  if (userRank >= 2) {
    response.top_categories = db
      .prepare(
        `SELECT category, ROUND(SUM(amount),2) AS total, COUNT(*) AS count
         FROM financial_records WHERE deleted_at IS NULL
         GROUP BY category ORDER BY total DESC LIMIT 5`
      )
      .all();
  }

  res.json(response);
});

module.exports = router;
