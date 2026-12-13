const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const INSTALLER_DIR = path.join(PROJECT_ROOT, 'dist-installer');
const PORTABLE_DIR = path.join(PROJECT_ROOT, 'MediaDownloaderUltra-Portable');
const ISS_SCRIPT = path.join(PROJECT_ROOT, 'installer', 'MediaDownloaderUltra.iss');
const CHANGELOG_FILE = path.join(PROJECT_ROOT, 'installer', 'CHANGELOG_LATEST.txt');
const UPDATER_RS = path.join(PROJECT_ROOT, 'src-tauri', 'src', 'services', 'updater.rs');

function readAppVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'));
  return String(pkg.version || '4.0.0').trim();
}

function readGitHubRepoFromRust() {
  try {
    const src = fs.readFileSync(UPDATER_RS, 'utf8');
    const m = src.match(/pub const GITHUB_REPO:\s*&str\s*=\s*"([^"]+)"/);
    if (m && m[1]) return m[1].trim();
  } catch {}
  return 'Lunysse/MediaDownloader-Ultra';
}

function readChangelogNotes() {
  if (!fs.existsSync(CHANGELOG_FILE)) {
    return ['Mejoras generales de estabilidad, rendimiento y seguridad.'];
  }
  const lines = fs
    .readFileSync(CHANGELOG_FILE, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);
  return lines.length > 0 ? lines : ['Mejoras generales de estabilidad, rendimiento y seguridad.'];
}

function findIscc() {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Inno Setup 6', 'ISCC.exe'),
    'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',
    'C:\\Program Files\\Inno Setup 6\\ISCC.exe',
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return 'ISCC.exe';
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

async function buildInstaller() {
  const skipBuild = process.argv.includes('--skip-build');
  const appVersion = readAppVersion();
  const setupName = `MediaDownloaderUltra_Setup_${appVersion}.exe`;

  if (!skipBuild) {
    console.log('=== [1/4] Reconstruyendo app nativa endurecida y MediaDownloaderUltra-Portable/ ===');
    execFileSync(process.execPath, [path.join(__dirname, 'build_portable.js')], {
      cwd: PROJECT_ROOT,
      stdio: 'inherit',
    });
  } else {
    console.log('=== [1/4] Usando compilación existente en MediaDownloaderUltra-Portable/ (--skip-build) ===');
  }

  for (const reqFile of [
    path.join(PORTABLE_DIR, 'MediaDownloaderUltra.exe'),
    path.join(PORTABLE_DIR, 'WebView2Loader.dll'),
    path.join(PORTABLE_DIR, 'bin', 'yt-dlp.exe'),
    path.join(PORTABLE_DIR, 'bin', 'ffmpeg.exe'),
    path.join(PORTABLE_DIR, 'bin', 'ffprobe.exe'),
    path.join(PORTABLE_DIR, 'bin', 'deno.exe'),
    path.join(PROJECT_ROOT, 'installer', 'deps', 'MicrosoftEdgeWebview2Setup.exe'),
  ]) {
    if (!fs.existsSync(reqFile)) {
      throw new Error(`Falta archivo requerido para el instalador: ${reqFile}`);
    }
  }

  console.log(`\n=== [2/4] Compilando instalador Windows v${appVersion} con Inno Setup 6 (LZMA2 Solid) ===`);
  fs.mkdirSync(INSTALLER_DIR, { recursive: true });
  const iscc = findIscc();
  execFileSync(iscc, [`/DMyAppVersion=${appVersion}`, ISS_SCRIPT], {
    cwd: PROJECT_ROOT,
    stdio: 'inherit',
  });

  const setupPath = path.join(INSTALLER_DIR, setupName);
  if (!fs.existsSync(setupPath)) {
    throw new Error(`No se encontró el instalador generado en ${setupPath}`);
  }

  console.log('\n=== [3/4] Generando archivo de integridad SHA256SUMS.txt ===');
  const setupSha256 = sha256File(setupPath);
  const filesToHash = [
    { label: setupName, hash: setupSha256 },
    { label: 'MediaDownloaderUltra.exe', hash: sha256File(path.join(PORTABLE_DIR, 'MediaDownloaderUltra.exe')) },
    { label: 'WebView2Loader.dll', hash: sha256File(path.join(PORTABLE_DIR, 'WebView2Loader.dll')) },
    { label: 'bin/yt-dlp.exe', hash: sha256File(path.join(PORTABLE_DIR, 'bin', 'yt-dlp.exe')) },
    { label: 'bin/ffmpeg.exe', hash: sha256File(path.join(PORTABLE_DIR, 'bin', 'ffmpeg.exe')) },
    { label: 'bin/ffprobe.exe', hash: sha256File(path.join(PORTABLE_DIR, 'bin', 'ffprobe.exe')) },
    { label: 'bin/deno.exe', hash: sha256File(path.join(PORTABLE_DIR, 'bin', 'deno.exe')) },
    { label: 'deps/MicrosoftEdgeWebview2Setup.exe', hash: sha256File(path.join(PROJECT_ROOT, 'installer', 'deps', 'MicrosoftEdgeWebview2Setup.exe')) },
  ];

  const lines = [
    `# MediaDownloader Ultra ${appVersion} — Verificación de Integridad SHA-256`,
    `# Generado: ${new Date().toISOString()}`,
    '',
    ...filesToHash.map((f) => `${f.hash}  ${f.label}`),
    '',
  ];
  const sumsPath = path.join(INSTALLER_DIR, 'SHA256SUMS.txt');
  fs.writeFileSync(sumsPath, lines.join('\r\n'), 'utf8');

  console.log('\n=== [4/4] Generando manifiesto global de actualizaciones latest.json ===');
  const repo = readGitHubRepoFromRust();
  const sizeMbNum = Number((fs.statSync(setupPath).size / (1024 * 1024)).toFixed(2));
  const manifest = {
    version: appVersion,
    releasedAt: new Date().toISOString().slice(0, 10),
    mandatory: false,
    notes: readChangelogNotes(),
    downloadUrl: `https://github.com/${repo}/releases/download/v${appVersion}/${setupName}`,
    sha256: setupSha256,
    sizeMb: sizeMbNum,
    releasePageUrl: `https://github.com/${repo}/releases/tag/v${appVersion}`,
  };
  const latestJsonPath = path.join(INSTALLER_DIR, 'latest.json');
  fs.writeFileSync(latestJsonPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log(`\n✅ ¡Instalador Windows listo en: ${setupPath}!`);
  console.log(`   Tamaño comprimido (LZMA2 Solid): ${sizeMbNum.toFixed(2)} MB`);
  console.log(`   Checksums SHA-256: ${sumsPath}`);
  console.log(`   Manifiesto GitHub Releases: ${latestJsonPath}`);
}

buildInstaller().catch((err) => {
  console.error('❌ [BUILD INSTALLER ERROR]:', err);
  process.exit(1);
});
