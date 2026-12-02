import crypto from 'crypto';
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import {
  COLORS,
  ensurePostgresRunning,
  isLocalHost,
  isWindows,
  loadEnvFiles,
  logTag,
  npmCmd,
  resolveDbTarget,
  rootDir,
  runCommand,
  stopManagedPostgres,
} from './lib/runtime.mjs';

const logSetup = (msg, color = COLORS.cyan) => logTag('setup', msg, color);

function randomHex64() {
  return crypto.randomBytes(32).toString('hex');
}

function buildDefaultEnvContent() {
  const examplePath = path.join(rootDir, '.env.example');
  let content = fs.existsSync(examplePath)
    ? fs.readFileSync(examplePath, 'utf8')
    : [
        'NODE_ENV=development',
        'PORT=5001',
        'FRONTEND_URL="http://localhost:5001"',
        'DATABASE_URL="postgresql://postgres:postgres@localhost:5433/service_center_db?schema=public"',
        'JWT_SECRET=""',
        'JWT_EXPIRES_IN="12h"',
        'JWT_REFRESH_SECRET=""',
        'JWT_REFRESH_EXPIRES_IN="7d"',
        'ENCRYPTION_KEY=""',
        'WHATSAPP_API_VERSION="v21.0"',
        'WHATSAPP_PHONE_NUMBER_ID=""',
        'WHATSAPP_BUSINESS_ACCOUNT_ID=""',
        'WHATSAPP_ACCESS_TOKEN=""',
        'WHATSAPP_WEBHOOK_VERIFY_TOKEN="service-center-webhook-verify-token"',
        'MAX_FILE_SIZE_MB=10',
        'UPLOAD_DIR="./uploads"',
      ].join('\n');

  content = content
    .replace(
      /^JWT_SECRET=.*$/m,
      `JWT_SECRET="${randomHex64()}"`
    )
    .replace(
      /^JWT_REFRESH_SECRET=.*$/m,
      `JWT_REFRESH_SECRET="${randomHex64()}"`
    )
    .replace(
      /^ENCRYPTION_KEY=.*$/m,
      `ENCRYPTION_KEY="${randomHex64()}"`
    );

  return `${content.trimEnd()}\n`;
}

function ensureEnvironmentFiles(forceEnv = false) {
  const rootEnvPath = path.join(rootDir, '.env');
  const backendEnvPath = path.join(rootDir, 'backend', '.env');
  let created = false;

  if (forceEnv || !fs.existsSync(rootEnvPath)) {
    fs.writeFileSync(rootEnvPath, buildDefaultEnvContent(), { encoding: 'utf8', mode: 0o600 });
    created = true;
    logSetup('Created .env with secure random JWT and AES-256 encryption secrets.', COLORS.green);
  } else {
    logSetup('Existing .env preserved.', COLORS.green);
  }

  let hasBackendEnv = false;
  try {
    fs.lstatSync(backendEnvPath);
    hasBackendEnv = true;
  } catch {
    hasBackendEnv = false;
  }

  if (!hasBackendEnv || (forceEnv && !fs.lstatSync(backendEnvPath).isSymbolicLink())) {
    fs.copyFileSync(rootEnvPath, backendEnvPath);
    logSetup('Synced backend/.env for Prisma CLI.', COLORS.dim);
  }

  return created;
}

function ensureDirectories() {
  const uploadsDir = path.join(rootDir, 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
    logSetup('Created uploads/ directory.', COLORS.dim);
  }
}

