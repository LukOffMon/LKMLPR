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

## Archivos y «Sistema nuevo»

Desde la 3.0, SurfBar trae su propio explorador de archivos (`src/explorer.js` es el motor; `src/renderer/files.*`, la ventana) y puede cambiar el aspecto de todo Windows (`src/os.js`). Todo lo que altera Windows viene apagado y las ventanas se restauran al cerrar SurfBar. Lista completa en [NOVEDADES-3.0.md](NOVEDADES-3.0.md).

**PowershellSurf** (3.1, Ctrl+J en Archivos) es un Windows PowerShell real dentro de la ventana: `src/terminal.js` lo abre con [node-pty](https://github.com/microsoft/node-pty), `src/renderer/term.js` lo dibuja con [xterm.js](https://github.com/xtermjs/xterm.js) (las dos con licencia MIT) y `src/platform/powershellsurf.ps1` trae la portada y las utilidades. Necesita Windows 10 1809 o posterior.

La actualización ligera solo cambia `app.asar` y `helper.ps1`. `scripts/make-update.js` anota la versión de Electron y la de node-pty; si la copia instalada tiene otras, SurfBar baja el instalador completo.

## Ratón y teclado

SurfBar no debe enganchar el ratón de Windows desde Electron: `setIgnoreMouseEvents(true, { forward: true })` hace que cada movimiento espere al hilo principal (hasta 300 ms por movimiento si está ocupado). `main.js` pregunta la posición del puntero (`pollMouse`) y el ayudante engancha la rueda solo mientras el puntero está sobre el escritorio. `tests/v32.test.js` lo vigila.

## Navegador

`app/src/browser.js` detecta Firefox, Chrome, Edge, Brave, Vivaldi y Opera, abre los enlaces en el que se elija en Ajustes → Navegador (o en el de Windows) y sabe pedir una ventana nueva o privada. Los marcadores y, si se enciende, el historial se leen de una copia temporal en la carpeta de SurfBar que se borra al terminar; nada se escribe en el navegador ni sale de la PC. La extensión Marea (2.0 a 2.2) se retiró en la 2.3: al arrancar, SurfBar borra la carpeta `%APPDATA%\SurfBar\marea\` y la clave de registro que usaba.

## Créditos

Los gadgets con carácter, las escenas del visualizador y los fondos de la 2.0 parten de ideas vistas en [Familiar](https://familiardesktop.com/). Dibujos, nombres y código son propios.

Algunas ideas de la 1.4 (dock de vidrio, expulsar USB, ignorar copias de gestores de contraseñas, atajo de rescate) se inspiran en [WinGlass](https://github.com/Ayoub-Yone/WinGlass) de Ayoub-Yone (licencia MIT). SurfBar no incluye código de WinGlass: todo está escrito de nuevo para Electron.

Las ideas de la 1.13 y la 1.14 (perfiles, temas de escritorio, buscar en Ajustes, `--run`, uso de Claude Code, la app con más memoria, la rueda sobre la barra) se inspiran en [Norbanner](https://github.com/NobodyNot543/Norbanner) de NobodyNot543 (MIT), [Lucent](https://github.com/Ayoub-Yone/Lucent) de Ayoub-Yone (MIT), [glass-dock](https://github.com/Nixouuu/glass-dock) de Nixouuu, [Familiar](https://familiardesktop.com) y [Serpantinum](https://github.com/ilyamiro/serpantinum) de ilyamiro (AGPL-3.0). SurfBar no copia código de ninguno: todo se escribió de nuevo.

Las ideas de la 3.3 (vista previa de ventanas, estilos de icono, categorías en la búsqueda, centro de control, ecualizador y casetera) parten de videos públicos de Yadokari, Glass Dock y Familiar. Dibujos y código son propios.
