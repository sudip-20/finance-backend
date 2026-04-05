const { z } = require("zod");

// ── Auth ──────────────────────────────────────────────────────────────────────

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(100),
  // Public registration always creates a viewer; role ignored unless caller is admin
  role: z.enum(["viewer", "analyst", "admin"]).optional().default("viewer"),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

// ── Users (admin-managed) ─────────────────────────────────────────────────────

const createUserSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(100),
  role: z.enum(["viewer", "analyst", "admin"]).default("viewer"),
  status: z.enum(["active", "inactive"]).default("active"),
});

const updateUserSchema = z
  .object({
    name: z.string().min(2).max(100).optional(),
    role: z.enum(["viewer", "analyst", "admin"]).optional(),
    status: z.enum(["active", "inactive"]).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided",
  });

// ── Financial Records ─────────────────────────────────────────────────────────

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const createRecordSchema = z.object({
  amount: z.number().positive({ message: "Amount must be a positive number" }),
  type: z.enum(["income", "expense"]),
  category: z.string().min(1).max(100),
  date: z
    .string()
    .regex(ISO_DATE, "Date must be in YYYY-MM-DD format"),
  notes: z.string().max(500).optional(),
});

const updateRecordSchema = z
  .object({
    amount: z.number().positive().optional(),
    type: z.enum(["income", "expense"]).optional(),
    category: z.string().min(1).max(100).optional(),
    date: z.string().regex(ISO_DATE, "Date must be in YYYY-MM-DD format").optional(),
    notes: z.string().max(500).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided",
  });

const recordQuerySchema = z.object({
  type: z.enum(["income", "expense"]).optional(),
  category: z.string().optional(),
  from: z.string().regex(ISO_DATE).optional(),
  to: z.string().regex(ISO_DATE).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

module.exports = {
  registerSchema,
  loginSchema,
  createUserSchema,
  updateUserSchema,
  createRecordSchema,
  updateRecordSchema,
  recordQuerySchema,
};