async function hasExistingMigrationsTable(dbTarget) {
  const backendPkg = path.join(rootDir, 'backend', 'package.json');
  const backendRequire = createRequire(backendPkg);
  const { Client } = backendRequire('pg');
  const client = new Client({
    host: dbTarget.host,
    port: dbTarget.port,
    user: dbTarget.user,
    password: dbTarget.password,
    database: dbTarget.database,
    connectionTimeoutMillis: 4000,
  });

  try {
    await client.connect();
    const res = await client.query(
      `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = '_prisma_migrations') AS exists`
    );
    return Boolean(res.rows[0]?.exists);
  } catch {
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

function resolveBackendPrismaCli() {
  const backendPkg = path.join(rootDir, 'backend', 'package.json');
  const backendRequire = createRequire(backendPkg);
  return backendRequire.resolve('prisma/build/index.js');
}

function markUnixLaunchersExecutable() {
  if (isWindows) return;
  const launchers = [
    'setup-mac.command',
    'start-mac.command',
    'setup-linux.sh',
    'start-linux.sh',
  ];
  for (const file of launchers) {
    const target = path.join(rootDir, file);
    if (fs.existsSync(target)) {
      fs.chmodSync(target, 0o755);
    }
  }
}

function parseFlags(argv) {
  const flags = new Set(argv);
  return {
    skipInstall: flags.has('--skip-install'),
    skipBuild: flags.has('--skip-build'),
    externalDb: flags.has('--external-db'),
    autoMigrate: flags.has('--migrate'),
    forceEnv: flags.has('--force-env'),
  };
}

function getPlatformSummary() {
  if (isWindows) return { name: 'Windows', startCmd: 'start-windows.bat' };
  if (process.platform === 'darwin') return { name: 'macOS', startCmd: './start-mac.command (or double-click in Finder)' };
  return { name: 'Linux', startCmd: './start-linux.sh' };
}

async function main() {
  const opts = parseFlags(process.argv.slice(2));
  const platform = getPlatformSummary();
  const nodeMajor = Number(process.versions.node.split('.')[0]);

  console.log('');
  logSetup(`${COLORS.bold}Service Center Management System - Cross-Platform Setup (${platform.name}, ${process.arch})${COLORS.reset}`, COLORS.green);

  if (Number.isNaN(nodeMajor) || nodeMajor < 18) {
    logSetup(`Node.js v18+ is required (detected ${process.versions.node}). Install LTS from https://nodejs.org`, COLORS.red);
    process.exit(1);
  }
  logSetup(`Node.js v${process.versions.node} detected.`, COLORS.green);

  ensureEnvironmentFiles(opts.forceEnv);
  ensureDirectories();

  if (!opts.skipInstall) {
    logSetup('Installing root dependencies...');
    await runCommand(npmCmd, ['install']);

    logSetup('Installing backend dependencies...');
    await runCommand(npmCmd, ['--prefix', 'backend', 'install']);

    logSetup('Installing frontend dependencies...');
    await runCommand(npmCmd, ['--prefix', 'frontend', 'install']);
  } else {
    logSetup('Skipping dependency installation (--skip-install).', COLORS.yellow);
  }

  logSetup('Generating Prisma Client for current OS/architecture...');
  const prismaCliPath = resolveBackendPrismaCli();
  const backendSchemaPath = path.join(rootDir, 'backend', 'prisma', 'schema.prisma');
  await runCommand(process.execPath, [prismaCliPath, 'generate', `--schema=${backendSchemaPath}`]);

  const envMap = loadEnvFiles();
  const dbTarget = resolveDbTarget(envMap);

  if (!opts.externalDb && isLocalHost(dbTarget.host)) {
    let pgState = { dbChild: null, startedByUs: false };
    try {
      logSetup('Verifying built-in PostgreSQL database...');
      pgState = await ensurePostgresRunning(dbTarget, envMap, { tag: 'setup' });

      const alreadyInitialized = await hasExistingMigrationsTable(dbTarget);
      if (alreadyInitialized || opts.autoMigrate) {
        logSetup('Applying pending Prisma database migrations (non-destructive)...');
        await runCommand(
          process.execPath,
          [prismaCliPath, 'migrate', 'deploy', `--schema=${backendSchemaPath}`],
          {
            env: {
              ...envMap,
              DATABASE_URL:
                envMap.DATABASE_URL ||
                `postgresql://${encodeURIComponent(dbTarget.user)}:${encodeURIComponent(dbTarget.password)}@${dbTarget.host}:${dbTarget.port}/${dbTarget.database}?schema=public`,
            },
          }
        );
      } else {
        logSetup(
          'Built-in PostgreSQL database initialized. Schema & admin setup will run via the guided /setup Wizard on first launch.',
          COLORS.green
        );
      }
    } finally {
      if (pgState.startedByUs && pgState.dbChild) {
        await stopManagedPostgres(pgState.dbChild, { tag: 'setup' });
      }
    }
  } else {
    logSetup(
      `External PostgreSQL configured (${dbTarget.host}:${dbTarget.port}). Connection and migrations can be completed in the /setup Wizard.`,
      COLORS.yellow
    );
  }

  if (!opts.skipBuild) {
    logSetup('Building backend and frontend for production...');
    await runCommand(npmCmd, ['--prefix', 'backend', 'run', 'build']);
    await runCommand(npmCmd, ['--prefix', 'frontend', 'run', 'build']);
  } else {
    logSetup('Skipping production build (--skip-build).', COLORS.yellow);
  }

  markUnixLaunchersExecutable();

  console.log('');
  logSetup(`${COLORS.bold}Setup completed successfully on ${platform.name}!${COLORS.reset}`, COLORS.green);
  logSetup(`Start App (Production): ${platform.startCmd}`);
  logSetup(`Or via npm:             npm run start:prod`);
  logSetup(`Developer Watch Mode:   npm run dev`);
  console.log('');
}

main().catch((err) => {
  logTag('setup', err.message || String(err), COLORS.red);
  process.exit(1);
});
