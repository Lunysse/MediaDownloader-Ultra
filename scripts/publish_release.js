const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const INSTALLER_DIR = path.join(PROJECT_ROOT, 'dist-installer');
const CHANGELOG_FILE = path.join(PROJECT_ROOT, 'installer', 'CHANGELOG_LATEST.txt');
const UPDATER_RS = path.join(PROJECT_ROOT, 'src-tauri', 'src', 'services', 'updater.rs');

function findGh() {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'gh', 'bin', 'gh.exe'),
    'C:\\Program Files\\GitHub CLI\\gh.exe',
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return 'gh';
}

function readAppVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'));
  return String(pkg.version || '').trim();
}

function readGitHubRepoFromRust() {
  const src = fs.readFileSync(UPDATER_RS, 'utf8');
  const m = src.match(/pub const GITHUB_REPO:\s*&str\s*=\s*"([^"]+)"/);
  if (!m || !m[1]) {
    throw new Error('No se encontró GITHUB_REPO en src-tauri/src/services/updater.rs');
  }
  return m[1].trim();
}

function buildReleaseNotes(version, sha256) {
  let bullets = ['Mejoras generales de estabilidad, rendimiento y seguridad.'];
  if (fs.existsSync(CHANGELOG_FILE)) {
    const lines = fs
      .readFileSync(CHANGELOG_FILE, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean);
    if (lines.length > 0) bullets = lines;
  }

  return [
    `## Novedades en MediaDownloader Ultra v${version}`,
    '',
    ...bullets.map((b) => `- ${b}`),
    '',
    '### Descarga e integridad',
    `- Instalador todo-en-uno para Windows 10/11 (x64): \`MediaDownloaderUltra_Setup_${version}.exe\``,
    `- SHA-256 del instalador: \`${sha256}\``,
    '- Verificación automática habilitada para todas las instalaciones existentes mediante `latest.json`.',
  ].join('\n');
}

function main() {
  const skipBuild = process.argv.includes('--skip-build');
  const gh = findGh();
  const version = readAppVersion();
  const repo = readGitHubRepoFromRust();

  if (!repo || repo.startsWith('PENDIENTE/')) {
    throw new Error(
      `GITHUB_REPO sigue sin configurar ("${repo}"). Configura usuario/repositorio en updater.rs antes de publicar.`
    );
  }

  // Verificar sesión activa de GitHub CLI
  execFileSync(gh, ['auth', 'status'], { cwd: PROJECT_ROOT, stdio: 'inherit' });

  if (!skipBuild) {
    console.log(`\n=== [1/3] Compilando instalador y manifiestos para v${version} (${repo}) ===`);
    execFileSync(process.execPath, [path.join(__dirname, 'build_installer.js')], {
      cwd: PROJECT_ROOT,
      stdio: 'inherit',
    });
  } else {
    console.log(`\n=== [1/3] Usando instalador ya compilado en dist-installer/ (--skip-build) ===`);
  }

  const setupName = `MediaDownloaderUltra_Setup_${version}.exe`;
  const setupPath = path.join(INSTALLER_DIR, setupName);
  const latestPath = path.join(INSTALLER_DIR, 'latest.json');
  const sumsPath = path.join(INSTALLER_DIR, 'SHA256SUMS.txt');

  for (const reqFile of [setupPath, latestPath, sumsPath]) {
    if (!fs.existsSync(reqFile)) {
      throw new Error(`Falta artefacto de release requerido: ${reqFile}`);
    }
  }

  const manifest = JSON.parse(fs.readFileSync(latestPath, 'utf8'));
  if (manifest.version !== version) {
    throw new Error(`Versión inconsistente: latest.json tiene ${manifest.version} y package.json tiene ${version}`);
  }
  if (!String(manifest.downloadUrl || '').includes(`/${repo}/`)) {
    throw new Error(`latest.json no apunta al repositorio ${repo}: ${manifest.downloadUrl}`);
  }

  const tag = `v${version}`;
  const notes = buildReleaseNotes(version, manifest.sha256 || '');
  let exists = false;
  try {
    execFileSync(gh, ['release', 'view', tag, '--repo', repo], {
      cwd: PROJECT_ROOT,
      stdio: 'ignore',
    });
    exists = true;
  } catch {
    exists = false;
  }

  console.log(`\n=== [2/3] Publicando GitHub Release ${tag} en ${repo} ===`);
  if (exists) {
    execFileSync(
      gh,
      ['release', 'upload', tag, setupPath, latestPath, sumsPath, '--repo', repo, '--clobber'],
      { cwd: PROJECT_ROOT, stdio: 'inherit' }
    );
    execFileSync(
      gh,
      ['release', 'edit', tag, '--repo', repo, '--title', `MediaDownloader Ultra ${tag}`, '--notes', notes, '--latest'],
      { cwd: PROJECT_ROOT, stdio: 'inherit' }
    );
  } else {
    execFileSync(
      gh,
      [
        'release',
        'create',
        tag,
        setupPath,
        latestPath,
        sumsPath,
        '--repo',
        repo,
        '--title',
        `MediaDownloader Ultra ${tag}`,
        '--notes',
        notes,
        '--latest',
      ],
      { cwd: PROJECT_ROOT, stdio: 'inherit' }
    );
  }

  console.log('\n=== [3/3] ¡Actualización global publicada! ===');
  console.log(`   Release: https://github.com/${repo}/releases/tag/${tag}`);
  console.log(`   Manifiesto global: https://github.com/${repo}/releases/latest/download/latest.json`);
}

try {
  main();
} catch (err) {
  console.error('❌ [PUBLISH RELEASE ERROR]:', err.message || err);
  process.exit(1);
}
