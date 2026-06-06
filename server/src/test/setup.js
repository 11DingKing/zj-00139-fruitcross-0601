import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const testDbDir = join(__dirname, '../data');
const testDbPath = join(testDbDir, 'fruitcross_test.db');

if (!fs.existsSync(testDbDir)) {
  fs.mkdirSync(testDbDir, { recursive: true });
}

process.env.TEST_DB_PATH = testDbPath;
