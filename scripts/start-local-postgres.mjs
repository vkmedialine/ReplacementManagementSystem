import EmbeddedPostgres from 'embedded-postgres';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, '.pgdata');

const dbName = process.env.POSTGRES_DB || 'service_center_db';

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: process.env.POSTGRES_USER || 'postgres',
  password: process.env.POSTGRES_PASSWORD || 'postgres',
  port: Number(process.env.POSTGRES_PORT || 5433),
  persistent: true,
});

async function main() {
  const isInitialized = fs.existsSync(path.join(dataDir, 'PG_VERSION'));
  if (!isInitialized) {
    console.log('[Local PostgreSQL] Initializing PostgreSQL data directory at', dataDir);
    await pg.initialise();
  }

  // Check and clean up stale postmaster.pid if defunct
  const pidFile = path.join(dataDir, 'postmaster.pid');
  if (fs.existsSync(pidFile)) {
    try {
      const pidContent = fs.readFileSync(pidFile, 'utf8');
      const pid = parseInt(pidContent.split('\n')[0].trim(), 10);
      let isAlive = false;
      try {
        process.kill(pid, 0);
        isAlive = true;
      } catch {
        isAlive = false;
      }
      if (!isAlive) {
        console.log('[Local PostgreSQL] Removing stale postmaster.pid for defunct PID', pid);
        fs.unlinkSync(pidFile);
      }
    } catch {
      // ignore
    }
  }

  console.log(`[Local PostgreSQL] Starting PostgreSQL on port ${process.env.POSTGRES_PORT || 5433}...`);
  await pg.start();

  try {
    await pg.createDatabase(dbName);
    console.log(`[Local PostgreSQL] Created database: ${dbName}`);
  } catch (err) {
    // Database already exists
    console.log(`[Local PostgreSQL] Database ${dbName} already ready.`);
  }

  console.log(
    `[Local PostgreSQL] Ready! Connection URL: postgresql://${process.env.POSTGRES_USER || 'postgres'}:***@localhost:${process.env.POSTGRES_PORT || 5433}/${dbName}`
  );

  const shutdown = async () => {
    console.log('\n[Local PostgreSQL] Stopping PostgreSQL...');
    try {
      await pg.stop();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[Local PostgreSQL] Failed to start:', err);
  process.exit(1);
});
