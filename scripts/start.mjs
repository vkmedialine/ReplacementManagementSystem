import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  COLORS,
  ensurePostgresRunning,
  getNetworkIPs,
  httpGetJson,
  isPortOpen,
  killProcessTree,
  loadEnvFiles,
  logTag,
  npmCmd,
  openBrowserUrl,
  resolveDbTarget,
  rootDir,
  runCommand,
  spawnService,
  stopManagedPostgres,
  waitForExit,
} from './lib/runtime.mjs';

const logStart = (msg, color = COLORS.cyan) => logTag('start', msg, color);

function parseStartArgs(argv) {
  let devMode = false;
  let noOpen = false;
  let overridePort = null;
  const passthroughArgs = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dev') {
      devMode = true;
      continue;
    }
    if (arg === '--no-open') {
      noOpen = true;
      continue;
    }
    if (arg === '--port' && argv[i + 1]) {
      overridePort = Number(argv[i + 1]);
      i++;
      continue;
    }
    if (arg.startsWith('--port=')) {
      overridePort = Number(arg.slice('--port='.length));
      continue;
    }
    passthroughArgs.push(arg);
  }

  return { devMode, noOpen, overridePort, passthroughArgs };
}

async function runDevDelegate(args) {
  const devScript = path.join(rootDir, 'scripts', 'dev.mjs');
  const child = spawn(process.execPath, [devScript, ...args], {
    cwd: rootDir,
    stdio: 'inherit',
  });
  child.once('exit', (code) => process.exit(code ?? 0));
}

async function waitForBackendReady(port, childRef) {
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (childRef.exitCode !== null) {
      return { ready: false, requiresSetup: false };
    }
    try {
      const res = await httpGetJson(`http://127.0.0.1:${port}/api/setup/status`, 1200);
      if (res.status >= 200 && res.status < 500) {
        return {
          ready: true,
          requiresSetup: Boolean(res.data?.data?.requiresSetup),
        };
      }
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  return { ready: await isPortOpen('127.0.0.1', port), requiresSetup: false };
}

async function main() {
  const { devMode, noOpen, overridePort, passthroughArgs } = parseStartArgs(process.argv.slice(2));
  if (devMode) {
    await runDevDelegate(passthroughArgs);
    return;
  }

  const backendEntry = path.join(rootDir, 'backend', 'dist', 'server.js');
  const frontendIndex = path.join(rootDir, 'frontend', 'dist', 'index.html');

  if (!fs.existsSync(backendEntry) || !fs.existsSync(frontendIndex)) {
    logStart('Production build not found. Building backend and frontend first...', COLORS.yellow);
    await runCommand(npmCmd, ['--prefix', 'backend', 'run', 'build']);
    await runCommand(npmCmd, ['--prefix', 'frontend', 'run', 'build']);
  }

  const envMap = loadEnvFiles();
  const dbTarget = resolveDbTarget(envMap);
  const port = Number(overridePort || envMap.PORT || 5001);

  let dbChild = null;
  let serverChild = null;
  let shuttingDown = false;

  const shutdown = async (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logStart('Shutting down Service Center Management System...', COLORS.yellow);

    killProcessTree(serverChild, 'SIGTERM', true);
    await waitForExit(serverChild, 4000);
    killProcessTree(serverChild, 'SIGKILL', true);

    await stopManagedPostgres(dbChild, { tag: 'start' });
    process.exit(exitCode);
  };

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));
  process.on('SIGHUP', () => shutdown(0));

  try {
    const pgState = await ensurePostgresRunning(dbTarget, envMap, { tag: 'start' });
    dbChild = pgState.dbChild;
  } catch (err) {
    logStart(err.message, COLORS.red);
    await shutdown(1);
    return;
  }

  if (await isPortOpen('127.0.0.1', port)) {
    logStart(`Port ${port} is already in use. Stop the existing server or use --port <number>.`, COLORS.red);
    await shutdown(1);
    return;
  }

  logStart(`Starting production server on port ${port}...`, COLORS.blue);
  serverChild = spawnService(process.execPath, [backendEntry], {
    prefix: '[app]     ',
    color: COLORS.blue,
    cwd: rootDir,
    env: {
      ...envMap,
      NODE_ENV: 'production',
      PORT: String(port),
      SERVE_FRONTEND: 'true',
    },
  });

  serverChild.once('exit', (code) => {
    if (shuttingDown) return;
    if (code && code !== 0) {
      logStart(`Server exited unexpectedly with code ${code}.`, COLORS.red);
      shutdown(code);
    } else {
      shutdown(0);
    }
  });

  const boot = await waitForBackendReady(port, serverChild);
  if (shuttingDown || !boot.ready) {
    if (!shuttingDown) {
      logStart('Server failed to respond before timeout.', COLORS.red);
      await shutdown(1);
    }
    return;
  }

  const targetPath = boot.requiresSetup ? '/setup' : '';
  const localUrl = `http://localhost:${port}${targetPath}`;
  const lanIPs = getNetworkIPs();

  console.log('');
  logStart(`${COLORS.bold}Service Center Management System is running!${COLORS.reset}`, COLORS.green);
  logStart(`Local URL:        ${localUrl}`);
  for (const ip of lanIPs) {
    logStart(`Network LAN URL:  http://${ip}:${port}${targetPath}`);
  }
  logStart(`Mode:             ${boot.requiresSetup ? 'First-Time Setup Wizard (/setup)' : 'Ready'}`);
  logStart(`Press Ctrl+C to stop cleanly.`);
  console.log('');

  if (!noOpen) {
    openBrowserUrl(localUrl);
  }
}

main().catch((err) => {
  logTag('start', err.message || String(err), COLORS.red);
  process.exit(1);
});
