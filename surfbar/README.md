# SurfBar

Una barra de tareas nueva para Windows 10/11: búsqueda que entiende lo que le dices («ponlo rosa», «volumen 30», «hora en tokio»), apps con magnificación estilo Mac, interruptores rápidos reales, calendario, notas, temporizador, su propio Inicio (tecla Windows) 60 widgets que eliges y ordenas, 25 gadgets para el escritorio (uno es un visualizador de audio), colores tomados de tu fondo y Liquid como reproductor de música, con tu cuenta de Liquid sincronizada. Cambios por versión en `CHANGELOG.md`; los 10 pilares en `PILARES.md`; el plan de 365 ideas en 12 ramas en `IDEAS.md`.

- `app/` — la aplicación de escritorio (Electron).
  - `src/main.js` — ventana del dock, bandeja, atajo global (Alt+Espacio), tiempo en pantalla, índice de archivos, autoprueba `--self-test=<archivo.json>`.
  - `src/platform/helper.ps1` — puente nativo de Windows (C# vía PowerShell): volumen y micrófono (Core Audio), Wi-Fi/Bluetooth (radios de WinRT), ventanas abiertas y cambio de ventana, iconos y miniaturas de alta resolución, multimedia (GSMTC), ocultar/restaurar la barra de Windows, iconos del escritorio, modo oscuro.
  - `src/gadgets.js` + `src/renderer/gadget.*` — gadgets de escritorio: una ventana pequeña por gadget, posición y contenido guardados en `data.json`.
  - `src/renderer/` — la interfaz (sin dependencias). `core.js` es el intérprete de lenguaje natural, cuentas, conversiones y zonas horarias; `mock.js` da datos de ejemplo cuando se abre en un navegador (es la demo del sitio).
  - `--restore-taskbar` — devuelve la barra de Windows (lo usa el desinstalador).
- `index.html` — sitio de descarga con demo en vivo (carga la interfaz real desde `app/src/renderer/`).

## Desarrollo

```bash
cd surfbar/app
npm install
npm test                       # intérprete, cuentas, conversiones, fechas, gadgets
npm run test:ui                # recorre la interfaz en un navegador y guarda capturas
npm start                      # abre SurfBar
npm run dist:win               # instalador + portable (en Windows)
```

## Publicación

- **Instalador**: `.github/workflows/surfbar.yml` compila en Windows real, ejecuta la autoprueba nativa y sube `SurfBar-Setup-<versión>.exe` y `SurfBar-Portable-<versión>.exe` a la Release `surfbar-v<versión>`. Para sacar una versión nueva, sube `version` en `app/package.json`.
- **Sitio**: `pages.yml` lo publica en https://lukoffmon.github.io/LKMLPR/surfbar/ con cada push a `main`.

## Firefox y Marea

- `app/src/firefox/marea/` — la extensión (Manifest V2, sin dependencias). `lib.js` es la lógica pura que comparten sus páginas y las pruebas.
- `app/src/firefox/index.js` — abre enlaces en Firefox y atiende el puente. `host.js` es el programa que Firefox arranca (mensajería nativa); solo pasa mensajes a SurfBar por una tubería local con nombre y clave nuevos en cada inicio.
- «Preparar la conexión» escribe `%APPDATA%\SurfBar\marea\` y la clave `HKCU\Software\Mozilla\NativeMessagingHosts\com.lkmr.surfbar`. El desinstalador quita la clave.

**Firmar Marea.** Firefox solo instala para siempre extensiones firmadas por Mozilla. Hace falta una cuenta en [addons.mozilla.org](https://addons.mozilla.org/developers/) y sus claves en `WEB_EXT_API_KEY` y `WEB_EXT_API_SECRET` (nunca en el repositorio). Luego:

```bash
npm run marea:sign             # deja el .xpi firmado en dist/
```

Copia ese archivo a `app/src/firefox/marea-firmada.xpi`: desde entonces el botón de Ajustes → Navegador la instala de forma permanente. Cada cambio en Marea necesita subir su `version` y firmarla otra vez.

## Créditos

Los gadgets con carácter, las escenas del visualizador y los fondos de la 2.0 parten de ideas vistas en [Familiar](https://familiardesktop.com/). Dibujos, nombres y código son propios.

Algunas ideas de la 1.4 (dock de vidrio, expulsar USB, ignorar copias de gestores de contraseñas, atajo de rescate) se inspiran en [WinGlass](https://github.com/Ayoub-Yone/WinGlass) de Ayoub-Yone (licencia MIT). SurfBar no incluye código de WinGlass: todo está escrito de nuevo para Electron.

Las ideas de la 1.13 y la 1.14 (perfiles, temas de escritorio, buscar en Ajustes, `--run`, uso de Claude Code, la app con más memoria, la rueda sobre la barra) se inspiran en [Norbanner](https://github.com/NobodyNot543/Norbanner) de NobodyNot543 (MIT), [Lucent](https://github.com/Ayoub-Yone/Lucent) de Ayoub-Yone (MIT), [glass-dock](https://github.com/Nixouuu/glass-dock) de Nixouuu, [Familiar](https://familiardesktop.com) y [Serpantinum](https://github.com/ilyamiro/serpantinum) de ilyamiro (AGPL-3.0). SurfBar no copia código de ninguno: todo se escribió de nuevo.
