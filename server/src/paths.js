import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// server/src -> server -> repo root
export const repoRoot = path.resolve(__dirname, '..', '..');

// Canonical locations, anchored to the repo root so that every launch style
// (repo root, `npm --prefix server` with cwd=server/, Render) uses the same files.
export const DEFAULT_DB_PATH = path.join(repoRoot, 'server', 'data', 'cf_daily.sqlite');
export const DEFAULT_BACKUP_DIR = path.join(repoRoot, 'server', 'backups');

// Stray locations created by earlier cwd-dependent launches:
//  - server/server/data/ ... when `npm --prefix server` ran with cwd=server/ and a
//    repo-root-relative DB_PATH (the old .env value)
//  - data/ ... when someone set a plain `data/cf_daily.sqlite` with cwd=server/
export const LEGACY_DB_CANDIDATES = [
  path.join(repoRoot, 'server', 'server', 'data', 'cf_daily.sqlite'),
  path.join(repoRoot, 'data', 'cf_daily.sqlite'),
];

function resolveFromRepoRoot(rawValue, fallback) {
  const raw = String(rawValue ?? '').trim() || fallback;
  return path.isAbsolute(raw) ? raw : path.resolve(repoRoot, raw);
}

/**
 * DB_PATH is anchored to the repo root when relative, so launches from different
 * working directories can no longer open (or create) a second, empty database.
 * Absolute paths (e.g. a mounted volume) are used as-is.
 */
export function resolveDbPath() {
  return resolveFromRepoRoot(process.env.DB_PATH, DEFAULT_DB_PATH);
}

export function resolveBackupDir() {
  return resolveFromRepoRoot(process.env.BACKUP_DIR, DEFAULT_BACKUP_DIR);
}

function canUsePath(p) {
  try {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    if (fs.existsSync(p)) fs.accessSync(p, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** First usable location: the requested path, else an existing stray database. */
export function pickUsableDbPath() {
  const requested = resolveDbPath();
  if (canUsePath(requested)) return requested;
  for (const legacy of LEGACY_DB_CANDIDATES) {
    if (fs.existsSync(legacy) && canUsePath(legacy)) return legacy;
  }
  return DEFAULT_DB_PATH;
}

/**
 * One-time migration: if `targetPath` is empty but a stray pre-fix database
 * exists, copy it (main + WAL), verify the copy opens, then mark the stray
 * files as migrated so they are never auto-detected again.
 * Returns true when a migration happened.
 */
export function migrateLegacyDatabase(targetPath, candidates = LEGACY_DB_CANDIDATES) {
  if (fs.existsSync(targetPath)) return false;

  for (const legacy of candidates) {
    if (!fs.existsSync(legacy)) continue;

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.copyFileSync(legacy, targetPath);
    if (fs.existsSync(`${legacy}-wal`)) {
      fs.copyFileSync(`${legacy}-wal`, `${targetPath}-wal`);
    }

    // Verify the copy is openable before deprecating the stray location
    const check = new DatabaseSync(targetPath);
    check.prepare('SELECT 1').get();
    check.close();

    for (const suffix of ['', '-wal']) {
      const src = `${legacy}${suffix}`;
      if (!fs.existsSync(src)) continue;
      try {
        fs.renameSync(src, `${src}.migrated`);
      } catch (err) {
        console.warn(`[db] stray file kept in place (could not mark as migrated): ${err.message}`);
      }
    }

    console.log(`[db] migrated existing database ${legacy} -> ${targetPath}`);
    return true;
  }

  return false;
}
