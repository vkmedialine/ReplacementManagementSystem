import http from 'http';
import os from 'os';
import app from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { initSocketServer } from './services/socket.service';
import { WhatsAppWebSessionService } from './services/whatsapp-web-session.service';
import { detectInstallationStatus } from './services/setup/installation-status.service';

function getNetworkUrls(port: number): string[] {
  const urls: string[] = [];
  const nets = os.networkInterfaces();
  for (const ifaces of Object.values(nets)) {
    for (const net of ifaces || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

async function start() {
  try {
    const server = http.createServer(app);
    initSocketServer(server);

    server.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`[Server] Port ${env.PORT} is already in use.`);
        process.exit(1);
      }
      console.error('[Server] HTTP server error:', err);
    });

    server.listen(env.PORT, () => {
      console.log(`[Server] Replacement Management System API listening on http://localhost:${env.PORT}`);
      for (const netUrl of getNetworkUrls(env.PORT)) {
        console.log(`[Server] Network API: ${netUrl}`);
      }
    });

    // Guard broken stdio pipes on parent detach and non-fatal background socket errors
    process.stdout?.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EPIPE') return;
    });
    process.stderr?.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EPIPE') return;
    });

    process.on('unhandledRejection', (reason) => {
      if ((reason as NodeJS.ErrnoException)?.code === 'EPIPE') return;
      console.error('[Server] Unhandled promise rejection:', reason);
    });
    process.on('uncaughtException', (err: NodeJS.ErrnoException) => {
      if (err?.code === 'EPIPE') return;
      console.error('[Server] Uncaught exception:', err);
      if (err?.code === 'EADDRINUSE') {
        process.exit(1);
      }
    });

    // Startup installation check: keep HTTP server running even if DB is unavailable or uninitialized
    try {
      const installStatus = await detectInstallationStatus();
      if (installStatus.isCompleted) {
        await prisma.$connect();
        console.log('[Database] Connected to PostgreSQL via Prisma');

        // Automatically initialize and connect WhatsApp Multi-Device on configured startup
        WhatsAppWebSessionService.initialize().catch((err) => {
          console.error('[WhatsAppWeb] Auto-connect on startup failed:', err);
        });
      } else {
        console.warn(
          `[Setup] Installation status is ${installStatus.status}. First-time setup wizard active at /setup.`
        );
      }
    } catch (err) {
      console.warn('[Setup] Deferred database startup check:', err);
    }
  } catch (err) {
    console.error('[Server] Startup failed:', err);
    process.exit(1);
  }
}

start();
