# MediaDownloader Ultra `v5.5.3`

Aplicación de escritorio nativa, moderna y 100% autocontenida para Windows, construida en **Rust + Tauri v2** (WebView2 nativo, System Tray integrado, IPC directo sin puertos abiertos) con interfaz **Dark Liquid Glass + Bento Grid** en **React 19 + TypeScript + Framer Motion + Tailwind CSS v4**.

> **Sin dependencias externas:** el instalador todo-en-uno y la versión portable incluyen todos los motores necesarios (`yt-dlp`, `FFmpeg`, `FFprobe`, `Deno` y `WebView2`). **No necesitas instalar Node.js ni Python.**

---

## Plataformas y Herramientas Integradas

| Módulo | Capacidades principales |
| :--- | :--- |
| **YouTube 4K** | Video hasta 4K Ultra HD / Shorts, audio 320 kbps (`MP3`, `M4A`, `FLAC`, `WAV`) con carátula incrustada y descarga de miniatura HD. |
| **TikTok HD** | Videos en resolución nativa **sin marca de agua** (`tiktok.com`, `vm.tiktok.com`, `vt.tiktok.com`) o extracción directa de audio. |
| **Spotify Hi-Fi** | Canciones, álbumes y playlists con portadas oficiales y etiquetas ID3v2 incrustadas + vista previa de audio. |
| **X (Twitter) & GIFs** | Videos HD, audio y **enlaces `.gif` directos** listos para animarse automáticamente en Discord sin pasar por X. |
| **Facebook** | Videos, Watch, Reels públicos y **soporte para Historias (fotos/videos) y videos privados** con cookies locales opcionales (`c_user` y `xs`). |
| **Instagram Nativo** | Publicaciones (fotos/carruseles), Reels separados, Historias 24h, Destacadas y foto de perfil HD sin compresión vía Polaris GraphQL. |
| **Web Universal** | Escaneo nativo HTML5 + respaldo `yt-dlp` para videos MP4 y streams HLS públicos. |
| **Estudio Video a GIF** | Conversión local o por URL con paleta adaptativa Lanczos en FFmpeg. |
| **Historial & Analítica** | Carpetas independientes por plataforma, reproducción directa en el reproductor predeterminado de Windows y métricas reales locales. |
| **Próximas Actualizaciones** | Adelanto interactivo de la futura extensión oficial para Google Chrome, Microsoft Edge, Brave y Opera. |

---

## Características Destacadas de `v5.5.3`

- **Interfaz Dark Liquid Glass & Edición Navidad:** fondo reactivo al cursor con orbe neón `1:1` sin retraso, nieve orgánica con banco inferior ondulado (activable en 1 clic), iconos vectoriales SVG oficiales por plataforma y Splash Screen cinematográfico.
- **Auto-detección inteligente de plataforma:** al pegar un enlace de otra red social, la app ofrece cambiar automáticamente a la pestaña correcta conservando el enlace.
- **Actualizador 1-clic de `yt-dlp`:** actualiza el motor `yt-dlp.exe` desde GitHub Releases oficial con verificación **SHA-256** sin necesidad de reinstalar la app ni pedir permisos de administrador.
- **Control de descargas simultáneas (`1 / 2 / 3`)** directo desde el panel lateral.
- **Privacidad de sesiones:** las etiquetas de cuenta conectada en Instagram y Facebook aparecen ocultas por defecto (`••••••••••`) con botón de ojo para revelar/ocultar; las cookies jamás salen de tu PC.
- **Actualizador global integrado:** verifica nuevas versiones desde GitHub Releases con comprobación criptográfica SHA-256.

---

## Descarga e Instalación (Windows 10 / 11 x64)

### Opción 1 — Instalador Completo (Recomendado)
1. Descarga **`MediaDownloaderUltra_Setup_5.5.3.exe`** desde la sección **Releases** de este repositorio.
2. Ejecuta el asistente (permite instalar **solo para tu usuario** sin administrador o para todos los usuarios).
3. Si Windows 10 no tiene WebView2 Runtime, el instalador lo instala automáticamente de forma oficial.

