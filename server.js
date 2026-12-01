// เซิร์ฟเวอร์รายรับรายจ่าย: Node.js + SQLite (node:sqlite) ไม่ต้องติดตั้งแพ็กเกจเพิ่ม
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'data.db');

const db = new DatabaseSync(DB_FILE);
db.exec(`
  CREATE TABLE IF NOT EXISTS transactions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    type          TEXT NOT NULL CHECK (type IN ('income','expense')),
    text          TEXT NOT NULL,
    amount_satang INTEGER NOT NULL CHECK (amount_satang > 0), -- เก็บเป็นสตางค์ กันทศนิยมคลาดเคลื่อน
    created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);

const listStmt = db.prepare('SELECT id, type, text, amount_satang, created_at FROM transactions ORDER BY id');
const insertStmt = db.prepare('INSERT INTO transactions (type, text, amount_satang) VALUES (?, ?, ?)');
const deleteStmt = db.prepare('DELETE FROM transactions WHERE id = ?');

// แปลงเป็นรูปแบบที่หน้าเว็บใช้: amount เป็นบาท ติดลบถ้าเป็นรายจ่าย
const toApi = (r) => ({
  id: r.id,
  type: r.type,
  text: r.text,
  amount: (r.type === 'expense' ? -1 : 1) * r.amount_satang / 100,
  created_at: r.created_at,
});

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 1e6) { reject(new Error('too large')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); } catch (e) { reject(e); }
    });
  });
}

function validate(t) {
  if (!t || !['income', 'expense'].includes(t.type)) return null;
  const text = String(t.text ?? '').trim();
  const satang = Math.round(Math.abs(Number(t.amount)) * 100);
  if (!text || !Number.isFinite(satang) || satang <= 0) return null;
  return { type: t.type, text: text.slice(0, 200), satang };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(__dirname, 'index.html')));
    }
    if (url.pathname === '/api/transactions' && req.method === 'GET') {
      return send(res, 200, listStmt.all().map(toApi));
    }
    if (url.pathname === '/api/transactions' && req.method === 'POST') {
      const body = await readBody(req);
      // รับได้ทั้งรายการเดียว และอาร์เรย์ (ใช้นำเข้าข้อมูลเก่าจาก localStorage)
      const items = Array.isArray(body) ? body : [body];
      const valid = items.map(validate).filter(Boolean);
      if (!valid.length) return send(res, 400, { error: 'ข้อมูลไม่ถูกต้อง' });
      db.exec('BEGIN');
      try {
        for (const v of valid) insertStmt.run(v.type, v.text, v.satang);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return send(res, 201, { inserted: valid.length });
    }
    const m = url.pathname.match(/^\/api\/transactions\/(\d+)$/);
    if (m && req.method === 'DELETE') {
      deleteStmt.run(Number(m[1]));
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'server error' });
  }
});

// ผูกกับ localhost เท่านั้น เพราะยังไม่มีระบบล็อกอิน (ใช้คนเดียวในเครื่อง)
server.listen(PORT, '127.0.0.1', () => {
  console.log(`เปิดที่ http://localhost:${PORT}  (ฐานข้อมูล: ${DB_FILE})`);
});
