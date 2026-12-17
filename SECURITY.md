# Política de Seguridad — MediaDownloader Ultra

MediaDownloader Ultra está diseñado con un enfoque **100% local, sin servidores intermedios y con defensa en profundidad** en su núcleo nativo en Rust.

## Protecciones Integradas

- **Sin puertos HTTP abiertos:** Toda la comunicación entre la interfaz React y el backend en Rust ocurre mediante IPC nativo de Tauri v2 y el protocolo interno `media://`.
- **Escudo SSRF (IPv4 / IPv6):** Bloquea peticiones hacia `localhost`, redes privadas RFC1918, direcciones link-local (`169.254.x.x`) y esquemas no HTTPS/HTTP.
- **Protección Path Traversal:** Todas las carpetas de destino y rutas de archivos son canonizadas y validadas antes de leer, escribir o abrir en el Explorador.
- **Verificación anti-malware por Magic Bytes:** Cada archivo descargado se inspecciona en disco para bloquear ejecutables disfrazados (PE/MZ, ELF, Mach-O, scripts maliciosos) antes de registrarlo en el historial.
- **Actualizaciones verificadas con SHA-256:** Tanto el actualizador global de la aplicación como el actualizador de `yt-dlp.exe` validan el hash criptográfico SHA-256 oficial en tiempo constante antes de instalar o reemplazar cualquier binario.
- **Privacidad total de cookies:** Las cookies opcionales de Instagram (`sessionid`), Facebook (`c_user` / `xs`) y X/Twitter (`auth_token` / `ct0`) se guardan exclusivamente en la carpeta local del usuario (`%LOCALAPPDATA%\MediaDownloaderUltra\data\` o `data/` en modo portable), están excluidas del instalador y de Git, y jamás se envían a terceros.

## Verificación de Integridad de Releases

Cada lanzamiento oficial incluye un archivo `SHA256SUMS.txt`. Puedes comprobar tu instalador en Windows PowerShell:

```powershell
Get-FileHash .\MediaDownloaderUltra_Setup_5.7.0.exe -Algorithm SHA256
```

Compara el hash resultante con el publicado en `SHA256SUMS.txt` dentro del mismo Release.

## Reporte de Vulnerabilidades

Si detectas una vulnerabilidad de seguridad, por favor abre un reporte responsable a través de la pestaña **Security → Advisories** del repositorio o mediante un Issue marcado como confidencial sin publicar exploits públicos hasta que exista corrección.
