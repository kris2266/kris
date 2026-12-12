const express = require('express');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Подключаем базу данных (файл создастся автоматически)
const db = new Database(path.join(__dirname, 'database.sqlite'));

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ======================== ИНИЦИАЛИЗАЦИЯ ТАБЛИЦ ========================
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fio TEXT NOT NULL,
    house TEXT NOT NULL,
    flat TEXT NOT NULL,
    phone TEXT NOT NULL,
    public_name INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    material TEXT,
    weight REAL,
    event_id TEXT,
    points INTEGER NOT NULL,
    status TEXT DEFAULT 'pending',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    delta INTEGER NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS redemptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    price INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// ======================== API ========================

// Получить пользователей
app.get('/api/users', (req, res) => {
  const rows = db.prepare('SELECT * FROM users ORDER BY id').all();
  res.json(rows);
});

// Регистрация
app.post('/api/register', (req, res) => {
  const { fio, house, flat, phone, publicName } = req.body;
  try {
    const exists = db.prepare('SELECT id FROM users WHERE phone = ? AND house = ? AND flat = ?').get(phone, house, flat);
    if (exists) return res.status(400).json({ error: 'Этот житель уже зарегистрирован' });

    const info = db.prepare(`
      INSERT INTO users (fio, house, flat, phone, public_name) 
      VALUES (?, ?, ?, ?, ?)
    `).run(fio, house, flat, phone, publicName ? 1 : 0);

    const newUser = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    res.json(newUser);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Обновить видимость ФИО
app.patch('/api/users/:id', (req, res) => {
  const id = Number(req.params.id);
  const { publicName } = req.body;
  try {
    db.prepare('UPDATE users SET public_name = ? WHERE id = ?').run(publicName ? 1 : 0, id);
    res.json(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Получить заявки
app.get('/api/requests', (req, res) => {
  const rows = db.prepare('SELECT * FROM requests ORDER BY id DESC').all();
  res.json(rows);
});

// Создать заявку
app.post('/api/requests', (req, res) => {
  const { userId, type, material, weight, eventId, points } = req.body;
  try {
    const info = db.prepare(`
      INSERT INTO requests (user_id, type, material, weight, event_id, points)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, type, material || null, weight || null, eventId || null, points);

    const newReq = db.prepare('SELECT * FROM requests WHERE id = ?').get(info.lastInsertRowid);
    res.json(newReq);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Подтвердить / отклонить заявку
app.patch('/api/requests/:id', (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;
  try {
    const reqRow = db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
    if (!reqRow) return res.status(404).json({ error: 'Заявка не найдена' });

    db.prepare('UPDATE requests SET status = ? WHERE id = ?').run(status, id);

    if (status === 'approved') {
      const reason = reqRow.type === 'drop' 
        ? `Подтверждено: ${reqRow.material}, ${reqRow.weight} кг` 
        : `Участие: ${reqRow.event_id}`;
      
      db.prepare(`
        INSERT INTO ledger (user_id, delta, reason) 
        VALUES (?, ?, ?)
      `).run(reqRow.user_id, reqRow.points, reason);
    }
    res.json({ ...reqRow, status });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Получить историю начислений
app.get('/api/ledger', (req, res) => {
  const rows = db.prepare('SELECT * FROM ledger ORDER BY id DESC').all();
  res.json(rows);
});

// Добавить начисление (для тестовых данных)
app.post('/api/ledger', (req, res) => {
  const { userId, delta, reason } = req.body;
  try {
    const info = db.prepare('INSERT INTO ledger (user_id, delta, reason) VALUES (?, ?, ?)').run(userId, delta, reason);
    res.json(db.prepare('SELECT * FROM ledger WHERE id = ?').get(info.lastInsertRowid));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Получить историю обменов
app.get('/api/redemptions', (req, res) => {
  const rows = db.prepare('SELECT * FROM redemptions ORDER BY id DESC').all();
  res.json(rows);
});

// Создать обмен (купон)
app.post('/api/redemptions', (req, res) => {
  const { userId, name, price } = req.body;
  try {
    const info = db.prepare('INSERT INTO redemptions (user_id, name, price) VALUES (?, ?, ?)').run(userId, name, price);
    
    // Списываем баллы
    db.prepare('INSERT INTO ledger (user_id, delta, reason) VALUES (?, ?, ?)').run(userId, -price, `Демо-купон: ${name}`);
    
    res.json(db.prepare('SELECT * FROM redemptions WHERE id = ?').get(info.lastInsertRowid));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Полный сброс (удаление всех данных)
app.delete('/api/reset', (req, res) => {
  try {
    db.exec('DELETE FROM redemptions; DELETE FROM ledger; DELETE FROM requests; DELETE FROM users;');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Отдаем SPA (все остальные запросы ведут на index.html)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ======================== ЗАПУСК ========================
app.listen(PORT, () => {
  console.log(`🚀 Сервер запущен на порту ${PORT}`);
  console.log(`📁 База данных: ${path.join(__dirname, 'database.sqlite')}`);
});