import fs from 'node:fs';
import path from 'node:path';
import db from './db.js';

export function runDatabaseBackup({
  dbPath = process.env.DB_PATH || path.resolve(process.cwd(), 'data/cf_daily.sqlite'),
  backupDir = process.env.BACKUP_DIR || path.resolve(process.cwd(), 'backups'),
  keepCount = 7,
  now = new Date(),
} = {}) {
  if (!fs.existsSync(dbPath)) return null;
  fs.mkdirSync(backupDir, { recursive: true });

  const dateTag = now.toISOString().slice(0, 10);
  const targetFile = path.join(backupDir, `cf_daily_${dateTag}.sqlite`);

  if (!fs.existsSync(targetFile)) {
    try {
      // Flush WAL to main db file before copying
      db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Ignore if in-memory or non-WAL
    }
    fs.copyFileSync(dbPath, targetFile);
  }

  // Prune backups older than keepCount
  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('cf_daily_') && f.endsWith('.sqlite'))
    .sort()
    .reverse();

  for (const oldFile of files.slice(keepCount)) {
    fs.unlinkSync(path.join(backupDir, oldFile));
  }

  return targetFile;
}

export function startDailyBackupScheduler() {
  try {
    runDatabaseBackup();
  } catch (err) {
    console.warn('[Backup] Initial backup skipped:', err.message);
  }
  const timer = setInterval(() => {
    try {
      runDatabaseBackup();
    } catch (err) {
      console.warn('[Backup] Scheduled backup failed:', err.message);
    }
  }, 24 * 60 * 60 * 1000);
  if (timer.unref) timer.unref();
  return timer;
}
