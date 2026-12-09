# SurfBar 1.6: auditoría y paridad con la barra de Windows 11

Fecha: 9 de diciembre de 2026 · Rama `feat/parity-and-fixes` · Base: SurfBar 1.5.0.

La auditoría se hizo en un equipo real con Windows 11 Pro (build 26300), NVIDIA RTX 5050, Ethernet, audífonos HyperX USB, audio del monitor por HDMI/DP y SurfBar 1.5 instalado con la barra de Windows oculta. El equipo **no tiene Wi-Fi ni Bluetooth**, así que esas partes se probaron con datos del modo demo y revisando el código, no con el hardware real (ver «Sin verificar»).

Leyenda: ✅ igual o mejor que Windows · 🟡 parcial · ❌ falta · ➕ solo SurfBar.

## 1. Matriz de paridad

### Bandeja del sistema (área de notificación)

| Función de Windows 11 | Antes (1.5) | Ahora (1.6) | Notas |
|---|---|---|---|
| Iconos de apps de terceros (NVIDIA, Discord, Steam, antivirus, OneDrive…) | ❌ Solo se veían «asomando» la barra de Windows | ✅ Widget «Bandeja del sistema» | SurfBar recibe los `Shell_NotifyIcon` con su propia ventana `Shell_TrayWnd` y los reenvía al Explorador, así la bandeja de Windows sigue funcionando |
| Clic izquierdo, derecho, doble y medio en un icono | ❌ | ✅ | Soporta `NOTIFYICON_VERSION_4` y las versiones anteriores. Probado con GeekMcON: clic izquierdo trae su ventana |
| Iconos ocultos (flecha ˄) | ❌ | ✅ Panel con todos los iconos | |
| Tooltip del icono | ❌ | ✅ Como `title` | |
| Globos y notificaciones de los iconos (`NIF_INFO`) | ❌ | ❌ | Las notificaciones modernas salen del Centro de notificaciones de Windows, que sigue funcionando |
| Reaparecer tras reiniciar el Explorador | — | ✅ | Vuelve a emitir `TaskbarCreated` y las apps reinsertan sus iconos |
| Reordenar iconos arrastrando | ❌ | ❌ | Pendiente |

### Paneles de los fabricantes de GPU

| Función | Antes | Ahora | Notas |
|---|---|---|---|
| Abrir el Panel de control de NVIDIA | ❌ (solo por el icono de bandeja, que no se veía) | ✅ Dispositivos → Gráficos, o «panel de nvidia» en la búsqueda | Se detecta como app de la Tienda (`NVIDIACorp.NVIDIAControlPanel`) y como exe clásico |
| NVIDIA App / GeForce Experience | ❌ | ✅ | |
| AMD Software / Intel Graphics Command Center / Intel Arc Control | ❌ | ✅ si están instalados | Sin hardware AMD/Intel para probarlo |
| Instalar el Panel de NVIDIA si falta | ❌ | ✅ Enlace a Microsoft Store | |
| Modelo, driver, VRAM y Hz | ❌ | ✅ | VRAM sale de `qwMemorySize` del registro: WMI se queda en 4 GB |
| Gráficos por app (Windows) y DxDiag | ❌ | ✅ Enlaces | |

### Dispositivos