### Opción 2 — Versión Portable (Sin instalar)
1. Descarga y descomprime **`MediaDownloaderUltra-Portable`** (contiene `portable.flag`).
2. Abre **`MediaDownloaderUltra.exe`** directamente. Todas las descargas y ajustes se guardan dentro de esa carpeta.

### Nota sobre Windows SmartScreen e Integridad
Al ser una aplicación independiente sin certificado comercial EV de pago, Windows Defender SmartScreen puede mostrar la advertencia *"Windows protegió su PC"* la primera vez. Haz clic en **Más información → Ejecutar de todas formas**.

Puedes verificar la integridad exacta del instalador comparando su hash SHA-256 con el archivo **`SHA256SUMS.txt`** del Release:
```powershell
Get-FileHash .\MediaDownloaderUltra_Setup_5.5.3.exe -Algorithm SHA256
```

---

## Desarrollo y Compilación Local

Requisitos: **Node.js 20+**, **Rust (stable)** y **Inno Setup 6** (solo para generar el instalador).

```bash
# 1. Instalar dependencias del frontend
npm --prefix client ci

# 2. Descargar sidecars locales en bin/ (yt-dlp, ffmpeg, ffprobe, deno)
npm run setup

# 3. Compilar frontend moderno (client/ -> public/)
npm run build:client

# 4. Compilar app nativa Rust + Tauri v2 y ensamblar MediaDownloaderUltra-Portable/
npm run build:portable

# 5. Generar instalador Windows + SHA256SUMS.txt + latest.json en dist-installer/
npm run build:installer

# 6. Ejecutar pruebas unitarias y linter de Rust
npm run test:rust
cargo clippy --release --offline --lib --manifest-path src-tauri/Cargo.toml -- -D warnings
```

---

## Estructura del Proyecto

```text
YTDownloader/
├── .github/workflows/ci.yml   # CI automático (TypeScript, Vite, cargo test y clippy)
├── client/                    # Frontend React 19 + TS + Framer Motion + Tailwind v4
│   └── src/
│       ├── components/        # FloatingSidebar, ContextualPanel, UrlInputBar, Modals
│       │   ├── icons/         # Vectores SVG oficiales de plataformas y navegadores
│       │   ├── motion/        # CinematicSplash, InteractiveAuroraBg, BentoCard, Charts
│       │   ├── seasonal/      # Módulo estacional (Nieve navideña / futuro Año Nuevo)
│       │   └── tabs/          # 10 pestañas modulares (YouTube..Roadmap)
│       ├── design/            # Motion tokens y temas neón por plataforma
│       ├── hooks/             # Eventos nativos Tauri v2
│       ├── services/          # IPC invoke Tipado
│       └── utils/             # Auto-detección de plataforma por URL
├── src-tauri/                 # Backend nativo en Rust + Tauri v2
│   └── src/
│       ├── services/          # ytdlp, tiktok, spotify, twitter, facebook, instagram, generic, gif, updater
│       ├── commands.rs        # Comandos IPC #[tauri::command]
│       ├── download_manager.rs# Cola Tokio async, concurrencia y cancelación
│       ├── security.rs        # SSRF IPv4/IPv6, Path Traversal y anti-malware magic bytes
│       └── config.rs / models.rs / utils.rs / lib.rs
├── installer/                 # Script Inno Setup 6, Términos y Changelog
├── scripts/                   # Automatización: setup.js, build_portable.js, build_installer.js
├── LICENSE                    # Licencia MIT
└── SECURITY.md                # Política de seguridad y verificación SHA-256
```

---

## Licencia

Distribuido bajo licencia **MIT**. Consulta [LICENSE](./LICENSE) para más detalles.
