// Задание 14: бэкенд для деплоя (Render). GET / → 200 {status:'ok'}.
// Переменные окружения: PORT, JWT_SECRET (обязательно в production), CORS_ORIGIN, DB_PATH, NODE_ENV
const path = require('node:path');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const c = require('./common');

const PORT = process.env.PORT || 3014;
const IS_PROD = process.env.NODE_ENV === 'production';
if (IS_PROD && !process.env.JWT_SECRET) {
  console.error('Ошибка: в production нужна переменная окружения JWT_SECRET');
  process.exit(1);
}
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*'; // в проде укажите адрес фронтенда

const db = new DatabaseSync(process.env.DB_PATH || path.join(__dirname, 'data.db'));
db.exec(`
  CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const server = http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  console.log(req.method, p);
  Object.entries(c.SECURITY_HEADERS).forEach(([k, v]) => res.setHeader(k, v));
  res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  try {
    if (req.method === 'GET' && p === '/') return c.sendJson(res, 200, { status: 'ok', service: 'notes-api' });

    if (req.method === 'POST' && p === '/auth/register') {
      const { email, password } = await c.readBody(req);
      if (typeof email !== 'string' || !email.includes('@') || email.length > 200)
        return c.sendJson(res, 400, { error: 'Введите корректный email' });
      if (typeof password !== 'string' || password.length < 6)
        return c.sendJson(res, 400, { error: 'Пароль — минимум 6 символов' });
      const mail = email.trim().toLowerCase();
      if (db.prepare('SELECT id FROM users WHERE email = ?').get(mail))
        return c.sendJson(res, 409, { error: 'Этот email уже зарегистрирован' });
      const r = db.prepare('INSERT INTO users (email, password) VALUES (?, ?)').run(mail, c.hashPassword(password));
      return c.sendJson(res, 201, { id: Number(r.lastInsertRowid), email: mail });
    }

    if (req.method === 'POST' && p === '/auth/login') {
      const { email, password } = await c.readBody(req);
      const user = typeof email === 'string' ? db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) : null;
      if (!user || typeof password !== 'string' || !c.checkPassword(password, user.password))
        return c.sendJson(res, 401, { error: 'Неверный email или пароль' });
      return c.sendJson(res, 200, { token: c.signJwt({ sub: user.id, email: user.email }, SECRET, 3600), email: user.email });
    }

    if (p === '/notes' || p.startsWith('/notes/')) {
      const auth = c.getUserFromReq(req, SECRET);
      if (!auth) return c.sendJson(res, 401, { error: 'Нужен вход (токен отсутствует или просрочен)' });
      if (p === '/notes' && req.method === 'GET')
        return c.sendJson(res, 200, db.prepare('SELECT id, title, text, created_at FROM notes WHERE user_id = ? ORDER BY id DESC').all(auth.sub));
      if (p === '/notes' && req.method === 'POST') {
        const { title, text } = await c.readBody(req);
        if (typeof title !== 'string' || !title.trim()) return c.sendJson(res, 400, { error: 'Заголовок обязателен' });
        const r = db.prepare('INSERT INTO notes (user_id, title, text) VALUES (?, ?, ?)').run(auth.sub, title.trim().slice(0, 200), String(text || '').slice(0, 5000));
        return c.sendJson(res, 201, db.prepare('SELECT id, title, text, created_at FROM notes WHERE id = ?').get(r.lastInsertRowid));
      }
      const m = /^\/notes\/(\d+)$/.exec(p);
      if (m && req.method === 'DELETE') {
        const r = db.prepare('DELETE FROM notes WHERE id = ? AND user_id = ?').run(Number(m[1]), auth.sub);
        return r.changes ? c.sendJson(res, 204, null) : c.sendJson(res, 404, { error: 'Заметка не найдена' });
      }
    }
    c.sendJson(res, 404, { error: 'Не найдено' });
  } catch (e) {
    c.sendJson(res, e.status || 500, { error: e.status ? e.message : 'Ошибка сервера' });
    if (!e.status) console.error(e);
  }
});

c.listen(server, PORT, [`http://localhost:${PORT}`]);
