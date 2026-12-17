<div align="center">

<img src="./client/public/favicon.svg" alt="MediaDownloader Ultra Logo" width="110" height="110" />

# MediaDownloader Ultra `v5.7.0`

### Lunysse Edition — Descargador Multimedia Nativo para Windows

Aplicación de escritorio **100 % nativa, ultrarrápida y autocontenida** construida en **Rust + Tauri v2** con una interfaz **Apple Liquid Glass WebGL2 + Bento Grid** en **React 19, TypeScript, Framer Motion y Tailwind CSS v4**.

[![Última Versión](https://img.shields.io/github/v/release/Lunysse/MediaDownloader-Ultra?style=for-the-badge&color=06B6D4&label=Versi%C3%B3n)](https://github.com/Lunysse/MediaDownloader-Ultra/releases/latest)
[![Plataforma](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0078D4?style=for-the-badge&logo=windows)](https://github.com/Lunysse/MediaDownloader-Ultra/releases/latest)
[![Rust + Tauri v2](https://img.shields.io/badge/Rust-Tauri%20v2-F97316?style=for-the-badge&logo=rust)](https://tauri.app/)
[![React 19](https://img.shields.io/badge/React-19%20%2B%20WebGL2-A855F7?style=for-the-badge&logo=react)](https://react.dev/)
[![Licencia MIT](https://img.shields.io/badge/Licencia-MIT-10B981?style=for-the-badge)](./LICENSE)

<br />

**[⬇️ Descargar Instalador Oficial para Windows (v5.7.0)](https://github.com/Lunysse/MediaDownloader-Ultra/releases/latest)** &nbsp;·&nbsp; **[📋 Notas de la Versión](https://github.com/Lunysse/MediaDownloader-Ultra/releases/tag/v5.7.0)** &nbsp;·&nbsp; **[🔐 Seguridad y Privacidad](./SECURITY.md)** &nbsp;·&nbsp; **[🐛 Reportar un Problema](https://github.com/Lunysse/MediaDownloader-Ultra/issues/new)**

</div>

---

## ¿Qué es MediaDownloader Ultra?

**MediaDownloader Ultra** reúne en una sola aplicación de escritorio ligera y elegante todo lo que necesitas para **descargar videos, audio de alta fidelidad, fotos, carruseles, historias y GIFs** desde las plataformas más usadas — **sin anuncios, sin páginas sospechosas, sin marcas de agua y sin perder calidad**.

> **Todo incluido de fábrica:** el instalador ya trae embebidos `yt-dlp`, `FFmpeg`, `FFprobe`, `Deno` y el instalador oficial de `WebView2`. **No necesitas instalar Node.js, Python ni ninguna herramienta externa.**

---

## Plataformas y Herramientas Integradas (11 Módulos)

| Módulo | ¿Qué puedes hacer? |
| :--- | :--- |
| **YouTube Ultra 4K / 8K** | Analiza enlaces en ~0.35 s (InnerTube nativo) y descarga videos hasta **8K Ultra HD (4320p) / 4K / 2K / 1080p** o resoluciones menores, Shorts, audio en **`MP3 320 kbps`, `M4A`, `FLAC` o `WAV`** con carátula/metadatos incrustados y descarga directa de miniatura HD. |
| **TikTok HD Sin Marca** | Descarga videos en resolución original **sin marca de agua** (`tiktok.com`, `vm.tiktok.com`, `vt.tiktok.com`) por streaming nativo en Rust o extrae el audio en `MP3 / M4A / FLAC / WAV`. |
| **Spotify Alta Fidelidad** | Descarga canciones individuales, álbumes completos y playlists seleccionando pista por pista, con **portada oficial y etiquetas ID3v2 incrustadas** en **`MP3 320 kbps`, `M4A`, `FLAC` o `WAV`** + vista previa de audio. |
| **X (Twitter) & GIFs Directos** | Descarga videos en máxima resolución (streaming MP4 nativo o HLS paralelo ×8), audio, **enlaces `.gif` directos** listos para animarse automáticamente en **Discord** sin pasar por X, respaldo doble (`fxtwitter` → `vxtwitter` → `yt-dlp`) y **sesión local opcional (`auth_token` + `ct0`)** con minitutorial integrado para contenido sensible (`+18`) y cuentas protegidas. |
| **Facebook** | Descarga videos, Watch, Reels públicos y **Historias (fotos y videos) o videos privados** mediante sesión local opcional (`c_user` y `xs`) con minitutorial paso a paso. |
| **Instagram Calidad Nativa** | Explora y descarga **Publicaciones (fotos y carruseles), Reels separados, Historias 24h, Historias Destacadas y Foto de Perfil Ultra HD** directamente desde el CDN oficial **sin recompresión** (individual o en paquete `.zip` con modo Anti-Ban), mediante sesión local opcional (`sessionid`) con minitutorial. |
| **Web Universal** | Escaneo nativo HTML5 en Rust + motor `yt-dlp` para extraer videos `.mp4` directos y streams HLS (`.m3u8`) de sitios públicos (Vimeo, Twitch, Reddit y más). |
| **Estudio Video a GIF** | Convierte videos locales o por enlace en **GIFs animados de alta nitidez** usando paleta adaptativa Lanczos en FFmpeg con control de inicio, duración y calidad. |
| **Editor Alune Studio (Multi-sesión)** | Timeline estilo Premiere Pro en Rust + FFmpeg para **cortar videos, quitar audio o separar pistas de audio/video** eligiendo formato (`MP4/MKV/MOV/WEBM`, audio `MP3/M4A/FLAC/WAV`), calidad y FPS; múltiples sesiones en pestañas, envío directo desde YouTube, TikTok, X, Facebook, Web Universal y GIFs. |
| **Biblioteca, Historial & Carpetas** | Cada red social guarda sus archivos en **su propia carpeta independiente** (configurable en 1 clic), con métricas reales locales (descargas, volumen en MB y gráfica por plataforma), reproducción directa en el reproductor predeterminado de Windows y botón para abrir la ubicación exacta del archivo. |
| **Próximas Actualizaciones** | Adelanto interactivo del roadmap y de la futura **extensión oficial de navegador** para Google Chrome, Microsoft Edge, Brave y Opera. |

---

## Experiencia Visual y Diseño (`Liquid Glass WebGL2`)

- **Interfaz Apple Liquid Glass real en WebGL2:** botones, pestañas, notificaciones y paneles ópticos que refractan dinámicamente el fondo, combinados con **Bento Grid** asimétrico y tipografía editorial.
- **Barra superior sin bordes + inicio maximizado:** ventana frameless fusionada al fondo de nieve y aurora (sin la franja gris clásica de Windows), con cápsula **Liquid Glass** de controles neón (**Minimizar, Maximizar/Restaurar y Cerrar**) y arrastre nativo.
- **Tema neón dinámico por plataforma + Edición Navidad:** cada menú adapta automáticamente su paleta (YouTube carmesí, TikTok magenta, Spotify esmeralda, X obsidiana + cromo/platino, Facebook azul, Instagram degradado), acompañado de un fondo reactivo al cursor 1:1 y nieve animada activable en 1 clic.
- **Animación de gota de agua hacia Actividad en Vivo:** al pulsar **Descargar**, una gota translúcida con estela viaja hasta **Actividad en Vivo**, desplegando el panel justo al impactar con ondas concéntricas luminosas (sin retrasar el inicio real de la descarga en Rust), y con botón **Limpiar** y cierre animado al vaciarse.
- **Detección inteligente de enlaces:** si pegas un enlace de TikTok estando en YouTube (o cualquier otra combinación), la app te sugiere saltar a la pestaña correcta en 1 clic conservando la URL.
- **Indicador de análisis unificado:** tarjeta completa Liquid Glass con anillo orbital neón, ícono oficial de la plataforma y estados en vivo mientras analiza cada enlace.

---

## Motor Nativo en Rust, Velocidad y Confiabilidad

- **Máxima calidad automática + selector de resoluciones:** siempre prioriza la mayor resolución real disponible en cada video (`8K / 4K / 2K / 1080p / 720p...`), permitiendo también elegir calidades inferiores más ligeras cuando lo prefieras.
- **Streaming directo nativo + HLS paralelo `×8`:** los videos progresivos MP4 (X, TikTok, Instagram, Facebook Historias y Web Universal) inician en **~0.2 segundos** con progreso en tiempo real (`%`, `MB/s` y `ETA`); los streams HLS usan `--concurrent-fragments 8` (`-N 8`) para multiplicar la velocidad.
- **Descargas atómicas sin archivos basura al cancelar:** todas las descargas se procesan primero en una carpeta temporal aislada (`TempStagingDir`) y solo se mueven a tu carpeta final cuando terminan al 100 %. Si cancelas una descarga, **jamás quedan archivos `.ytdl` ni `.part`** en tus carpetas.
- **Descargas simultáneas configurables (`1 / 2 / 3`)** desde el panel contextual.
- **Actualizador global automático + actualizador 1-clic de `yt-dlp`:** la app comprueba nuevas versiones oficiales en este repositorio y verifica el hash criptográfico **SHA-256** antes de instalar; además puedes actualizar `yt-dlp.exe` en 1 clic sin reinstalar el programa ni necesitar permisos de administrador.

---

## Privacidad y Seguridad

- **100 % local, sin cuentas obligatorias ni telemetría:** no envía analíticas ni sube información personal a ningún servidor.
- **Sesiones opcionales privadas y enmascaradas:** las cookies opcionales de Instagram (`sessionid`), Facebook (`c_user` / `xs`) y X (`auth_token` / `ct0`) se guardan únicamente en tu equipo (`%LOCALAPPDATA%\MediaDownloaderUltra\data\` o `data/` en modo portable), se muestran ocultas por defecto (`••••••••••`) con botón de ojo para revelar/ocultar, se pasan a `yt-dlp` en archivos temporales autodestruibles y **nunca se incluyen en el instalador ni en Git**.
- **Blindaje multicapa en Rust ([security.rs](./src-tauri/src/security.rs)):** validación anti-SSRF (bloqueo de IPs locales/privadas IPv4/IPv6), protección contra *Path Traversal*, validación de *magic bytes* anti-malware y lista blanca estricta HTTPS para actualizaciones.

---

## Descarga e Instalación (Windows 10 / 11 x64)

### 1. Instalador Oficial Todo-en-Uno (Recomendado)
1. Ve a la **[última versión en Releases](https://github.com/Lunysse/MediaDownloader-Ultra/releases/latest)** y descarga **`MediaDownloaderUltra_Setup_5.7.0.exe`**.
2. Ejecuta el asistente (puedes instalarlo **solo para tu usuario** sin permisos de administrador o para todo el equipo).
3. Si tu Windows 10 no cuenta con Microsoft Edge WebView2 Runtime, el instalador lo agrega automáticamente.
4. Al finalizar, abre **MediaDownloader Ultra** y recibirás automáticamente avisos de futuras actualizaciones desde este repositorio.

### 2. Aviso de Windows SmartScreen y Verificación SHA-256
Al ser un proyecto independiente sin certificado comercial EV de pago, Windows Defender SmartScreen puede mostrar *"Windows protegió su PC"* la primera vez. Haz clic en **Más información → Ejecutar de todas formas**.

Puedes comprobar que tu descarga es 100 % idéntica al archivo oficial comparando su huella **SHA-256** con `SHA256SUMS.txt` del Release:

```powershell
Get-FileHash .\MediaDownloaderUltra_Setup_5.7.0.exe -Algorithm SHA256
```

---

## Preguntas Frecuentes (FAQ)

<details>
<summary><strong>¿Necesito iniciar sesión para usar la aplicación?</strong></summary>

No. **YouTube, TikTok, Spotify, X público, Facebook público, Web Universal y Video a GIF** funcionan sin iniciar sesión. Las cookies locales son **100 % opcionales** y solo se usan si deseas descargar contenido restringido (perfiles/historias de Instagram, historias/videos privados de Facebook o tweets `+18` / protegidos de X). Cada pestaña incluye un **minitutorial paso a paso**.
</details>

<details>
<summary><strong>¿Dónde se guardan mis descargas?</strong></summary>

Por defecto cada plataforma tiene su propia subcarpeta dentro de tu carpeta `Descargas\MediaDownloaderUltra\` (por ejemplo `YouTube`, `TikTok`, `Spotify`, `X`, `Facebook`, `Instagram`, `Web`, `GIF`) para que nunca se mezclen. Puedes cambiar la carpeta de cada pestaña de forma independiente con el botón **Elegir carpeta**.
</details>

<details>
<summary><strong>¿Qué hago si YouTube o alguna red social cambia y falla una descarga?</strong></summary>

En el panel derecho haz clic en **Actualizar motor yt-dlp**. La aplicación descarga automáticamente la última versión oficial de `yt-dlp.exe`, verifica su firma `SHA2-256SUMS` y la aplica al instante sin reiniciar ni pedir permisos de administrador.
</details>

---

## Desarrollo y Compilación desde Código Fuente

Requisitos para desarrolladores: **Node.js 20+**, **Rust (stable)** y **Inno Setup 6** (solo para generar el instalador `.exe`).

```bash
# 1. Instalar dependencias del frontend
npm --prefix client ci

# 2. Descargar motores multimedia locales en bin/ (yt-dlp, ffmpeg, ffprobe, deno)
npm run setup

# 3. Compilar frontend (React 19 + Vite -> public/)
npm run build:client

# 4. Compilar binario nativo Rust + Tauri v2 y paquete portable
npm run build:portable

# 5. Generar instalador Windows + SHA256SUMS.txt + latest.json
npm run build:installer

# 6. Ejecutar pruebas unitarias y linter estricto de Rust
npm run test:rust
cargo clippy --release --offline --lib --manifest-path src-tauri/Cargo.toml -- -D warnings

# 7. Publicar nuevo Release global en GitHub (requiere gh CLI autenticado)
npm run release:github
```

---

## Arquitectura del Proyecto

```text
MediaDownloader-Ultra/
├── client/                    # Frontend React 19 + TypeScript + Framer Motion + Tailwind v4
│   ├── public/favicon.svg     # Ícono vectorial oficial Liquid Glass + Neón Obsidiana
│   └── src/
│       ├── components/
│       │   ├── liquid-glass/  # Componentes oficiales Apple Liquid Glass WebGL2
│       │   ├── icons/         # Vectores SVG oficiales de plataformas y navegadores
│       │   ├── motion/        # CinematicSplash, AnalyzingLoader, DownloadDropletOverlay, Charts
│       │   ├── seasonal/      # Módulo estacional (Nieve navideña / futuro Año Nuevo)
│       │   ├── tabs/          # 10 pestañas modulares (YouTube..Próximas Actualizaciones)
│       │   ├── WindowTitlebar.tsx / FloatingSidebar.tsx / ContextualPanel.tsx / ActiveJobsBar.tsx
│       ├── design/            # Motion tokens y paletas neón dinámicas por plataforma
│       ├── hooks/             # Eventos nativos Tauri v2 en tiempo real
│       ├── services/          # IPC tipado contra Rust
│       └── utils/             # Detección inteligente de plataforma por URL
├── src-tauri/                 # Backend nativo en Rust + Tauri v2
│   └── src/
│       ├── services/          # ytdlp, tiktok, spotify, twitter, facebook, instagram, generic, gif, updater
│       ├── commands.rs        # Comandos IPC #[tauri::command]
│       ├── download_manager.rs# Cola Tokio async, concurrencia (1-3) y cancelación
│       ├── security.rs        # Anti-SSRF IPv4/IPv6, Path Traversal y anti-malware magic bytes
│       └── config.rs / models.rs / utils.rs / lib.rs
├── installer/                 # Script Inno Setup 6, Términos de Uso y Changelog
├── scripts/                   # Automatización: setup, build_portable, build_installer, publish_release
├── LICENSE                    # Licencia MIT
└── SECURITY.md                # Política de seguridad y verificación SHA-256
```

---

## Licencia

Distribuido bajo licencia **MIT**. Consulta [LICENSE](./LICENSE) para más detalles.