| Función de Windows 11 | Antes | Ahora | Notas |
|---|---|---|---|
| Lista de dispositivos Bluetooth emparejados y conectados | 🟡 Solo encender o apagar la radio | ✅ | Consulta AEP de WinRT |
| Batería de los dispositivos Bluetooth | ❌ | ✅ | `DEVPKEY` {104EA319…} 2. **Sin verificar** (no hay Bluetooth aquí) |
| Conectar, desconectar o emparejar Bluetooth | ❌ | 🟡 Lleva a Configuración | Windows no da una API pública para conectar audio Bluetooth; queda pendiente |
| Cambiar la salida de audio (audífonos ↔ bocinas) | ❌ | ✅ | `IPolicyConfig`, la misma interfaz no documentada que usan EarTrumpet y SoundSwitch. Probado con HyperX ↔ monitor NVIDIA |
| Cambiar el micrófono predeterminado | ❌ | ✅ | |
| Nivel del micrófono | ❌ | ✅ | |
| Volumen de cada app (mezclador) | ❌ | ✅ | `IAudioSessionManager2`, agrupado por proceso, más «Sonidos del sistema» |
| Expulsar USB | 🟡 Solo memorias extraíbles | ✅ También discos USB fijos, más «Quitar hardware de forma segura» | |
| Impresoras: cola y cambiar la predeterminada | ❌ | ✅ | |
| Administrador de dispositivos | ❌ | ✅ «Todos» agrupado por clase, filtro, solo con problemas, error explicado, detalles del controlador y propiedades de Windows | `Get-PnpDevice`; propiedades con `devmgr.dll,DeviceProperties_RunDLL` |
| Pantallas: resolución, escala y HDR | 🟡 Enlace a Configuración | 🟡 Igual, más los Hz en Gráficos | Brillo por DDC/CI para monitores externos queda pendiente |

### Red

| Función | Antes | Ahora | Notas |
|---|---|---|---|
| Encender o apagar Wi-Fi | ✅ | ✅ | |
| Ver y conectarse a redes Wi-Fi | ❌ Enlace a Configuración | ✅ Lista, contraseña y desconectar | `WiFiAdapter` de WinRT. Windows exige permiso de ubicación; si falta, el panel lo explica. **Sin verificar** en hardware Wi-Fi |
| Estado de la conexión (internet, red local, portal cautivo, uso medido) | 🟡 Solo el icono | ✅ | |
| IP y MAC | ❌ | ✅ Para copiar | |
| VPN, zona con cobertura, adaptadores | 🟡 | ✅ Enlaces | Conectar VPN desde SurfBar queda pendiente |
| Modo avión | 🟡 Se adivinaba | ✅ Se lee de Windows | |

### Configuración rápida (Win+A)

| Función | Antes | Ahora |
|---|---|---|
| Wi-Fi, Bluetooth, avión, silencio, micrófono, modo oscuro | ✅ | ✅ |
| Volumen y brillo | ✅ | ✅ |
| Proyectar (Win+P), Transmitir (Win+K) | ❌ | ✅ |
| Ahorro de batería, Accesibilidad, VPN | ❌ | 🟡 Abren su página de Configuración |
| Luz nocturna | 🟡 Abre Configuración | 🟡 Igual: no tiene API pública |
| Accesos a Redes, Sonido, Bluetooth y Dispositivos | ❌ | ✅ Fila nueva |

### Notificaciones y calendario

| Función | Estado |
|---|---|
| Centro de notificaciones (Win+N) | ✅ Widget nuevo «Notificaciones» y «centro de notificaciones» en la búsqueda |
| Contador de notificaciones sin leer | ❌ Pendiente: requiere `UserNotificationListener`, que pide un permiso de app empaquetada |
| Calendario y reloj | ✅ Ya existía, con eventos propios ➕ |

### Apps, ventanas y escritorios

| Función | Antes | Ahora |
|---|---|---|
| Apps fijadas y en ejecución | ✅ | ✅ |
| Iconos correctos de apps UWP (Calculadora, Fotos, Configuración) | 🟡 Salía el icono de `ApplicationFrameHost` | ✅ Se resuelve el proceso real |
| Win+1…9 abre la app fijada N | ❌ | ✅ Se puede apagar |
| Listas de saltos (clic derecho → archivos recientes) | ❌ | ❌ Pendiente: necesita leer los `AutomaticDestinations`, un formato no documentado |
| Vista de tareas (Win+Tab) | ❌ | ✅ Widget y búsqueda |
| Escritorios virtuales: nuevo, siguiente, anterior, cerrar | ❌ | ✅ Por atajos de Windows |
| Vista previa en miniatura al pasar el mouse | ❌ | ❌ Pendiente: DWM thumbnails, que necesitan una ventana nativa |
| Agrupar ventanas de una app | ✅ | ✅ |
| Barra en varios monitores | 🟡 Un monitor a elegir | 🟡 Igual |

