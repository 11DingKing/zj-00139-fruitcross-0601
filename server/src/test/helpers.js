import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const SECRET_KEY = 'fruitcross-secret-key-2024';

let dbModule = null;

const loadDbModule = async () => {
  if (!dbModule) {
    dbModule = await import('../database.js');
  }
  return dbModule;
};

export const getTestDbPath = (testId) => {
  return join(__dirname, '../data', `fruitcross_test_${testId}.db`);
};

export const generateToken = (user) => {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role, name: user.name },
    SECRET_KEY,
    { expiresIn: '7d' }
  );
};

export const initTestDb = async (testId) => {
  const { initDb, closeDb } = await loadDbModule();

  await closeDb();

  const testDbPath = getTestDbPath(testId);
  process.env.TEST_DB_PATH = testDbPath;

  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }

  const db = initDb(testDbPath);

  await new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('importer', 'stall')),
        name TEXT NOT NULL,
        contact TEXT,
        credit_rating INTEGER DEFAULT 100,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS batches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        importer_id INTEGER NOT NULL,
        category TEXT NOT NULL,
        origin TEXT NOT NULL,
        arrival_date DATE NOT NULL,
        total_quantity INTEGER NOT NULL,
        remaining_quantity INTEGER NOT NULL,
        shelf_life_days INTEGER NOT NULL,
        remaining_shelf_life INTEGER NOT NULL,
        cost_price REAL NOT NULL,
        current_price REAL NOT NULL,
        status TEXT DEFAULT 'selling' CHECK(status IN ('selling', 'clearance', 'expired', 'sold_out', 'archived')),
        is_on_sale INTEGER DEFAULT 1,
        is_auction_mode INTEGER DEFAULT 0,
        auction_start_time DATETIME,
        auction_end_time DATETIME,
        auction_status TEXT DEFAULT 'inactive',
        min_bid_price REAL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (importer_id) REFERENCES users (id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER NOT NULL,
        stall_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        bid_price REAL NOT NULL,
        status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'rejected', 'delivered', 'bidding', 'won', 'lost')),
        confirmed_at DATETIME,
        rejection_reason TEXT,
        is_auction_bid INTEGER DEFAULT 0,
        auction_rank INTEGER,
        auction_score REAL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (batch_id) REFERENCES batches (id),
        FOREIGN KEY (stall_id) REFERENCES users (id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER NOT NULL,
        order_id INTEGER NOT NULL,
        cost_price REAL NOT NULL,
        sell_price REAL NOT NULL,
        quantity INTEGER NOT NULL,
        profit REAL NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (batch_id) REFERENCES batches (id),
        FOREIGN KEY (order_id) REFERENCES orders (id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS losses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        reason TEXT NOT NULL,
        loss_amount REAL NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (batch_id) REFERENCES batches (id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS pickup_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        stall_id INTEGER NOT NULL,
        importer_id INTEGER NOT NULL,
        pickup_code TEXT UNIQUE NOT NULL,
        scheduled_time DATETIME NOT NULL,
        actual_time DATETIME,
        status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'scheduled', 'confirmed', 'completed', 'cancelled')),
        total_quantity INTEGER DEFAULT 0,
        total_amount REAL DEFAULT 0,
        actual_amount REAL,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (stall_id) REFERENCES users (id),
        FOREIGN KEY (importer_id) REFERENCES users (id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS pickup_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pickup_order_id INTEGER NOT NULL,
        order_id INTEGER NOT NULL,
        batch_id INTEGER NOT NULL,
        category TEXT NOT NULL,
        origin TEXT NOT NULL,
        ordered_quantity INTEGER NOT NULL,
        actual_quantity INTEGER,
        unit_price REAL NOT NULL,
        subtotal REAL NOT NULL,
        actual_subtotal REAL,
        FOREIGN KEY (pickup_order_id) REFERENCES pickup_orders (id),
        FOREIGN KEY (order_id) REFERENCES orders (id),
        FOREIGN KEY (batch_id) REFERENCES batches (id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS settlement_periods (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        period_name TEXT NOT NULL,
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        status TEXT DEFAULT 'active' CHECK(status IN ('active', 'closed', 'finalized')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS settlements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        period_id INTEGER NOT NULL,
        stall_id INTEGER NOT NULL,
        importer_id INTEGER NOT NULL,
        settlement_code TEXT UNIQUE NOT NULL,
        total_orders INTEGER DEFAULT 0,
        total_quantity INTEGER DEFAULT 0,
        total_sales_amount REAL DEFAULT 0,
        total_cost_amount REAL DEFAULT 0,
        total_profit REAL DEFAULT 0,
        status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'stall_confirmed', 'importer_confirmed', 'finalized', 'disputed')),
        stall_confirmed_at DATETIME,
        importer_confirmed_at DATETIME,
        finalized_at DATETIME,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (period_id) REFERENCES settlement_periods (id),
        FOREIGN KEY (stall_id) REFERENCES users (id),
        FOREIGN KEY (importer_id) REFERENCES users (id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS settlement_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        settlement_id INTEGER NOT NULL,
        order_id INTEGER NOT NULL,
        batch_id INTEGER NOT NULL,
        category TEXT NOT NULL,
        origin TEXT NOT NULL,
        pickup_date DATE,
        quantity INTEGER NOT NULL,
        cost_price REAL NOT NULL,
        sell_price REAL NOT NULL,
        subtotal_cost REAL NOT NULL,
        subtotal_sales REAL NOT NULL,
        profit REAL NOT NULL,
        FOREIGN KEY (settlement_id) REFERENCES settlements (id),
        FOREIGN KEY (order_id) REFERENCES orders (id),
        FOREIGN KEY (batch_id) REFERENCES batches (id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS credit_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        order_id INTEGER,
        change_amount INTEGER NOT NULL,
        reason TEXT NOT NULL,
        new_rating INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users (id),
        FOREIGN KEY (order_id) REFERENCES orders (id)
      )`, resolve);
    });
  });

  return { db, run: dbModule.run, get: dbModule.get, all: dbModule.all };
};

export const cleanupTestDb = async (testId) => {
  const { closeDb } = await loadDbModule();
  await closeDb();

  const testDbPath = getTestDbPath(testId);
  if (fs.existsSync(testDbPath)) {
    try {
      fs.unlinkSync(testDbPath);
    } catch (e) {
    }
  }
};

export const createTestUser = async (role, username, name, creditRating = 100) => {
  const { run, get } = await loadDbModule();

  const salt = bcrypt.genSaltSync(10);
  const hashedPassword = bcrypt.hashSync('test123456', salt);

  const result = await run(
    `INSERT INTO users (username, password, role, name, contact, credit_rating)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [username, hashedPassword, role, name, `1380000000${Math.floor(Math.random() * 1000)}`, creditRating]
  );

  const user = await get('SELECT * FROM users WHERE id = ?', [result.id]);
  return {
    ...user,
    token: generateToken(user)
  };
};

export const createTestBatch = async (importerId, overrides = {}) => {
  const { run, get } = await loadDbModule();

  const today = new Date();
  const formatDate = (d) => d.toISOString().split('T')[0];
  const addDays = (d, n) => {
    const nd = new Date(d);
    nd.setDate(nd.getDate() + n);
    return formatDate(nd);
  };

  const defaults = {
    category: '榴莲',
    origin: '泰国',
    arrival_date: addDays(today, -3),
    total_quantity: 500,
    shelf_life_days: 15,
    remaining_shelf_life: 12,
    cost_price: 280,
    current_price: 350,
    status: 'selling',
    is_on_sale: 1
  };

  const data = { ...defaults, ...overrides };
  const remaining_shelf_life = data.remaining_shelf_life;

  let status = data.status;
  let actualPrice = data.current_price;

  if (remaining_shelf_life <= 0) {
    status = 'expired';
  } else if (remaining_shelf_life <= 3) {
    status = 'clearance';
    actualPrice = Math.round(data.current_price * 0.8 * 100) / 100;
  }

  const result = await run(
    `INSERT INTO batches (importer_id, category, origin, arrival_date, total_quantity, remaining_quantity,
                          shelf_life_days, remaining_shelf_life, cost_price, current_price, status, is_on_sale,
                          is_auction_mode, auction_start_time, auction_end_time, auction_status, min_bid_price)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      importerId,
      data.category,
      data.origin,
      data.arrival_date,
      data.total_quantity,
      data.total_quantity,
      data.shelf_life_days,
      remaining_shelf_life,
      data.cost_price,
      actualPrice,
      status,
      data.is_on_sale,
      data.is_auction_mode || 0,
      data.auction_start_time || null,
      data.auction_end_time || null,
      data.auction_status || 'inactive',
      data.min_bid_price || null
    ]
  );

  return await get('SELECT * FROM batches WHERE id = ?', [result.id]);
};

export const createTestOrder = async (stallId, batchId, quantity, bidPrice, isAuctionBid = 0) => {
  const { run, get } = await loadDbModule();

  const result = await run(
    `INSERT INTO orders (batch_id, stall_id, quantity, bid_price, status, is_auction_bid)
     VALUES (?, ?, ?, ?, 'pending', ?)`,
    [batchId, stallId, quantity, bidPrice, isAuctionBid]
  );

  return await get('SELECT * FROM orders WHERE id = ?', [result.id]);
};

export const authRequest = (app, token) => {
  return {
    get: (url) => request(app).get(url).set('Authorization', `Bearer ${token}`),
    post: (url) => request(app).post(url).set('Authorization', `Bearer ${token}`),
    put: (url) => request(app).put(url).set('Authorization', `Bearer ${token}`),
    delete: (url) => request(app).delete(url).set('Authorization', `Bearer ${token}`)
  };
};

export const getBatchRemaining = async (batchId) => {
  const { get } = await loadDbModule();

  const result = await get(
    `SELECT b.*,
            COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
     FROM batches b
     LEFT JOIN orders o ON b.id = o.batch_id
     WHERE b.id = ?
     GROUP BY b.id`,
    [batchId]
  );
  return result ? result.total_quantity - result.sold_quantity : null;
};

export const getBatchSoldQuantity = async (batchId) => {
  const { get } = await loadDbModule();

  const result = await get(
    `SELECT COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as total
     FROM orders o WHERE o.batch_id = ?`,
    [batchId]
  );
  return result ? result.total : 0;
};

export const getTransactionsForBatch = async (batchId) => {
  const { all } = await loadDbModule();
  return await all('SELECT * FROM transactions WHERE batch_id = ?', [batchId]);
};

export const getLossesForBatch = async (batchId) => {
  const { all } = await loadDbModule();
  return await all('SELECT * FROM losses WHERE batch_id = ?', [batchId]);
};

export const runSql = async (sql, params = []) => {
  const { run } = await loadDbModule();
  return await run(sql, params);
};

export const getSql = async (sql, params = []) => {
  const { get } = await loadDbModule();
  return await get(sql, params);
};

export const allSql = async (sql, params = []) => {
  const { all } = await loadDbModule();
  return await all(sql, params);
};

export const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
