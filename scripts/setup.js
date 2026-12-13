const fs = require('fs');
const path = require('path');
const https = require('https');
const { execSync, spawn } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const BIN_DIR = path.join(PROJECT_ROOT, 'bin');
const DOWNLOADS_DIR = path.join(PROJECT_ROOT, 'downloads');

if (!fs.existsSync(BIN_DIR)) {
  fs.mkdirSync(BIN_DIR, { recursive: true });
}
if (!fs.existsSync(DOWNLOADS_DIR)) {
  fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
}

function downloadFile(url, destPath) {
  return new Promise((resolve, reject) => {
    console.log(`[SETUP] Descargando desde: ${url}`);
    const file = fs.createWriteStream(destPath);
    
    function requestWithRedirect(currentUrl) {
      https.get(currentUrl, (response) => {
        if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
          requestWithRedirect(response.headers.location);
          return;
        }
        if (response.statusCode !== 200) {
          file.close();
          fs.unlinkSync(destPath);
          return reject(new Error(`Fallo en la descarga. Código HTTP: ${response.statusCode}`));
        }
        
        const totalBytes = parseInt(response.headers['content-length'], 10) || 0;
        let downloadedBytes = 0;
        let lastLogged = 0;

        response.on('data', (chunk) => {
          downloadedBytes += chunk.length;
          const now = Date.now();
          if (now - lastLogged > 1000 && totalBytes > 0) {
            const percent = ((downloadedBytes / totalBytes) * 100).toFixed(1);
            const mb = (downloadedBytes / (1024 * 1024)).toFixed(1);
            const totalMb = (totalBytes / (1024 * 1024)).toFixed(1);
            process.stdout.write(`\r[SETUP] Progreso: ${percent}% (${mb}/${totalMb} MB)`);
            lastLogged = now;
          }
        });

        response.pipe(file);

        file.on('finish', () => {
          file.close(() => {
            console.log(`\n[SETUP] Descarga completada: ${path.basename(destPath)}`);
            resolve();
          });
        });
      }).on('error', (err) => {
        file.close();
        if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
        reject(err);
      });
    }

    requestWithRedirect(url);
  });
}

function checkCommand(cmd) {
  try {
    execSync(`${cmd} -version`, { stdio: 'ignore' });
    return true;
  } catch (e) {
    return false;
  }
}

async function setupYtDlp() {
  const ytDlpPath = path.join(BIN_DIR, 'yt-dlp.exe');
  if (fs.existsSync(ytDlpPath)) {
    console.log('[SETUP] yt-dlp.exe ya está presente en bin/');
    return;
  }

  console.log('[SETUP] yt-dlp.exe no encontrado en bin/. Descargando versión más reciente...');
  const ytDlpUrl = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';
  await downloadFile(ytDlpUrl, ytDlpPath);
}

