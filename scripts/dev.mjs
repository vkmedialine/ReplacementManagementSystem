import {
  COLORS,
  ensurePostgresRunning,
  getNetworkIPs,
  isPortOpen,
  killProcessTree,
  loadEnvFiles,
  logTag,
  npmCmd,
  resolveDbTarget,
  spawnService,
  stopManagedPostgres,
  waitForExit,
} from './lib/runtime.mjs';

const logDev = (msg, color = COLORS.cyan) => logTag('dev', msg, color);

/**
 * Parse CLI flags forwarded via `npm run dev -- ...` or `npm run dev --host`
 * and build clean, deduplicated Vite arguments.
 */
function parseFrontendArgs(argv) {
  const viteArgs = ['--clearScreen', 'false'];
  let hostExplicitlyDisabled = false;
  let explicitHostValue = null;
  let requestedPort = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--no-host' || arg === '--local') {
      hostExplicitlyDisabled = true;
      continue;
    }
    if (arg === '--host') {
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        explicitHostValue = next;
        i++;
      } else {
        explicitHostValue = true;
      }
      continue;
    }
    if (arg.startsWith('--host=')) {
      const val = arg.slice('--host='.length);
      explicitHostValue = val || true;
      continue;
    }
    if (arg === '--port' && argv[i + 1] && !argv[i + 1].startsWith('-')) {
      requestedPort = Number(argv[i + 1]);
    } else if (arg.startsWith('--port=')) {
      requestedPort = Number(arg.slice('--port='.length));
    }
    viteArgs.push(arg);
  }

  // Handle `npm run dev --host` (where npm strips --host from argv and sets npm_config_host)
  const npmConfigHost = process.env.npm_config_host;
  if (!explicitHostValue && !hostExplicitlyDisabled && npmConfigHost) {
    if (npmConfigHost === 'false') {
      hostExplicitlyDisabled = true;
    } else if (npmConfigHost !== 'true') {
      explicitHostValue = npmConfigHost;
    } else {
      explicitHostValue = true;
    }
  }

  if (hostExplicitlyDisabled) {
    viteArgs.push('--host', '127.0.0.1');
  } else if (typeof explicitHostValue === 'string') {
    viteArgs.push('--host', explicitHostValue);
  } else {
    // Expose network --host by default so localhost + LAN IPs both work out-of-the-box
    viteArgs.push('--host');
  }

  return {
    viteArgs,
    exposeHost: !hostExplicitlyDisabled,
    frontendPort: requestedPort || 5173,
  };
}

async function main() {
  const envMap = loadEnvFiles();
  const dbTarget = resolveDbTarget(envMap);
  const backendPort = Number(envMap.PORT || 5001);
  const { viteArgs, exposeHost, frontendPort } = parseFrontendArgs(process.argv.slice(2));

  let dbChild = null;
  let backendChild = null;
  let frontendChild = null;
  let shuttingDown = false;

  const shutdown = async (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logDev('Shutting down development servers...', COLORS.yellow);

    killProcessTree(frontendChild, 'SIGTERM', true);
    killProcessTree(backendChild, 'SIGTERM', true);
    await Promise.all([waitForExit(frontendChild, 3000), waitForExit(backendChild, 3000)]);
    killProcessTree(frontendChild, 'SIGKILL', true);
    killProcessTree(backendChild, 'SIGKILL', true);

    await stopManagedPostgres(dbChild, { tag: 'dev' });
    process.exit(exitCode);
  };

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));
  process.on('SIGHUP', () => shutdown(0));

  try {
    const pgState = await ensurePostgresRunning(dbTarget, envMap, { tag: 'dev' });
    dbChild = pgState.dbChild;
  } catch (err) {
    logDev(err.message, COLORS.red);
    await shutdown(1);
    return;
  }

  if (await isPortOpen('127.0.0.1', backendPort)) {
    logDev(
      `Port ${backendPort} is already in use by another process. Please stop it before running npm start/dev.`,
      COLORS.red
    );
    await shutdown(1);
    return;
  }

  const lanIPs = exposeHost ? getNetworkIPs() : [];
  console.log('');
  logDev(`${COLORS.bold}Starting Backend + Frontend${exposeHost ? ' (--host enabled)' : ''}...${COLORS.reset}`, COLORS.green);
  logDev(`Frontend Local:   http://localhost:${frontendPort}`);
  for (const ip of lanIPs) {
    logDev(`Frontend Network: http://${ip}:${frontendPort}`);
  }
  logDev(`Backend API:      http://localhost:${backendPort}/api`);
  console.log('');

  backendChild = spawnService(npmCmd, ['--prefix', 'backend', 'run', 'dev'], {
    prefix: '[backend] ',
    color: COLORS.blue,
  });

  const handleUnexpectedExit = (name) => (code) => {
    if (shuttingDown) return;
    if (code && code !== 0) {
      logDev(`${name} exited with code ${code}. Stopping all services...`, COLORS.red);
      shutdown(code);
    } else {
      logDev(`${name} exited.`, COLORS.yellow);
      shutdown(0);
    }
  };

  backendChild.once('exit', handleUnexpectedExit('Backend'));

  // Wait briefly until Backend API port is listening before starting Vite so
  // open browser tabs don't hit ECONNREFUSED on /api proxy requests at startup.
  const waitDeadline = Date.now() + 15000;
  while (!shuttingDown && Date.now() < waitDeadline) {
    if (await isPortOpen('127.0.0.1', backendPort)) {
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  if (shuttingDown) return;

  frontendChild = spawnService(npmCmd, ['--prefix', 'frontend', 'run', 'dev', '--', ...viteArgs], {
    prefix: '[frontend]',
    color: COLORS.green,
  });

  frontendChild.once('exit', handleUnexpectedExit('Frontend'));
}

main().catch((err) => {
  console.error('[dev] Fatal error:', err);
  process.exit(1);
});
