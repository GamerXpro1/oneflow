// Backup the 1Flow SQLite database with VACUUM INTO.
// Usage: npm run backup   (optional: BACKUP_DIR=..., BACKUP_KEEP=14)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const DB_PATH = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(DATA_DIR, 'oneflow.db');
const BACKUP_DIR = process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : path.join(DATA_DIR, 'backups');
const KEEP = Math.max(1, Number(process.env.BACKUP_KEEP) || 14);

if (!fs.existsSync(DB_PATH)) {
  console.error(`Database not found: ${DB_PATH}`);
  process.exit(1);
}
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const target = path.join(BACKUP_DIR, `oneflow-${stamp}.db`);
if (fs.existsSync(target)) {
  console.error(`Backup already exists: ${target}`);
  process.exit(1);
}

const db = new DatabaseSync(DB_PATH, { readOnly: true });
try {
  db.prepare('VACUUM INTO ?').run(target);
} finally {
  db.close();
}

// Copy uploaded images next to the database backup so a restore is complete.
const uploads = path.join(DATA_DIR, 'uploads');
const uploadsCopy = path.join(BACKUP_DIR, `uploads-${stamp}`);
if (fs.existsSync(uploads)) {
  const files = fs.readdirSync(uploads).filter((f) => fs.statSync(path.join(uploads, f)).isFile());
  if (files.length) {
    fs.mkdirSync(uploadsCopy, { recursive: true });
    for (const f of files) fs.copyFileSync(path.join(uploads, f), path.join(uploadsCopy, f));
  }
}

// Keep only the most recent backups.
const old = fs.readdirSync(BACKUP_DIR)
  .filter((f) => /^oneflow-.*\.db$/.test(f))
  .sort()
  .slice(0, -KEEP);
for (const f of old) fs.rmSync(path.join(BACKUP_DIR, f), { force: true });
const size = (fs.statSync(target).size / 1024).toFixed(1);
console.log(`Backup written: ${target} (${size} KB)`);
console.log(`Backups kept: ${Math.min(KEEP, fs.readdirSync(BACKUP_DIR).filter((f) => /^oneflow-.*\.db$/.test(f)).length)}`);
console.log('To restore: stop the server, replace data/oneflow.db with the backup file, then start the server.');