async function setupFFmpeg() {
  const ffmpegLocal = path.join(BIN_DIR, 'ffmpeg.exe');
  if (fs.existsSync(ffmpegLocal)) {
    console.log('[SETUP] FFmpeg ya se encuentra disponible en bin/.');
    return;
  }

  // Comprobar si winget ya lo instaló en AppData
  const localAppData = process.env.LOCALAPPDATA || '';
  const wingetPackages = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
  if (fs.existsSync(wingetPackages)) {
    function findFfmpeg(dir) {
      try {
        const items = fs.readdirSync(dir);
        for (const item of items) {
          const full = path.join(dir, item);
          const stat = fs.statSync(full);
          if (stat.isDirectory()) {
            const found = findFfmpeg(full);
            if (found) return found;
          } else if (item.toLowerCase() === 'ffmpeg.exe') {
            return path.dirname(full);
          }
        }
      } catch (e) {}
      return null;
    }

    const foundBinDir = findFfmpeg(wingetPackages);
    if (foundBinDir) {
      console.log(`[SETUP] Localizado FFmpeg en: ${foundBinDir}. Copiando a bin/...`);
      ['ffmpeg.exe', 'ffprobe.exe'].forEach(bin => {
        const src = path.join(foundBinDir, bin);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(BIN_DIR, bin));
        }
      });
      console.log('[SETUP] FFmpeg copiado a bin/ con éxito.');
      return;
    }
  }

  console.log('[SETUP] FFmpeg no encontrado en PATH ni en bin/.');
  console.log('[SETUP] Intentando instalar FFmpeg mediante winget...');
  try {
    execSync('winget install Gyan.FFmpeg --silent --accept-source-agreements --accept-package-agreements', { stdio: 'inherit' });
    console.log('[SETUP] FFmpeg instalado exitosamente mediante winget.');
    return;
  } catch (err) {
    console.log('[SETUP] winget no pudo completar la instalación. Descargando paquete portátil de FFmpeg...');
  }

  // Descarga alternativa de binario portable
  const zipUrl = 'https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip';
  const zipPath = path.join(BIN_DIR, 'ffmpeg.zip');
  await downloadFile(zipUrl, zipPath);

  console.log('[SETUP] Extrayendo ffmpeg.exe y ffprobe.exe...');
  try {
    // Usar PowerShell Expand-Archive
    execSync(`powershell -NoProfile -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${BIN_DIR}\\temp_ffmpeg' -Force"`, { stdio: 'inherit' });
    
    // Mover ffmpeg.exe y ffprobe.exe a bin/
    const tempDir = path.join(BIN_DIR, 'temp_ffmpeg');
    function findAndMove(dir) {
      const items = fs.readdirSync(dir);
      for (const item of items) {
        const full = path.join(dir, item);
        const stat = fs.statSync(full);
        if (stat.isDirectory()) {
          findAndMove(full);
        } else if (item.toLowerCase() === 'ffmpeg.exe' || item.toLowerCase() === 'ffprobe.exe') {
          fs.copyFileSync(full, path.join(BIN_DIR, item));
          console.log(`[SETUP] Extraído: ${item}`);
        }
      }
    }
    findAndMove(tempDir);

    // Limpieza
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
    console.log('[SETUP] FFmpeg configurado correctamente en bin/.');
  } catch (extractErr) {
    console.error('[SETUP] Error extrayendo FFmpeg:', extractErr.message);
  }
}

async function setupDeno() {
  const denoPath = path.join(BIN_DIR, 'deno.exe');
  if (fs.existsSync(denoPath)) {
    console.log('[SETUP] deno.exe ya está presente en bin/');
    return;
  }

  console.log('[SETUP] deno.exe no encontrado en bin/. Descargando runtime JS oficial para yt-dlp...');
  const denoZipUrl = 'https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip';
  const zipPath = path.join(BIN_DIR, 'deno.zip');
  await downloadFile(denoZipUrl, zipPath);

  try {
    const tempDir = path.join(BIN_DIR, 'temp_deno');
    execSync(`powershell -NoProfile -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${tempDir}' -Force"`, { stdio: 'inherit' });
    const extracted = path.join(tempDir, 'deno.exe');
    if (fs.existsSync(extracted)) {
      fs.copyFileSync(extracted, denoPath);
      console.log('[SETUP] deno.exe configurado correctamente en bin/.');
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  } catch (err) {
    console.error('[SETUP] Error extrayendo deno.exe:', err.message);
  }
}

async function main() {
  console.log('=== CONFIGURACIÓN DE DEPENDENCIAS (YT-DLP, FFMPEG & DENO) ===');
  try {
    await setupYtDlp();
    await setupFFmpeg();
    await setupDeno();
    console.log('\n[SETUP] ¡Todo listo! Las dependencias esenciales están configuradas.');
  } catch (error) {
    console.error('\n[SETUP ERROR]:', error);
    process.exit(1);
  }
}

main();
