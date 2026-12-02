import { spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import https from 'https';
import net from 'net';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const rootDir = path.resolve(__dirname, '..', '..');
export const isWindows = process.platform === 'win32';
export const isMac = process.platform === 'darwin';
export const isLinux = process.platform === 'linux';
export const npmCmd = isWindows ? 'npm.cmd' : 'npm';
export const npxCmd = isWindows ? 'npx.cmd' : 'npx';
export const useColor = Boolean(process.stdout.isTTY);

export const COLORS = {
  reset: useColor ? '\x1b[0m' : '',
  bold: useColor ? '\x1b[1m' : '',
  dim: useColor ? '\x1b[2m' : '',
  cyan: useColor ? '\x1b[36m' : '',
  blue: useColor ? '\x1b[34m' : '',
  green: useColor ? '\x1b[32m' : '',
  yellow: useColor ? '\x1b[33m' : '',
  red: useColor ? '\x1b[31m' : '',
};

export function logTag(tag, msg, color = COLORS.cyan) {
  console.log(`${color}[${tag}]${COLORS.reset} ${msg}`);
}

export function loadEnvFiles() {
  const merged = { ...process.env };
  const candidates = [path.join(rootDir, '.env'), path.join(rootDir, 'backend', '.env')];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      merged[key] = val;
    }
  }
  return merged;
}

export function resolveDbTarget(envMap) {
  const fallbackPort = Number(envMap.POSTGRES_PORT || 5433);
  const urlStr = (envMap.DATABASE_URL || '').trim();
  if (urlStr) {
    try {
      const parsed = new URL(urlStr);
      return {
        host: parsed.hostname || '127.0.0.1',
        port: Number(parsed.port || fallbackPort),
        user: decodeURIComponent(parsed.username || envMap.POSTGRES_USER || 'postgres'),
        password: decodeURIComponent(parsed.password || envMap.POSTGRES_PASSWORD || 'postgres'),
        database: parsed.pathname.replace(/^\/+/, '').trim() || envMap.POSTGRES_DB || 'service_center_db',
      };
    } catch {
      // Fallback regex if URL characters need tolerance
      const match = urlStr.match(/^postgres(?:ql)?:\/\/[^@]+@([^:/?]+):(\d+)/i);
      if (match) {
        return {
          host: match[1],
          port: Number(match[2]),
          user: envMap.POSTGRES_USER || 'postgres',
          password: envMap.POSTGRES_PASSWORD || 'postgres',
          database: envMap.POSTGRES_DB || 'service_center_db',
        };
      }
    }
  }
  return {
    host: '127.0.0.1',
    port: fallbackPort,
    user: envMap.POSTGRES_USER || 'postgres',
    password: envMap.POSTGRES_PASSWORD || 'postgres',
    database: envMap.POSTGRES_DB || 'service_center_db',
  };
}

export function isLocalHost(host) {
  return ['localhost', '127.0.0.1', '::1'].includes(String(host || '').toLowerCase());
}

export function checkTcpPort(host, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

export async function isPortOpen(host, port) {
  if (await checkTcpPort(host, port)) return true;
  if (String(host || '').toLowerCase() === 'localhost') {
    if (await checkTcpPort('127.0.0.1', port)) return true;
    if (await checkTcpPort('::1', port)) return true;
  }
  return false;
}

export function getNetworkIPs() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const ifaces of Object.values(nets)) {
    for (const netInfo of ifaces || []) {
      if (netInfo.family === 'IPv4' && !netInfo.internal) {
        ips.push(netInfo.address);
      }
    }
  }
  return ips;
}

export function pipePrefixed(stream, prefix, color) {
  if (!stream) return;
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.length === 0) {
        process.stdout.write('\n');
      } else {
        process.stdout.write(`${color}${prefix}${COLORS.reset} ${line}\n`);
      }
    }
  });
  stream.on('end', () => {
    if (buffer.length > 0) {
      process.stdout.write(`${color}${prefix}${COLORS.reset} ${buffer}\n`);
      buffer = '';
    }
  });
}

