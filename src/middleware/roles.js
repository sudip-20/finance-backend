/**
 * Role hierarchy: viewer < analyst < admin
 *
 * requireRole('admin')   → only admins
 * requireRole('analyst+') → analysts and above (analyst, admin)
 * requireRole('viewer+')  → all authenticated users
 */

const RANK = { viewer: 1, analyst: 2, admin: 3 };

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });

    const userRank = RANK[req.user.role] ?? 0;
    const allowed = roles.some((r) => {
      if (r.endsWith("+")) {
        return userRank >= (RANK[r.slice(0, -1)] ?? Infinity);
      }
      return req.user.role === r;
    });

    if (!allowed) {
      return res.status(403).json({
        error: "Forbidden",
        message: `Your role '${req.user.role}' is not permitted to perform this action.`,
      });
    }
    next();
  };
}

module.exports = { requireRole };
