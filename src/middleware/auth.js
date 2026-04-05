const jwt = require("jsonwebtoken");
const { getDb } = require("../config/database");

const JWT_SECRET = process.env.JWT_SECRET || "finance_dev_secret_change_me";

/**
 * Verifies the Bearer token and attaches req.user.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res
      .status(401)
      .json({ error: "Missing or invalid Authorization header" });
  }

  const token = authHeader.slice(7);
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }

  const db = getDb();
  const user = db
    .prepare(
      "SELECT id, name, email, role, status FROM users WHERE id = ?"
    )
    .get(payload.userId);

  if (!user) return res.status(401).json({ error: "User not found" });
  if (user.status === "inactive")
    return res.status(403).json({ error: "Account is inactive" });

  req.user = user;
  next();
}

module.exports = { authenticate, JWT_SECRET };
