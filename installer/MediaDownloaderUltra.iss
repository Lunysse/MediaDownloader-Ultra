; Script de instalador oficial todo-en-uno para MediaDownloader Ultra (Rust + Tauri v2 + React 19)
; Compilador: Inno Setup 6 (ISCC.exe)

#define MyAppName "MediaDownloader Ultra"
#ifndef MyAppVersion
  #define MyAppVersion "5.8.2"
#endif
#define MyAppPublisher "Lunysse"
#define MyAppExeName "MediaDownloaderUltra.exe"

[Setup]
AppId={{7D5B94E2-8C43-4F5A-9C3E-2A74D91E4001}}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
VersionInfoVersion={#MyAppVersion}.0
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription=Instalador completo de {#MyAppName} (todas las dependencias incluidas)
VersionInfoProductName={#MyAppName}
VersionInfoProductVersion={#MyAppVersion}.0
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
DisableWelcomePage=no
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=..\dist-installer
OutputBaseFilename=MediaDownloaderUltra_Setup_{#MyAppVersion}
LicenseFile=TERMINOS_Y_CONDICIONES.txt
SetupIconFile=..\app.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}
Compression=lzma2/max
SolidCompression=yes
LZMADictionarySize=32768
LZMANumBlockThreads=1
WizardStyle=modern
CloseApplications=yes
CloseApplicationsFilter=*.exe,*.dll
RestartApplications=yes
ChangesAssociations=no
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
; Binario nativo Rust + Tauri v2 (frontend React 19 embebido) y cargador WebView2
; Nota: NO se incluye portable.flag para que use %LOCALAPPDATA% y la carpeta Descargas nativa del usuario
Source: "..\MediaDownloaderUltra-Portable\MediaDownloaderUltra.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\MediaDownloaderUltra-Portable\WebView2Loader.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "TERMINOS_Y_CONDICIONES.txt"; DestDir: "{app}"; Flags: ignoreversion
; Sidecars multimedia oficiales + motor JS Deno (solo lectura dentro del directorio de instalación)
Source: "..\MediaDownloaderUltra-Portable\bin\yt-dlp.exe"; DestDir: "{app}\bin"; Flags: ignoreversion
Source: "..\MediaDownloaderUltra-Portable\bin\ffmpeg.exe"; DestDir: "{app}\bin"; Flags: ignoreversion
Source: "..\MediaDownloaderUltra-Portable\bin\ffprobe.exe"; DestDir: "{app}\bin"; Flags: ignoreversion
Source: "..\MediaDownloaderUltra-Portable\bin\deno.exe"; DestDir: "{app}\bin"; Flags: ignoreversion
; Instalador oficial firmado por Microsoft para WebView2 Runtime (solo se extrae y ejecuta si falta en Windows 10)
Source: "deps\MicrosoftEdgeWebview2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: not IsWebView2Installed

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\Desinstalar {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[UninstallDelete]
; Limpiar temporales locales al desinstalar (jamás toca las descargas del usuario en Descargas)
Type: filesandordirs; Name: "{localappdata}\MediaDownloaderUltra\temp"

[Run]
; Instalar Microsoft Edge WebView2 Runtime silenciosamente si no estaba presente en el sistema
Filename: "{tmp}\MicrosoftEdgeWebview2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "Instalando Microsoft Edge WebView2 Runtime (requerido para la interfaz)..."; Flags: waituntilterminated runhidden; Check: not IsWebView2Installed
; Lanzar la aplicación al terminar el asistente
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[Code]
function IsWebView2Installed: Boolean;
var
  Version: String;
begin
  Result :=
    (RegQueryStringValue(HKEY_LOCAL_MACHINE, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0')) or
    (RegQueryStringValue(HKEY_LOCAL_MACHINE, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0')) or
    (RegQueryStringValue(HKEY_CURRENT_USER, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0'));
end;

procedure CloseRunningApp;
var
  ResultCode: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM MediaDownloaderUltra.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Sleep(250);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  CloseRunningApp;
  Result := '';
end;

function InitializeUninstall: Boolean;
begin
  CloseRunningApp;
  Result := True;
end;
