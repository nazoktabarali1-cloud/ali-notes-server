const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");

const app = express();
app.use(cors());
app.use(express.json({ limit: "15mb" }));

const PORT = process.env.PORT || 3000;
const API_KEY = (process.env.API_KEY || "").trim();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes("localhost")
    ? false
    : { rejectUnauthorized: false }
});

// ساخت خودکار جدول در اولین اجرا
async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_notes (
      user_id TEXT PRIMARY KEY,
      notes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at BIGINT NOT NULL
    );
  `);
  console.log("Database table ready.");
}

// بررسی اختیاری API Key
function checkAuth(req, res, next) {
  if (!API_KEY) return next();
  const auth = req.headers["authorization"] || "";
  if (auth === `Bearer ${API_KEY}`) return next();
  return res.status(401).json({ error: "Unauthorized: Invalid API Key" });
}

// تست زنده بودن سرور
app.get("/", (req, res) => {
  res.json({ status: "ok", app: "ali-notes-server" });
});

// دریافت یادداشت‌ها (Pull)
app.get("/api/v1/notes", checkAuth, async (req, res) => {
  try {
    const userId = String(req.query.userId || req.headers["x-user-id"] || "ali").trim();
    const result = await pool.query(
      "SELECT notes_json, updated_at FROM user_notes WHERE user_id = $1",
      [userId]
    );

    if (result.rows.length === 0) {
      return res.json({ userId, notes: [], data: [], updatedAt: 0 });
    }

    const row = result.rows[0];
    return res.json({
      userId,
      notes: row.notes_json,
      data: row.notes_json,
      updatedAt: Number(row.updated_at)
    });
  } catch (err) {
    console.error("GET /api/v1/notes error:", err);
    return res.status(500).json({ error: err.message });
  }
});

// ذخیره یادداشت‌ها (Push)
app.post("/api/v1/notes", checkAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const userId = String(req.query.userId || body.userId || req.headers["x-user-id"] || "ali").trim();
    const notesArray = Array.isArray(body.notes)
      ? body.notes
      : Array.isArray(body.data)
      ? body.data
      : [];
    const updatedAt = Number(body.updatedAt) || Date.now();

    await pool.query(
      `
      INSERT INTO user_notes (user_id, notes_json, updated_at)
      VALUES ($1, $2::jsonb, $3)
      ON CONFLICT (user_id)
      DO UPDATE SET
        notes_json = EXCLUDED.notes_json,
        updated_at = EXCLUDED.updated_at;
      `,
      [userId, JSON.stringify(notesArray), updatedAt]
    );

    return res.json({
      success: true,
      userId,
      count: notesArray.length,
      updatedAt
    });
  } catch (err) {
    console.error("POST /api/v1/notes error:", err);
    return res.status(500).json({ error: err.message });
  }
});

initDb()
  .then(() => {
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => {
    console.error("Failed to initialize database:", err);
    process.exit(1);
  });
