const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, execSync } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const SHARE_PORTABLE_DIR = path.join(PROJECT_ROOT, 'MediaDownloaderUltra-Portable');
const BIN_DIR = path.join(PROJECT_ROOT, 'bin');

function findMingwBinDir() {
  const wingetDir = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  if (!fs.existsSync(wingetDir)) return null;
  for (const entry of fs.readdirSync(wingetDir)) {
    if (entry.toLowerCase().includes('winlibs') || entry.toLowerCase().includes('mingw')) {
      const candidate = path.join(wingetDir, entry, 'mingw64', 'bin');
      if (fs.existsSync(path.join(candidate, 'dlltool.exe'))) return candidate;
    }
  }
  return null;
}

function findCargo() {
  const homeCargo = path.join(os.homedir(), '.cargo', 'bin', process.platform === 'win32' ? 'cargo.exe' : 'cargo');
  return fs.existsSync(homeCargo) ? homeCargo : 'cargo';
}

async function buildPortable() {
  console.log('=== [1/3] Compilando Frontend moderno (Vite + React 19 + TS + Tailwind v4) ===');
  const clientDir = path.join(PROJECT_ROOT, 'client');
  const tscBin = path.join(clientDir, 'node_modules', 'typescript', 'bin', 'tsc');
  const viteBin = path.join(clientDir, 'node_modules', 'vite', 'bin', 'vite.js');

  execFileSync(process.execPath, [tscBin, '--noEmit'], { cwd: clientDir, stdio: 'inherit' });
  execFileSync(process.execPath, [viteBin, 'build'], { cwd: clientDir, stdio: 'inherit' });

  console.log('\n=== [2/3] Compilando App Nativa Rust + Tauri v2 (MediaDownloaderUltra.exe) ===');
  const cargo = findCargo();
  const extraPaths = [path.join(os.homedir(), '.cargo', 'bin')];
  const mingwBin = findMingwBinDir();
  if (mingwBin) extraPaths.push(mingwBin);
  const cargoEnv = {
    ...process.env,
    PATH: `${extraPaths.join(path.delimiter)}${path.delimiter}${process.env.PATH || ''}`
  };

  // En Windows MinGW, windres falla si la ruta contiene espacios: usamos junction temporal en %TEMP%
  const useJunction = process.platform === 'win32' && PROJECT_ROOT.includes(' ');
  const juncPath = path.join(os.tmpdir(), 'ytdl_tauri_build_ws');
  let manifestPath = path.join(PROJECT_ROOT, 'src-tauri', 'Cargo.toml');

  try {
    if (useJunction) {
      if (fs.existsSync(juncPath)) execSync(`cmd /c rmdir "${juncPath}"`, { stdio: 'ignore' });
      execSync(`cmd /c mklink /J "${juncPath}" "${PROJECT_ROOT}"`, { stdio: 'ignore' });
      manifestPath = path.join(juncPath, 'src-tauri', 'Cargo.toml');
    }

    execFileSync(cargo, ['build', '--release', '--offline', '--manifest-path', manifestPath], {
      cwd: PROJECT_ROOT,
      env: cargoEnv,
      stdio: 'inherit'
    });
  } finally {
    if (useJunction && fs.existsSync(juncPath)) {
      try { execSync(`cmd /c rmdir "${juncPath}"`, { stdio: 'ignore' }); } catch {}
    }
  }

  const builtExe = path.join(PROJECT_ROOT, 'src-tauri', 'target', 'release', 'MediaDownloaderUltra.exe');
  if (!fs.existsSync(builtExe)) {
    throw new Error(`No se encontró el binario compilado en ${builtExe}`);
  }

  console.log('\n=== [3/3] Ensamblando paquete portable limpio en MediaDownloaderUltra-Portable/ ===');
  const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'));
  const appVer = String(pkg.version || '4.3.0').trim();
  const webviewDll = path.join(PROJECT_ROOT, 'src-tauri', 'target', 'release', 'WebView2Loader.dll');
  const termsFile = path.join(PROJECT_ROOT, 'installer', 'TERMINOS_Y_CONDICIONES.txt');

  try {
    fs.copyFileSync(builtExe, path.join(PROJECT_ROOT, 'MediaDownloaderUltra.exe'));
  } catch {
    console.warn('[BUILD] MediaDownloaderUltra.exe de la raíz en uso; versión actualizada en MediaDownloaderUltra-Portable/.');
  }
  if (fs.existsSync(webviewDll)) {
    try { fs.copyFileSync(webviewDll, path.join(PROJECT_ROOT, 'WebView2Loader.dll')); } catch {}
  }

  const readmeContent = [
    `MediaDownloader Ultra ${appVer} — Versión Portable Autocontenida (Rust + Tauri v2)`,
    '================================================================================',
    '',
    'NO REQUIERE INSTALACIÓN NI DEPENDENCIAS (NO NECESITA NODE.JS NI PYTHON).',
    'TODO SE GUARDA DENTRO DE ESTA CARPETA (100% PORTABLE).',
    '',
    'Cómo usar en cualquier equipo con Windows 10/11:',
    '  1. Copia toda la carpeta "MediaDownloaderUltra-Portable" (o envíala en ZIP).',
    '  2. Abre "MediaDownloaderUltra.exe" con doble clic.',
    '  3. Opcionalmente elige una carpeta de descarga independiente por cada menú',
    '     (YouTube, TikTok, Spotify, X, Facebook, Instagram, Web Universal, GIF).',
    '',
    'Incluye: MediaDownloaderUltra.exe, WebView2Loader.dll, bin/ (yt-dlp, ffmpeg,',
    'ffprobe), portable.flag y carpetas vacías downloads/ y data/ (sin datos privados).',
    ''
  ].join('\r\n');

  const targetDir = SHARE_PORTABLE_DIR;
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  fs.copyFileSync(builtExe, path.join(targetDir, 'MediaDownloaderUltra.exe'));
  if (fs.existsSync(webviewDll)) {
    fs.copyFileSync(webviewDll, path.join(targetDir, 'WebView2Loader.dll'));
  }
  if (fs.existsSync(termsFile)) {
    fs.copyFileSync(termsFile, path.join(targetDir, 'TERMINOS_Y_CONDICIONES.txt'));
  }

  const targetBinDir = path.join(targetDir, 'bin');
  fs.mkdirSync(targetBinDir, { recursive: true });
  for (const binName of ['yt-dlp.exe', 'ffmpeg.exe', 'ffprobe.exe', 'deno.exe']) {
    const srcBin = path.join(BIN_DIR, binName);
    if (fs.existsSync(srcBin)) fs.copyFileSync(srcBin, path.join(targetBinDir, binName));
  }

  fs.mkdirSync(path.join(targetDir, 'downloads', '.temp', 'uploads'), { recursive: true });
  fs.mkdirSync(path.join(targetDir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(targetDir, 'portable.flag'), 'portable=1\r\n', 'utf8');
  fs.writeFileSync(path.join(targetDir, 'LEEME_PORTABLE.txt'), readmeContent, 'utf8');

  const sizeMb = (fs.statSync(path.join(SHARE_PORTABLE_DIR, 'MediaDownloaderUltra.exe')).size / (1024 * 1024)).toFixed(2);
  console.log(`\n✅ ¡Paquete portable listo para compartir en: ${SHARE_PORTABLE_DIR}!`);
  console.log(`   MediaDownloaderUltra.exe (App nativa completa v${appVer}): ${sizeMb} MB`);
}

buildPortable().catch((err) => {
  console.error('❌ [BUILD PORTABLE ERROR]:', err);
  process.exit(1);
});
