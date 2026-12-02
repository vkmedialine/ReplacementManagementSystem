import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { COLORS, isWindows, logTag, rootDir } from './lib/runtime.mjs';

const logPkg = (msg, color = COLORS.cyan) => logTag('package', msg, color);

const ARCHIVE_ROOT_NAME = 'service-center-management-system';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.pgdata',
  '.wa_session',
  'dist',
  'release',
  'backups',
  '.vscode',
  '.idea',
]);

const IGNORED_FILES = new Set([
  '.env',
  '.env.local',
  '.DS_Store',
  'Thumbs.db',
  'tsconfig.tsbuildinfo',
  '.setup-wizard.lock',
]);

const IGNORED_EXTENSIONS = ['.log', '.zip', '.tar.gz', '.tgz'];

function parseOutArg(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) {
      return path.resolve(rootDir, argv[i + 1]);
    }
    if (argv[i].startsWith('--out=')) {
      return path.resolve(rootDir, argv[i].slice('--out='.length));
    }
  }
  return path.join(rootDir, 'release', `${ARCHIVE_ROOT_NAME}.zip`);
}

function shouldSkip(relPosix, entryName, isDir) {
  if (isDir) {
    return IGNORED_DIRS.has(entryName);
  }
  if (IGNORED_FILES.has(entryName)) return true;
  if (IGNORED_EXTENSIONS.some((ext) => entryName.endsWith(ext))) return true;
  if (relPosix.startsWith('uploads/') && relPosix !== 'uploads/.gitkeep') return true;
  return false;
}

function copyFilteredTree(srcDir, destDir, relPrefix = '') {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  let fileCount = 0;

  for (const entry of entries) {
    // Never follow symlinks (e.g. backend/.env -> ../.env) into public share bundles
    if (entry.isSymbolicLink()) continue;

    const relPosix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    const isDir = entry.isDirectory();
    if (shouldSkip(relPosix, entry.name, isDir)) continue;

    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (isDir) {
      fileCount += copyFilteredTree(srcPath, destPath, relPosix);
    } else {
      if (entry.name.endsWith('.bat')) {
        const raw = fs.readFileSync(srcPath, 'utf8').replace(/\r?\n/g, '\r\n');
        fs.writeFileSync(destPath, raw, 'utf8');
      } else {
        fs.copyFileSync(srcPath, destPath);
      }

      if (!isWindows) {
        if (entry.name.endsWith('.sh') || entry.name.endsWith('.command')) {
          fs.chmodSync(destPath, 0o755);
        } else {
          const stat = fs.statSync(srcPath);
          fs.chmodSync(destPath, stat.mode & 0o777);
        }
      }
      fileCount++;
    }
  }

  return fileCount;
}

function createZipArchive(stageBaseDir, folderName, outputZipPath) {
  fs.mkdirSync(path.dirname(outputZipPath), { recursive: true });
  if (fs.existsSync(outputZipPath)) {
    fs.unlinkSync(outputZipPath);
  }

  if (isWindows) {
    const escapedSrc = path.join(stageBaseDir, folderName).replace(/'/g, "''");
    const escapedDst = outputZipPath.replace(/'/g, "''");
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Compress-Archive -Path '${escapedSrc}' -DestinationPath '${escapedDst}' -Force`,
      ],
      { stdio: 'inherit' }
    );
  } else {
    execFileSync('zip', ['-r', '-q', outputZipPath, folderName], {
      cwd: stageBaseDir,
      stdio: 'inherit',
    });
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function main() {
  const outputZipPath = parseOutArg(process.argv.slice(2));
  const stageBaseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scms-zip-'));
  const stageAppDir = path.join(stageBaseDir, ARCHIVE_ROOT_NAME);

  try {
    logPkg('Staging clean cross-platform bundle (excluding secrets, .pgdata, node_modules, sessions)...');
    const fileCount = copyFilteredTree(rootDir, stageAppDir);
    createZipArchive(stageBaseDir, ARCHIVE_ROOT_NAME, outputZipPath);

    const zipSize = fs.statSync(outputZipPath).size;
    logPkg(
      `${COLORS.bold}Created shareable ZIP (${fileCount} files, ${formatBytes(zipSize)}):${COLORS.reset} ${outputZipPath}`,
      COLORS.green
    );
  } finally {
    fs.rmSync(stageBaseDir, { recursive: true, force: true });
  }
}

main();