### Comportamiento

| Función | Estado |
|---|---|
| Ocultarse automáticamente | ✅ |
| Apartarse en pantalla completa | ✅ (puede activarse con ventanas sin bordes maximizadas, ver bug B-12) |
| Área de trabajo reservada (las ventanas no la tapan) | ✅ |
| Restaurar la barra de Windows al salir o si falla | ✅ |
| Tecla Windows abre el Inicio de SurfBar | ✅ ➕ |

### Solo SurfBar (➕)
Búsqueda en lenguaje natural con más de 150 intenciones (calculadora, monedas, husos horarios, eventos, recordatorios, ajustes de Windows). 24 gadgets de escritorio, widgets de clima, música, sistema y tiempo en pantalla, pomodoro, notas, tareas, agua, limpieza de temporales, organizador del escritorio, apps de inicio, administrador de procesos, temas y fondo vivo, accesibilidad propia (tamaño de texto y alto contraste), actualizaciones por parche, copia de seguridad y autoprueba en Windows real.

## 2. Bugs encontrados

Severidad: **Alta** rompe una función o pierde datos · **Media** se nota y molesta · **Baja** detalle.

| ID | Severidad | Bug | Estado |
|---|---|---|---|
| B-01 | Alta | Con la barra de Windows oculta, los iconos de la bandeja (NVIDIA, Discord, Steam…) eran inaccesibles salvo «asomando» la barra | ✅ Corregido: bandeja propia |
| B-02 | Alta | **CI publicaba una release al hacer push a cualquier rama** (por ejemplo, una rama de prueba con la versión subida pisaba la versión pública) | ✅ Corregido: solo `main` publica |
| B-03 | Alta | Si el ayudante de PowerShell se reiniciaba (por ejemplo tras suspender), se perdía el gancho de la tecla Windows: Win dejaba de abrir SurfBar hasta reiniciarlo | ✅ Corregido: el evento `helper:restart` reaplica el gancho y la bandeja |
| B-04 | Media | Un `tick` fallido dejaba la lista de ventanas y el volumen vacíos durante un segundo (parpadeo del dock) | ✅ Corregido: se conserva el último valor |
| B-05 | Media | PowerShell serializa una lista de un elemento como objeto y una vacía como `{}`: con una sola impresora, USB o ventana, algunos paneles fallaban | ✅ Corregido: normalizador `arr()` con pruebas |
| B-06 | Media | Las apps UWP mostraban el icono genérico de `ApplicationFrameHost` | ✅ Corregido |
| B-07 | Media | El modo avión se deducía del Wi-Fi y del Bluetooth apagados, y no se leía su estado real | ✅ Corregido: `SystemRadioState` |
| B-08 | Media | Los discos solo se buscaban de C: a J: | ✅ Corregido: C: a Z: |
| B-09 | Media | Los discos USB fijos (no extraíbles) no aparecían en «Expulsar USB» | ✅ Corregido |
| B-10 | Baja | «bandeja» en la búsqueda solo asomaba la barra de Windows | ✅ Ahora abre la bandeja; «barra de Windows» sigue asomándola |
| B-11 | Baja | «impresoras» solo abría Configuración | ✅ Abre el panel; «agregar impresora» sigue yendo a Configuración |
| B-12 | Baja | La detección de pantalla completa puede activarse con ventanas sin bordes maximizadas | Pendiente |
| B-13 | Media | El instalador completo que descarga el actualizador solo se verifica por tamaño, no por firma o hash | Pendiente (ver Seguridad) |
| B-14 | Baja | La ventana `Shell_TrayWnd` de SurfBar mide 0×0 en (0,0); una app que pida el rectángulo de la barra a esa ventana recibe un tamaño cero | Riesgo aceptado: `Explorer()` siempre consulta la del Explorador; vigilar reportes |

