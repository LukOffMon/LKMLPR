# SurfBar — cambios

## 1.2.0
- **Actualizaciones rápidas, sin reinstalar:** si la versión nueva usa el mismo Electron, SurfBar descarga solo sus propios archivos (≈0.55 MB en vez de ≈80 MB), verifica cada uno con su huella SHA-256, los cambia al reiniciarse y se vuelve a abrir solo. Sin asistente de instalación.
- Si Electron cambió, si no hay parche publicado o si algo falla, usa el instalador completo automáticamente.
- La versión portable sigue usando la descarga completa.
- Cada versión publica `surfbar-update.json` con versión, Electron y huellas de los archivos.
- La autoprueba en Windows real ahora también ejecuta el cambio de archivos de la actualización rápida.

## 1.1.1
- **Actualizaciones dentro de SurfBar:** avisa cuando hay versión nueva; «Instalar ahora» la descarga (con progreso), verifica el tamaño, la instala en silencio y SurfBar se vuelve a abrir solo con la versión nueva. Desde Ajustes → Acerca de, o escribiendo «actualizar».
- Comprueba actualizaciones al iniciar y cada 6 horas.
- Si la descarga falla, ofrece reintentar o descargar desde el sitio.

## 1.1.0

### Correcciones que pediste
- **Una sola barra:** si SurfBar y la barra de Windows se ven a la vez, SurfBar pregunta si quieres que la reemplace (también en Ajustes → Sistema).
- **El escritorio se acomoda al dock:** el área de trabajo de Windows se reserva para SurfBar y se vuelve a aplicar si Windows la cambia, así las ventanas maximizadas y los iconos quedan encima del dock.
- **La barra de Windows ya no reaparece:** SurfBar vuelve a ocultarla si Windows la muestra.
- **Tecla Windows → Inicio de SurfBar:** con la barra reemplazada, pulsar la tecla Windows sola abre el Inicio de SurfBar en lugar del de Windows. Las combinaciones (Win+E, Win+D, Win+L…) siguen funcionando. Se puede apagar en Ajustes.
- **Tus apps ancladas se importan:** SurfBar copia al dock las apps de tu barra de Windows, en el mismo orden y sin duplicar (también desde Ajustes o escribiendo «importar barra»).
- **Iconos nítidos:** los iconos de las apps se piden a 256 px, para que se vean bien con escalado alto y magnificación.

### Inicio de SurfBar (nuevo)
- Buscador, apps ancladas, todas las apps de la A a la Z, archivos recientes, tu usuario y energía.
- Botón para abrir el Inicio de Windows; clic derecho en el botón Inicio del dock también lo abre.

### 31 widgets nuevos (49 en total)
Cronómetro · Cuenta regresiva · Portapapeles · Tareas · Agua · Pausas activas · Frase del día · Tipo de cambio · Bitcoin · Semana del año · Progreso del día · Progreso del año · Fin de semana · Fase lunar · Amanecer y atardecer · Viento y humedad · Índice UV · Calidad del aire · Dirección IP · Latencia · Tiempo encendida · Captura · Mostrar escritorio · Bloquear · Papelera · Descargas · Energía · Modo oscuro · Bandeja de Windows · Espacio · Separador

### Más de 60 funciones nuevas en la búsqueda
- **Configuración de Windows (19):** pantalla, sonido, Bluetooth y dispositivos, red, Windows Update, apps instaladas, energía, fondo de pantalla, privacidad, almacenamiento, notificaciones, mouse, teclado, impresoras, fecha y hora, cuentas, modo de juego, accesibilidad, apps de inicio.
- **Búsquedas directas (10):** YouTube, Google Maps, Wikipedia, Google Translate, GitHub, imágenes, noticias, Amazon, Mercado Libre, Spotify.
- **Herramientas (22):** número aleatorio, moneda, dados, UUID, contraseñas, Base64 (codificar y decodificar), mayúsculas, minúsculas, contar palabras, días hasta una fecha, sumar días/semanas/meses, semana del año, fecha de hoy, edad, propina, dividir la cuenta, cambio porcentual, hex → RGB, RGB → hex, IP local, latencia.
- **Sistema (8):** apagar, reiniciar, suspender, cerrar sesión (con confirmación), mostrar la barra de Windows un momento, importar apps ancladas, historial del portapapeles, vaciar el portapapeles.
- **Productividad (6):** agregar tarea, ver tareas, cronómetro, sumar un vaso de agua, pausa activa, ayuda con todos los comandos.

### Ajustes nuevos
Tecla Windows, importar apps ancladas, historial del portapapeles, recordatorio de agua, recordatorio de pausas, cuenta regresiva y par del tipo de cambio.

## 1.0.0
Primera versión.
