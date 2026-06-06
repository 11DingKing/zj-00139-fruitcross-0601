import sqlite3 from "sqlite3";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

let dbPath =
  process.env.TEST_DB_PATH || join(__dirname, "../data/fruitcross.db");
let dbInstance = null;

export const initDb = (customPath = null) => {
  if (customPath) {
    dbPath = customPath;
  }
  if (dbInstance) {
    return dbInstance;
  }
  dbInstance = new sqlite3.Database(dbPath, (err) => {
    if (err) {
      console.error("数据库连接失败:", err.message);
    } else if (!process.env.TEST_DB_PATH) {
      console.log("数据库连接成功");
    }
  });
  return dbInstance;
};

export const closeDb = () => {
  return new Promise((resolve, reject) => {
    if (dbInstance) {
      dbInstance.close((err) => {
        dbInstance = null;
        if (err) reject(err);
        else resolve();
      });
    } else {
      resolve();
    }
  });
};

const getDb = () => {
  if (!dbInstance) {
    return initDb();
  }
  return dbInstance;
};

export const run = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    const db = getDb();
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ id: this.lastID, changes: this.changes });
    });
  });
};

export const get = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    const db = getDb();
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

export const all = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    const db = getDb();
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
};

export default getDb();