### Seguridad del actualizador
- Las descargas vienen solo de GitHub Releases del repo propio, por HTTPS. El parche (`update.swap`) se aplica a una copia y se prueba antes de cambiar.
- **Falta** verificar un hash SHA-256 publicado junto a la release (o la firma Authenticode) antes de ejecutar el instalador completo (B-13). Recomendación: publicar `SHA256SUMS` en el workflow y comprobarlo en `update:install`.
- `open:url` y `sys:command` usan listas permitidas. Los IDs de dispositivo se validan con `validDeviceId` antes de pasarlos a `rundll32`. La contraseña Wi-Fi solo viaja por IPC al ayudante y no se guarda ni se registra en el log.

### Accesibilidad
- Los paneles nuevos usan botones reales, `aria-label` en deslizadores y campos, foco visible, Enter para expandir dispositivos y Escape para cerrar o cancelar la contraseña.
- Pendiente: navegar con flechas entre los iconos de la bandeja.

### Rendimiento
- La bandeja no consulta nada: el ayudante avisa cuando cambia (con retardo de 250 ms) y solo entonces se envían los PNG.
- El mezclador se refresca cada 3 s solo mientras su panel está abierto, y nunca mientras arrastras.
- La lista completa de dispositivos (`Get-PnpDevice`, unos 1,4 s con 179 dispositivos) solo se pide al abrir esa pestaña.

## 3. Hoja de ruta

| Prioridad | Qué | Por qué falta |
|---|---|---|
| P1 | Hash SHA-256 del instalador en el actualizador (B-13) | Seguridad |
| P1 | Conectar y desconectar audio Bluetooth desde SurfBar | Sin API pública; posible con `IKsControl` o kernel streaming, como hace ToothTray |
| P2 | Listas de saltos (archivos recientes por app) | Formato `AutomaticDestinations` no documentado |
| P2 | Miniaturas de ventanas al pasar el mouse | `DwmRegisterThumbnail` necesita un HWND nativo propio |
| P2 | Contador de notificaciones | `UserNotificationListener` pide identidad de paquete (MSIX) |
| P2 | Brillo de monitores externos (DDC/CI) | Requiere `dxva2` `SetVCPFeature` |
| P3 | Luz nocturna on/off | Solo con un blob de registro no documentado |
| P3 | Reordenar y anclar iconos de la bandeja | |
| P3 | Dock en todos los monitores | |
| P3 | Conectar VPN | `rasdial` sirve solo para VPN nativas de Windows |

## 4. Cómo se verificó

- `npm test`: 27 pruebas, incluidas las nuevas de `tests/v16.test.js` (búsqueda, migración del widget de bandeja, `arr()`).
- Autoprueba real (`--self-test`) en este equipo con un perfil aislado: 27 de 27 pasos, incluidos `tray` (5 iconos de terceros capturados), `audio.devices`, `mixer`, `devices` (179), `gpu` (RTX 5050), `printers` y `net.info`.
- Comandos del ayudante probados uno por uno: cambio de salida de audio y vuelta atrás, volumen de una app, clic en un icono de bandeja.
- Capturas de los paneles nuevos en modo demo, sin errores de consola.

### Sin verificar
- **Wi-Fi y Bluetooth** con hardware real (el equipo de pruebas no tiene). El código maneja «sin adaptador» y «sin permiso de ubicación» con mensajes claros.
- Paneles de **AMD** e **Intel** (no hay esas GPU).
- Un **instalador compilado**: la CI de la rama lo compila y corre la autoprueba en `windows-latest`, pero ya no publica.
