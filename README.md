# Finance Backend API

A clean, role-based finance data management API built with **Node.js**, **Express**, **SQLite** (`better-sqlite3`), and **Zod** for validation.

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Copy env file
cp .env.example .env

# 3. Start the server
npm start           # production
npm run dev         # with hot reload (nodemon)
```

The server starts on **http://localhost:3000**.  
A default admin account is seeded on first run:

| Field    | Value                  |
|----------|------------------------|
| Email    | `admin@finance.local`  |
| Password | `Admin@1234`           |

---

## Project Structure

```
src/
├── app.js                  # Entry point, middleware setup, route mounting
├── config/
│   └── database.js         # SQLite init, schema creation, admin seed
├── middleware/
│   ├── auth.js             # JWT verification, attaches req.user
│   ├── roles.js            # requireRole() with hierarchy support
│   └── validate.js         # Zod body/query validation wrappers
├── routes/
│   ├── auth.js             # /api/auth  — register, login, me
│   ├── users.js            # /api/users — admin CRUD
│   ├── records.js          # /api/records — financial records CRUD
│   └── dashboard.js        # /api/dashboard — summary + analytics
└── validators/
    └── schemas.js          # All Zod schemas in one place
```

---

## Role Model

| Role       | Rank | Capabilities                                              |
|------------|------|-----------------------------------------------------------|
| `viewer`   | 1    | Read records, view summary & recent activity              |
| `analyst`  | 2    | All viewer rights + create/update their own records, access full analytics |
| `admin`    | 3    | Full access — manage users, all records, soft delete      |

`requireRole('analyst+')` means "analyst or above" (rank ≥ 2).

---

## API Reference

All protected routes require the header:
```
Authorization: Bearer <token>
```

### Auth

| Method | Endpoint           | Access  | Description               |
|--------|--------------------|---------|---------------------------|
| POST   | `/api/auth/register` | Public | Register a new viewer account |
| POST   | `/api/auth/login`    | Public | Returns JWT token         |
| GET    | `/api/auth/me`       | All    | Current user info         |

#### POST /api/auth/register
```json
{ "name": "Jane Doe", "email": "jane@example.com", "password": "secret123" }
```

#### POST /api/auth/login
```json
{ "email": "jane@example.com", "password": "secret123" }
```
Response:
```json
{ "token": "eyJ...", "expiresIn": "24h", "user": { "id": 2, "role": "viewer" } }
```

---

### Users  *(admin only)*

| Method | Endpoint           | Description                         |
|--------|--------------------|-------------------------------------|
| GET    | `/api/users`       | List all users (filter: role, status, search) |
| GET    | `/api/users/:id`   | Get a single user                   |
| POST   | `/api/users`       | Create user with any role           |
| PATCH  | `/api/users/:id`   | Update name, role, or status        |
| DELETE | `/api/users/:id`   | Hard delete user                    |

#### POST /api/users body
```json
{
  "name": "Bob Smith",
  "email": "bob@example.com",
  "password": "bobpass123",
  "role": "analyst",
  "status": "active"
}
```

#### PATCH /api/users/:id body (any subset)
```json
{ "role": "analyst", "status": "inactive" }
```

---

### Financial Records

| Method | Endpoint           | Access     | Description                         |
|--------|--------------------|------------|-------------------------------------|
| GET    | `/api/records`     | viewer+    | Paginated list with filters         |
| GET    | `/api/records/:id` | viewer+    | Single record                       |
| POST   | `/api/records`     | analyst+   | Create a record                     |
| PATCH  | `/api/records/:id` | analyst+   | Update (analysts: own records only) |
| DELETE | `/api/records/:id` | admin      | Soft delete                         |

#### POST /api/records body
```json
{
  "amount": 2500.00,
  "type": "income",
  "category": "Salary",
  "date": "2024-01-15",
  "notes": "January salary"
}
```

#### GET /api/records — query parameters

| Param      | Example            | Description               |
|------------|--------------------|---------------------------|
| `type`     | `income`           | Filter by income/expense  |
| `category` | `Salary`           | Partial match on category |
| `from`     | `2024-01-01`       | Date range start          |
| `to`       | `2024-03-31`       | Date range end            |
| `search`   | `salary`           | Search notes and category |
| `page`     | `2`                | Page number (default: 1)  |
| `limit`    | `10`               | Per page (default: 20, max: 100) |

---

### Dashboard

| Method | Endpoint                    | Access   | Description                         |
|--------|-----------------------------|----------|-------------------------------------|
| GET    | `/api/dashboard/summary`    | viewer+  | Total income, expenses, net balance |
| GET    | `/api/dashboard/recent`     | viewer+  | Latest N transactions               |
| GET    | `/api/dashboard/overview`   | viewer+  | Combined summary + recent + categories |
| GET    | `/api/dashboard/categories` | analyst+ | Category-wise totals                |
| GET    | `/api/dashboard/trends`     | analyst+ | Monthly/weekly income vs expenses   |

#### GET /api/dashboard/trends query params
- `period=monthly` (default) or `period=weekly`

#### GET /api/dashboard/summary response
```json
{
  "summary": {
    "total_income": 15000.00,
    "total_expenses": 8200.00,
    "net_balance": 6800.00,
    "total_records": 42
  }
}
```

All date-filtered endpoints accept `?from=YYYY-MM-DD&to=YYYY-MM-DD`.

---

## Error Responses

All errors follow a consistent shape:

```json
{ "error": "Short message" }
{ "error": "Validation failed", "details": [{ "field": "amount", "message": "Required" }] }
```

| Status | Meaning                           |
|--------|-----------------------------------|
| 400    | Validation error / bad request    |
| 401    | Missing/invalid token             |
| 403    | Correct token, insufficient role  |
| 404    | Resource not found                |
| 409    | Conflict (duplicate email)        |
| 500    | Unexpected server error           |

---

## Design Decisions & Assumptions

1. **SQLite with better-sqlite3** — Synchronous API keeps route handlers clean. WAL mode + foreign keys enabled by default. Fine for this scope; swap to PostgreSQL for production by changing the DB layer only.

2. **Soft delete for records** — `deleted_at` timestamp lets admins recover data if needed; all queries filter `WHERE deleted_at IS NULL`.

3. **Analyst ownership** — Analysts may only edit records they created. Admins can edit any record. This reflects realistic multi-user finance workflows.

4. **Public registration always creates viewers** — Any role escalation must go through an admin, preventing privilege escalation via the registration endpoint.

5. **Role hierarchy in middleware** — `requireRole('analyst+')` uses a numeric rank map, making it trivial to add new roles later without changing every route.

6. **Zod for validation** — Schemas are co-located in one file so the complete data contract is visible at a glance.

7. **JWT with 24h expiry** — Stateless, no refresh token for simplicity. Token secret is read from `.env`.

8. **Database indexes** — Added on `type`, `category`, `date`, and `deleted_at` to keep filter queries fast even at scale.

---

## Optional Enhancements Included

- ✅ JWT authentication
- ✅ Pagination with total/pages metadata
- ✅ Search support (notes + category)
- ✅ Soft delete
- ✅ `/api/dashboard/overview` composite endpoint (reduces round-trips)
- ✅ Consistent error shape across all routes
