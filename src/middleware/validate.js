/**
 * Runs a Zod schema against req.body and attaches the parsed result
 * to req.validatedBody. Returns 400 with structured errors on failure.
 */
function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: result.error.errors.map((e) => ({
          field: e.path.join(".") || "body",
          message: e.message,
        })),
      });
    }
    req.validatedBody = result.data;
    next();
  };
}

/**
 * Same as validate() but for req.query.
 * Attaches parsed result to req.validatedQuery.
 */
function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return res.status(400).json({
        error: "Invalid query parameters",
        details: result.error.errors.map((e) => ({
          field: e.path.join(".") || "query",
          message: e.message,
        })),
      });
    }
    req.validatedQuery = result.data;
    next();
  };
}

module.exports = { validate, validateQuery };
