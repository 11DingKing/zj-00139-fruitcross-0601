import sqlite3 from "sqlite3";
import bcrypt from "bcryptjs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const dataDir = join(__dirname, "../data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = join(dataDir, "fruitcross.db");

const db = new sqlite3.Database(dbPath);

const initDb = () => {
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
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (importer_id) REFERENCES users (id)
    )`);

    db.run(
      `ALTER TABLE batches ADD COLUMN is_auction_mode INTEGER DEFAULT 0`,
      () => {},
    );
    db.run(
      `ALTER TABLE batches ADD COLUMN auction_start_time DATETIME`,
      () => {},
    );
    db.run(
      `ALTER TABLE batches ADD COLUMN auction_end_time DATETIME`,
      () => {},
    );
    db.run(
      `ALTER TABLE batches ADD COLUMN auction_status TEXT DEFAULT 'inactive'`,
      () => {},
    );
    db.run(`ALTER TABLE batches ADD COLUMN min_bid_price REAL`, () => {});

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

    db.run(
      `ALTER TABLE orders ADD COLUMN is_auction_bid INTEGER DEFAULT 0`,
      () => {},
    );
    db.run(`ALTER TABLE orders ADD COLUMN auction_rank INTEGER`, () => {});
    db.run(`ALTER TABLE orders ADD COLUMN auction_score REAL`, () => {});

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
    )`);

    db.run(
      `CREATE INDEX IF NOT EXISTS idx_batches_importer ON batches(importer_id)`,
    );
    db.run(`CREATE INDEX IF NOT EXISTS idx_batches_status ON batches(status)`);
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_batches_auction_status ON batches(auction_status)`,
    );
    db.run(`CREATE INDEX IF NOT EXISTS idx_orders_batch ON orders(batch_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_orders_stall ON orders(stall_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)`);
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_credit_records_user ON credit_records(user_id)`,
    );
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_pickup_orders_stall ON pickup_orders(stall_id)`,
    );
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_pickup_orders_importer ON pickup_orders(importer_id)`,
    );
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_pickup_orders_status ON pickup_orders(status)`,
    );
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_pickup_items_pickup ON pickup_items(pickup_order_id)`,
    );
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_settlements_stall ON settlements(stall_id)`,
    );
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_settlements_importer ON settlements(importer_id)`,
    );
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_settlements_period ON settlements(period_id)`,
    );
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_settlements_status ON settlements(status)`,
    );
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_settlement_items_settlement ON settlement_items(settlement_id)`,
    );

    const salt = bcrypt.genSaltSync(10);

    const importerPassword = bcrypt.hashSync("importer123", salt);
    db.run(
      `INSERT OR IGNORE INTO users (username, password, role, name, contact, credit_rating) 
            VALUES (?, ?, 'importer', ?, ?, ?)`,
      [
        "importer001",
        importerPassword,
        "云南鑫达进出口贸易有限公司",
        "13800138001",
        100,
      ],
    );

    const stallPassword1 = bcrypt.hashSync("stall123", salt);
    db.run(
      `INSERT OR IGNORE INTO users (username, password, role, name, contact, credit_rating) 
            VALUES (?, ?, 'stall', ?, ?, ?)`,
      [
        "stall001",
        stallPassword1,
        "昆明金马市场A档-王氏果业",
        "13900139001",
        95,
      ],
    );

    db.run(
      `INSERT OR IGNORE INTO users (username, password, role, name, contact, credit_rating) 
            VALUES (?, ?, 'stall', ?, ?, ?)`,
      [
        "stall002",
        stallPassword1,
        "昆明金马市场B档-李氏鲜果",
        "13900139002",
        88,
      ],
    );

    const today = new Date();
    const formatDate = (d) => d.toISOString().split("T")[0];
    const addDays = (d, n) => {
      const nd = new Date(d);
      nd.setDate(nd.getDate() + n);
      return formatDate(nd);
    };

    db.run(
      `INSERT OR IGNORE INTO batches (importer_id, category, origin, arrival_date, total_quantity, remaining_quantity, shelf_life_days, remaining_shelf_life, cost_price, current_price, status, is_on_sale)
            VALUES (1, '榴莲', '泰国', ?, 500, 500, 15, 12, 280, 350, 'selling', 1)`,
      [addDays(today, -3)],
    );

    db.run(
      `INSERT OR IGNORE INTO batches (importer_id, category, origin, arrival_date, total_quantity, remaining_quantity, shelf_life_days, remaining_shelf_life, cost_price, current_price, status, is_on_sale)
            VALUES (1, '山竹', '泰国', ?, 800, 800, 20, 18, 120, 160, 'selling', 1)`,
      [addDays(today, -2)],
    );

    db.run(
      `INSERT OR IGNORE INTO batches (importer_id, category, origin, arrival_date, total_quantity, remaining_quantity, shelf_life_days, remaining_shelf_life, cost_price, current_price, status, is_on_sale)
            VALUES (1, '榴莲', '马来西亚', ?, 300, 300, 10, 3, 320, 380, 'clearance', 1)`,
      [addDays(today, -7)],
    );

    const auctionStart = new Date();
    auctionStart.setHours(auctionStart.getHours() - 1);
    const auctionEnd = new Date();
    auctionEnd.setHours(auctionEnd.getHours() + 2);

    db.run(
      `INSERT OR IGNORE INTO batches (importer_id, category, origin, arrival_date, total_quantity, remaining_quantity, shelf_life_days, remaining_shelf_life, cost_price, current_price, status, is_on_sale, is_auction_mode, auction_start_time, auction_end_time, auction_status, min_bid_price)
            VALUES (1, '车厘子', '智利', ?, 400, 400, 25, 20, 180, 220, 'selling', 1, 1, ?, ?, 'active', 200)`,
      [
        addDays(today, -1),
        auctionStart.toISOString(),
        auctionEnd.toISOString(),
      ],
    );

    const thisMonth = new Date();
    const monthStart = new Date(
      thisMonth.getFullYear(),
      thisMonth.getMonth(),
      1,
    );
    const monthEnd = new Date(
      thisMonth.getFullYear(),
      thisMonth.getMonth() + 1,
      0,
    );
    const monthName = `${thisMonth.getFullYear()}年${thisMonth.getMonth() + 1}月结算周期`;

    db.run(
      `INSERT OR IGNORE INTO settlement_periods (period_name, start_date, end_date, status)
            VALUES (?, ?, ?, 'active')`,
      [monthName, formatDate(monthStart), formatDate(monthEnd)],
    );

    const lastMonth = new Date(
      thisMonth.getFullYear(),
      thisMonth.getMonth() - 1,
      1,
    );
    const lastMonthStart = new Date(
      lastMonth.getFullYear(),
      lastMonth.getMonth(),
      1,
    );
    const lastMonthEnd = new Date(
      lastMonth.getFullYear(),
      lastMonth.getMonth() + 1,
      0,
    );
    const lastMonthName = `${lastMonth.getFullYear()}年${lastMonth.getMonth() + 1}月结算周期`;

    db.run(
      `INSERT OR IGNORE INTO settlement_periods (period_name, start_date, end_date, status)
            VALUES (?, ?, ?, 'closed')`,
      [lastMonthName, formatDate(lastMonthStart), formatDate(lastMonthEnd)],
    );

    console.log("数据库初始化完成！");
    console.log("测试账号:");
    console.log("  进口商: importer001 / importer123");
    console.log("  档口1: stall001 / stall123");
    console.log("  档口2: stall002 / stall123");
  });
};

initDb();
db.close();