export function spawnService(command, args, { prefix, color, cwd = rootDir, env = process.env, detached }) {
  const child = spawn(command, args, {
    cwd,
    env: {
      ...env,
      ...(useColor ? { FORCE_COLOR: '1' } : {}),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: detached ?? !isWindows,
    shell: isWindows && /\.(cmd|bat)$/i.test(command),
  });

  pipePrefixed(child.stdout, prefix, color);
  pipePrefixed(child.stderr, prefix, COLORS.red);
  return child;
}

export function runCommand(command, args, { cwd = rootDir, env = process.env, quiet = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: quiet ? 'pipe' : 'inherit',
      shell: isWindows && /\.(cmd|bat)$/i.test(command),
    });

    let stderrText = '';
    if (quiet && child.stderr) {
      child.stderr.on('data', (chunk) => {
        stderrText += chunk.toString();
      });
    }

    child.once('error', (err) => reject(err));
    child.once('exit', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Command "${command} ${args.join(' ')}" exited with code ${code}${stderrText ? `: ${stderrText.trim()}` : ''}`));
      }
    });
  });
}

export function killProcessTree(child, signal = 'SIGTERM', killGroup = true) {
  if (!child || child.exitCode !== null || child.killed) return;
  if (isWindows) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    if (killGroup) {
      process.kill(-child.pid, signal);
    } else {
      child.kill(signal);
    }
  } catch {
    try {
      child.kill(signal);
    } catch {
      // ignore
    }
  }
}

export function waitForExit(child, timeoutMs = 4000) {
  if (!child || child.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export async function ensurePostgresRunning(dbTarget, envMap = process.env, { tag = 'dev' } = {}) {
  const { host: dbHost, port: dbPort, user, password, database } = dbTarget;
  if (await isPortOpen(dbHost, dbPort)) {
    logTag(tag, `PostgreSQL already running on ${dbHost}:${dbPort}`, COLORS.green);
    return { dbChild: null, startedByUs: false };
  }

  const pgScript = path.join(rootDir, 'scripts', 'start-local-postgres.mjs');
  if (!isLocalHost(dbHost) || !fs.existsSync(pgScript)) {
    logTag(
      tag,
      `PostgreSQL is not reachable on ${dbHost}:${dbPort}. Start PostgreSQL or configure DATABASE_URL in Setup Wizard.`,
      COLORS.yellow
    );
    return { dbChild: null, startedByUs: false };
  }

  logTag(tag, `Starting built-in PostgreSQL on port ${dbPort}...`);
  const dbChild = spawnService(process.execPath, [pgScript], {
    prefix: '[db]      ',
    color: COLORS.cyan,
    detached: !isWindows,
    env: {
      ...envMap,
      POSTGRES_USER: user || 'postgres',
      POSTGRES_PASSWORD: password || 'postgres',
      POSTGRES_PORT: String(dbPort),
      POSTGRES_DB: database || 'service_center_db',
    },
  });

  await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      clearInterval(poll);
      if (err) reject(err);
      else resolve();
    };

    dbChild.stdout?.on('data', (chunk) => {
      if (chunk.toString().includes('Ready!')) {
        finish();
      }
    });

    dbChild.once('exit', (code) => {
      finish(new Error(`Local PostgreSQL exited unexpectedly with code ${code}`));
    });

    const poll = setInterval(async () => {
      if (await isPortOpen('127.0.0.1', dbPort)) {
        setTimeout(() => finish(), 400);
      }
    }, 500);

    const timeout = setTimeout(() => {
      finish(new Error(`Timed out waiting for PostgreSQL on port ${dbPort}`));
    }, 45000);
  });

  return { dbChild, startedByUs: true };
}

export async function stopManagedPostgres(dbChild, { tag = 'dev' } = {}) {
  if (!dbChild || dbChild.exitCode !== null) return;
  logTag(tag, 'Stopping built-in PostgreSQL cleanly...', COLORS.cyan);
  // Signal only the node runner so embedded-postgres runs pg.stop() cleanly.
  killProcessTree(dbChild, 'SIGTERM', false);
  await waitForExit(dbChild, 6000);
}

export function httpGetJson(urlStr, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const client = urlStr.startsWith('https://') ? https : http;
    const req = client.get(urlStr, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk.toString();
      });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode || 0, data: JSON.parse(body) });
        } catch {
          resolve({ status: res.statusCode || 0, data: null });
        }
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error('HTTP timeout'));
    });
    req.on('error', reject);
  });
}

export function openBrowserUrl(url) {
  try {
    let child;
    if (isMac) {
      child = spawn('open', [url], { stdio: 'ignore', detached: true });
    } else if (isWindows) {
      child = spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true });
    } else {
      child = spawn('xdg-open', [url], { stdio: 'ignore', detached: true });
    }
    child.unref();
  } catch {
    // Non-fatal on headless/restricted environments
  }
}
