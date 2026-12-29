# SurfBar: 365 ideas en 12 ramas

Este es el mapa de todo lo que SurfBar puede llegar a ser. Las 12 ramas van de la más importante a la menos importante. Dentro de cada rama, las ideas van en tres niveles:

- ⚡ **Rápida:** horas, sin piezas nuevas.
- ◆ **Media:** uno o dos días, toca varias partes.
- ⬢ **Compleja:** una semana o más, o necesita algo nuevo (servicio, permiso de Windows, motor).

✅ = hecha en **1.5.0**. Las demás quedan como plan; las funciones que ya existían en 1.0–1.4 están en `CHANGELOG.md` y `PILARES.md`, no aquí.

**Inspiración revisada:** Seelen UI (dock y escritorio todo-en-uno), Rainmeter (gadgets y skins), 8GadgetPack y BeWidgets (gadgets clásicos de escritorio), Raycast para Windows, PowerToys Command Palette y Flow Launcher (lanzadores con comandos), Winstep Nexus y GroDock (docks). Lo que SurfBar toma de ellos se reescribió desde cero.

**Hechas en 1.5.0: 101 de 365.**

| # | Rama | Ideas | Hechas |
|---|------|------:|------:|
| 1 | Funcionalidad central: dock, apps y ventanas | 31 | 3 |
| 2 | Rendimiento y estabilidad | 31 | 7 |
| 3 | Búsqueda e intérprete | 31 | 24 |
| 4 | Accesibilidad | 31 | 12 |
| 5 | Gadgets de escritorio | 31 | 31 |
| 6 | Diseño visual y movimiento | 30 | 5 |
| 7 | Productividad | 30 | 9 |
| 8 | Integración con Windows | 30 | 3 |
| 9 | Privacidad y seguridad | 30 | 3 |
| 10 | Personalización y temas | 30 | 2 |
| 11 | Instalación, actualizaciones y datos | 30 | 2 |
| 12 | Ayuda, comunidad y extensiones | 30 | 0 |

---

## 1. Funcionalidad central: dock, apps y ventanas
Lo que hace que SurfBar reemplace la barra de Windows. Sin esto, nada más importa.

1. ⚡ ✅ Datos sincronizados entre el dock y los gadgets: tareas, notas, eventos y agua se ven igual en todas las ventanas de SurfBar.
2. ⚡ ✅ El menú de la bandeja muestra y oculta los gadgets y abre la galería.
3. ⚡ ✅ Los paneles se abren con opciones desde cualquier parte (por ejemplo, Ajustes directo en la pestaña Gadgets).
4. ⚡ Vista previa en miniatura de la ventana al pasar el ratón sobre una app abierta.
5. ⚡ Insignias de notificación en el icono (mensajes sin leer de apps que lo informan).
6. ⚡ Barra de progreso en el icono para descargas y copias de archivos.
7. ⚡ ✅ (3.5) Clic con Shift abre otra ventana de la app; con Ctrl+Shift la abre como administrador.
8. ⚡ ✅ (3.5) Arrastrar un archivo sobre una app anclada lo abre con esa app.
9. ⚡ Recordar la última ventana activa de cada app para volver a ella con un clic.
10. ⚡ Ocultar una app concreta del dock sin desanclarla («no mostrar mientras está abierta»).
11. ◆ Grupos de apps (carpetas en el dock) con abanico o cuadrícula.
12. ◆ ✅ (3.5) Pilas de carpetas: Descargas y Escritorio con lo más reciente, listo para abrir o arrastrar.
13. ◆ Dock por monitor: un dock en cada pantalla con sus propias apps abiertas.
14. ◆ Cambiar entre ventanas con Alt+Tab visual propio de SurfBar.
15. ◆ Modo «solo apps de este escritorio virtual».
16. ◆ Acciones rápidas por app (Listas de saltos de Windows: archivos recientes, nueva ventana privada).
17. ◆ Minimizar al dock con animación «genio» hacia el icono.
18. ◆ Dock vertical a la izquierda o derecha.
19. ◆ Fijar ventanas «siempre encima» desde el menú de la app.
20. ◆ Atajos por app definidos por el usuario (Ctrl+Alt+letra).
21. ⬢ Mosaico de ventanas: arrastrar al borde para acomodar en cuadrícula (estilo Seelen UI / FancyZones).
22. ⬢ Escritorios virtuales en el dock: puntos para cambiar y mover ventanas entre ellos.
23. ⬢ Espacios de trabajo: guardar y restaurar un grupo de apps con sus posiciones.
24. ⬢ Ventanas en pestañas (agrupar dos apps en una sola ventana).
25. ⬢ Dock de varias filas para pantallas ultra anchas.
26. ⬢ Reemplazo completo del menú Inicio con apps, recientes y recomendados.
27. ⬢ Bandeja del sistema propia (iconos de notificación de Windows dentro del dock).
28. ⬢ Centro de notificaciones propio con historial y respuesta rápida.
29. ⬢ Gestos de touchpad: tres dedos para el Inicio, cuatro para cambiar de escritorio.
30. ⬢ Modo tableta: dock grande y táctil con gestos.
31. ⬢ Integración con el teléfono: notificaciones y fotos recientes del móvil.

## 2. Rendimiento y estabilidad
Una barra que se traba se desinstala. Rápida, ligera y que nunca rompa Windows.

1. ⚡ ✅ Los gadgets ocultos casi no trabajan (no piden clima ni discos) y se apartan solos en pantalla completa.
2. ⚡ ✅ Cada gadget solo se actualiza al ritmo que necesita (reloj cada segundo, discos cada minuto, clima cada 15 min).
3. ⚡ ✅ Los gadgets con datos en vivo (sistema, red, tiempo en pantalla) usan el mismo pulso del dock: cero consultas extra.
4. ⚡ ✅ La autoprueba en Windows real abre un gadget y falla si hay errores.
5. ⚡ ✅ Pruebas automáticas nuevas para gadgets, colocación y comandos (23 pruebas en total).
6. ◆ ✅ Si un gadget falla, el error queda en el registro de diagnóstico sin tumbar el resto.
7. ◆ ✅ Los datos de cada gadget se validan al cargar (tipos, tamaño máximo, sin duplicados).
8. ⚡ Medir el tiempo de arranque y mostrarlo en el diagnóstico.
9. ⚡ Cargar los paneles grandes solo cuando se abren (menos memoria al inicio).
10. ⚡ Limitar el historial de gráficas a lo visible.
11. ⚡ Bajar la frecuencia del pulso con batería baja.
12. ⚡ Botón «copiar diagnóstico» para pedir ayuda.
13. ◆ Proceso único para todos los gadgets (menos memoria con muchos gadgets).
14. ◆ Caché de iconos en disco con limpieza automática.
15. ◆ Detectar fugas de memoria y reiniciar el renderizador solo si crece sin parar.
16. ◆ Puente nativo con cola de prioridades (lo urgente primero).
17. ◆ Modo de bajo consumo automático con ahorro de energía de Windows.
18. ◆ Pruebas visuales automáticas comparando capturas entre versiones.
19. ◆ Reporte de fallos opcional y anónimo, con permiso.
20. ◆ Arranque en dos fases: dock primero, extras después.
21. ◆ Índice de archivos incremental (solo lo que cambió).
22. ⬢ Puente nativo en C# o Rust en vez de PowerShell (respuesta en milisegundos).
23. ⬢ Renderizado con GPU del fondo animado vía WebGPU.
24. ⬢ Recuperación total: si SurfBar se cierra mal, un vigilante devuelve la barra de Windows.
25. ⬢ Pruebas de extremo a extremo en Windows 10 y 11, en inglés y español.
26. ⬢ Perfilado continuo en CI con presupuesto de memoria y CPU.
27. ⬢ Modo seguro: arrancar sin widgets ni gadgets si los dos últimos inicios fallaron.
28. ⬢ Soporte de pantallas con escalas distintas al mover gadgets entre monitores.
29. ⬢ Compatibilidad con equipos ARM64.
30. ⬢ Telemetría local (sin internet) de rendimiento por widget.
31. ⬢ Actualizaciones diferenciales por archivo (aún más pequeñas que 0.55 MB).

## 3. Búsqueda e intérprete
La caja que entiende lo que escribes. Es lo que distingue a SurfBar de un dock cualquiera.

1. ⚡ ✅ «255 a hex», «binario 10», «octal 64».
2. ⚡ ✅ «0xff», «1010 binario a decimal».
3. ⚡ ✅ Números romanos en los dos sentidos: «2026 a romano», «MCMXC».
4. ⚡ ✅ «es primo 97» con su factorización.
5. ⚡ ✅ «factoriza 360».
6. ⚡ ✅ «mcd 12 18» y «mcm 4 6».
7. ⚡ ✅ Estadística: «promedio 4 8 15», «suma …», «mediana …», «máximo …», «mínimo …».
8. ⚡ ✅ «imc 70 1.75» con la categoría de la OMS.
9. ◆ ✅ «préstamo 100000 12% 24 meses»: pago mensual, total e intereses.
10. ◆ ✅ «interés compuesto 1000 8% 10 años».
11. ⚡ ✅ Sumar y restar horas: «3:45 + 1:30».
12. ◆ ✅ Duración entre horas: «de 9:00 a 17:30», «9pm a 1am».
13. ⚡ ✅ «días entre 1/3 y 15/4».
14. ⚡ ✅ «timestamp» y convertir una hora Unix a fecha.
15. ⚡ ✅ «lorem 40»: texto de relleno listo para copiar.
16. ⚡ ✅ «al revés hola».
17. ⚡ ✅ «título el gran viaje»: cada palabra con mayúscula.
18. ⚡ ✅ «slug Hola Mundo»: texto para una URL.
19. ⚡ ✅ «elige pizza, tacos o sushi»: decide por ti.
20. ⚡ ✅ «tiempo de lectura …».
21. ⚡ ✅ Comandos de gadgets: «gadget clima», «pon una nota en el escritorio», «oculta los gadgets».
22. ⚡ ✅ «post-it llamar a Ana»: pega una nota en el escritorio con ese texto.
23. ⚡ ✅ Comandos de accesibilidad: «texto más grande», «alto contraste», «atajos».
24. ⚡ ✅ La ayuda muestra los nuevos ejemplos por grupo.
25. ◆ Calculadora con variables («x = 5», luego «x*3»).
26. ◆ Conversión de zonas horarias con hora concreta: «5pm en Madrid a México».
27. ◆ Búsqueda dentro del contenido de archivos de texto y PDF.
28. ◆ Diccionario y sinónimos sin internet.
29. ⬢ Respuestas con IA opcional (Claude) para preguntas abiertas, con permiso explícito.
30. ⬢ Extensiones de búsqueda de terceros (estilo Raycast / Flow Launcher).
31. ⬢ Búsqueda en el historial del navegador y marcadores.

## 4. Accesibilidad
SurfBar debe servir a todos: vista cansada, lector de pantalla, solo teclado o movimiento reducido.

1. ◆ ✅ Tamaño del texto ajustable de 80 % a 150 % (paneles, búsqueda y gadgets).
2. ⚡ ✅ Alto contraste propio: bordes y textos más marcados, fondos sólidos.
3. ⚡ ✅ Respeta el contraste alto de Windows (`forced-colors`) y la preferencia «más contraste».
4. ⚡ ✅ Anillo de foco visible en todos los controles al usar el teclado.
5. ⚡ ✅ Los avisos se anuncian al lector de pantalla (región en vivo).
6. ⚡ ✅ Tarjeta de atajos de teclado («atajos»).
7. ⚡ ✅ Pestaña Accesibilidad en Ajustes.
8. ⚡ ✅ Gadgets con nombres accesibles: cada casilla, botón y hábito dice qué es.
9. ⚡ ✅ La calculadora funciona entera con el teclado.
10. ⚡ ✅ Los gadgets respetan «Reducir animaciones».
11. ⚡ ✅ Comandos para cambiar el tamaño del texto sin abrir Ajustes.
12. ⚡ ✅ Los gadgets se pueden bloquear para no moverlos sin querer.
13. ⚡ Navegar el dock con flechas tras pulsar el atajo (sin ratón).
14. ⚡ Leer en voz alta la hora y el próximo evento con un atajo.
15. ⚡ Cursor grande dentro de los paneles.
16. ⚡ Modo daltónico para gráficas (patrones además de colores).
17. ⚡ Tiempo extra para leer avisos (no se cierran solos).
18. ◆ Navegación completa del panel de Ajustes con Tab y flechas, con orden lógico.
19. ◆ Zoom de todo el dock al pasar el ratón con Ctrl.
20. ◆ Dictado por voz en la búsqueda.
21. ◆ Comandos de voz básicos («abre Chrome», «sube el volumen»).
22. ◆ Etiquetas ARIA completas en todos los widgets del dock.
23. ◆ Pruebas automáticas de accesibilidad (axe) en CI.
24. ◆ Modo de lectura fácil: textos más cortos y claros.
25. ◆ Indicador visual de sonido para personas sordas (destello al sonar una notificación).
26. ⬢ Interfaz en inglés, portugués y francés.
27. ⬢ Control con un solo interruptor (barrido de opciones).
28. ⬢ Control con la mirada (eye tracking de Windows).
29. ⬢ Modo de baja visión con lupa integrada.
30. ⬢ Compatibilidad certificada con NVDA y Narrador.
31. ⬢ Perfil de accesibilidad que viaja en la copia de seguridad y se aplica al instalar.

## 5. Gadgets de escritorio
Lo que pediste: el escritorio vuelve a tener gadgets, como en Windows 7 pero modernos.

1. ⬢ ✅ Sistema de gadgets: cada uno en su propia ventana sobre el escritorio, recordado entre reinicios.
2. ◆ ✅ Arrastrar para mover, con alineación a una cuadrícula y sin salirse de la pantalla.
3. ◆ ✅ Lugar libre automático: los gadgets nuevos no se enciman.
4. ⚡ ✅ Tres tamaños (pequeño, mediano, grande) desde el clic derecho o Ajustes.
5. ⚡ ✅ «Siempre visible» por gadget.
6. ⚡ ✅ Opacidad de los gadgets.
7. ⚡ ✅ Bloquear posiciones.
8. ⚡ ✅ Ctrl+Alt+G muestra u oculta todos.
9. ⚡ ✅ Duplicar notas, cuentas regresivas y marcos de fotos.
10. ◆ ✅ Galería en Ajustes → Gadgets, con la lista de los que tienes y su tamaño.
11. ⚡ ✅ Reloj analógico con segundero.
12. ⚡ ✅ Reloj grande digital con fecha y semana.
13. ◆ ✅ Calendario del mes con puntos en los días con eventos y el próximo evento.
14. ◆ ✅ Clima: ahora, 6 horas y 5 días.
15. ◆ ✅ Monitor del sistema: anillos de CPU, RAM y disco con gráfica.
16. ⚡ ✅ Red: bajada y subida con gráfica.
17. ◆ ✅ Notas adhesivas de 6 colores, que se guardan solas.
18. ◆ ✅ Tareas: la misma lista del dock, sincronizada.
19. ◆ ✅ Pomodoro con anillo, pausa automática, aviso y cuenta del día (sobrevive a reinicios).
20. ⚡ ✅ Cuenta regresiva a tu fecha.
21. ⚡ ✅ Relojes del mundo con hasta 4 ciudades a elegir.
22. ⚡ ✅ Frase del día (30 frases).
23. ◆ ✅ Marco de fotos: una carpeta, una foto tras otra, con intervalo a elegir.
24. ⚡ ✅ Discos: espacio libre de cada unidad, en rojo cuando falta.
25. ⚡ ✅ Progreso del día, semana, mes y año.
26. ◆ ✅ Luna y sol: fase lunar dibujada, amanecer y atardecer.
27. ⚡ ✅ Reproductor con controles.
28. ◆ ✅ Calculadora con historial.
29. ◆ ✅ Hábitos de la semana con racha.
30. ⚡ ✅ Cronómetro con vueltas; Batería; Tiempo en pantalla por hora; Agua; Accesos a tus apps ancladas.
31. ⚡ ✅ Clic derecho con opciones propias de cada gadget (colores, ciudades, intervalo, otra frase…).

**Siguientes gadgets (plan):** RSS y noticias, bolsa y criptomonedas con gráfica, calendario de Google/Outlook, correo sin leer, impresora y tinta, temperatura de CPU/GPU, visualizador de audio, notas con lista de verificación, mapa con tráfico, traductor, cámara web en miniatura, contador de días sin…, galería de capturas recientes, portapapeles fijado, lanzador de sitios web.

## 6. Diseño visual y movimiento
SurfBar tiene que verse mejor que Windows sin cansar la vista.

1. ⚡ ✅ Gadgets de vidrio que combinan con el dock (mismo acento, tema y radio).
2. ⚡ ✅ Animación de entrada suave de cada gadget.
3. ⚡ ✅ Tema claro y oscuro también en los gadgets.
4. ⚡ ✅ Notas de papel con colores suaves.
5. ⚡ ✅ Anillos y gráficas con el color de acento.
6. ⚡ Íconos del dock con reflejo opcional.
7. ⚡ Indicador de app abierta en forma de píldora animada.
8. ⚡ Sonidos suaves opcionales al abrir paneles.
9. ⚡ Cursor de carga en el icono mientras la app abre.
10. ⚡ Transición del clima según la hora (amanecer, noche).
11. ◆ Material Mica/Acrílico real de Windows 11 detrás del dock.
12. ◆ Desenfoque real del escritorio detrás de los gadgets.
13. ◆ Animaciones con física (resortes) configurables.
14. ◆ Modo minimalista: solo iconos, sin fondo.
15. ◆ Paletas automáticas tomadas del fondo de pantalla.
16. ◆ Iconos alternativos para apps populares.
17. ◆ Efecto «lupa» también en los widgets.
18. ◆ Fondo animado con más estilos (lluvia, estrellas, océano).
19. ◆ Fondo que cambia con el clima real.
20. ◆ Reloj del fondo con estilos de tipografía.
21. ⬢ Editor visual de temas con vista previa en vivo.
22. ⬢ Fondos animados en video propios del usuario.
23. ⬢ Dock 3D con perspectiva (estilo macOS antiguo).
24. ⬢ Iconos vivos (calendario con el día, reloj con la hora).
25. ⬢ Transiciones compartidas entre dock y paneles.
26. ⬢ Modo noche que calienta los colores de SurfBar por la tarde.
27. ⬢ Motor de partículas para el fondo con interacción del ratón.
28. ⬢ Tipografía variable con ajuste óptico por tamaño.
29. ⬢ Diseños de gadgets alternativos (minimal, retro, neón).
30. ⬢ Sincronizar el acento con la carátula de la música que suena.

## 7. Productividad
SurfBar debe ahorrarte tiempo cada día.

1. ◆ ✅ Notas adhesivas en el escritorio desde la búsqueda («post-it …»).
2. ◆ ✅ Tareas en el escritorio, sincronizadas con el dock.
3. ◆ ✅ Pomodoro en el escritorio con aviso y conteo.
4. ◆ ✅ Hábitos diarios con racha.
5. ⚡ ✅ Cronómetro con vueltas.
6. ⚡ ✅ Agua del día en un gadget.
7. ⚡ ✅ Calculadora siempre a mano.
8. ⚡ ✅ Calendario del mes en el escritorio.
9. ⚡ ✅ Accesos a apps desde el escritorio.
10. ⚡ Tareas con prioridad y colores.
11. ⚡ Notas con listas de verificación.
12. ⚡ Recordatorio por ubicación de tiempo («cuando abra Outlook»).
13. ⚡ Bloquear sitios que distraen durante el pomodoro.
14. ⚡ Resumen del día al apagar la PC.
15. ◆ Sincronizar con Google Calendar y Outlook.
16. ◆ Sincronizar tareas con Microsoft To Do.
17. ◆ Expansor de texto (escribes «;firma» y aparece tu firma).
18. ◆ Portapapeles con imágenes.
19. ◆ Captura de pantalla con anotaciones.
20. ◆ Grabación de pantalla corta en GIF.
21. ◆ Modo enfoque: oculta dock, silencia notificaciones y pone pomodoro.
22. ◆ Estadísticas de enfoque semanales.
23. ⬢ Asistente de IA para resumir notas y tareas (opcional).
24. ⬢ OCR: copiar texto de cualquier parte de la pantalla.
25. ⬢ Automatizaciones («cuando conecte los audífonos, abre Spotify»).
26. ⬢ Panel de reuniones: unirse a Teams/Zoom/Meet con un clic.
27. ⬢ Cronómetro de proyectos con reportes.
28. ⬢ Diario personal con búsqueda.
29. ⬢ Plantillas de rutinas (mañana, trabajo, noche).
30. ⬢ Pizarra rápida para dibujar ideas.

## 8. Integración con Windows
Que se sienta parte de Windows, no un programa encima.

1. ⚡ ✅ Los gadgets siguen el tema claro/oscuro y el acento de Windows a través de SurfBar.
2. ⚡ ✅ Los gadgets no ocupan lugar en la barra de tareas.
3. ⚡ ✅ Fotos de cualquier carpeta de Windows en el marco.
4. ⚡ Abrir la configuración de Bluetooth al mantener pulsado el interruptor.
5. ⚡ Mostrar el teclado en pantalla con un clic.
6. ⚡ Cambiar de salida de audio desde el widget de volumen.
7. ⚡ Cambiar de micrófono.
8. ⚡ Ver y unirse a redes Wi-Fi desde el dock.
9. ⚡ Proyectar pantalla (Win+P) desde el dock.
10. ⚡ Estado de Windows Update en el widget de sistema.
11. ◆ Mantener los gadgets visibles con «Mostrar escritorio» (Win+D).
12. ◆ Modo no molestar real de Windows desde SurfBar.
13. ◆ Luz nocturna real con horario.
14. ◆ Lista de dispositivos Bluetooth con batería.
15. ◆ Control de brillo para monitores externos (DDC/CI).
16. ◆ Notificaciones de Windows dentro del dock.
17. ◆ Atajos del sistema en el menú de Inicio de SurfBar (Panel de control, Terminal…).
18. ◆ Integración con OneDrive (estado de sincronización).
19. ◆ Instalar apps con winget desde la búsqueda.
20. ◆ Desinstalar apps desde el menú de la app.
21. ⬢ Reemplazo de la vista de tareas (Win+Tab).
22. ⬢ Widgets nativos de Windows 11 dentro de SurfBar.
23. ⬢ Recordar y restaurar el diseño al cambiar de monitores.
24. ⬢ Modo kiosco para equipos compartidos.
25. ⬢ Políticas de grupo para empresas.
26. ⬢ Soporte para Windows en modo S (Microsoft Store).
27. ⬢ Integración con Phone Link.
28. ⬢ Control de Windows Hello (bloquear al alejarte).
29. ⬢ Programar apagado o reinicio.
30. ⬢ Copias de seguridad con Historial de archivos.

## 9. Privacidad y seguridad
Una barra ve todo lo que haces: tiene que ganarse la confianza.

1. ⚡ ✅ Los gadgets solo reciben una parte pequeña de SurfBar (sin acceso a archivos ni a comandos del sistema peligrosos).
2. ⚡ ✅ Ventanas de gadgets aisladas: sin navegación, sin ventanas emergentes, con política de contenido estricta.
3. ⚡ ✅ El marco de fotos solo lee la carpeta que tú eliges.
4. ⚡ Panel «qué sabe SurfBar de mí» con todo lo guardado.
5. ⚡ Borrar el tiempo en pantalla con un clic.
6. ⚡ Modo incógnito: no guarda historial ni uso.
7. ⚡ Ocultar el contenido del portapapeles en capturas.
8. ⚡ Bloquear SurfBar con PIN para ciertas acciones.
9. ⚡ Aviso cuando una app usa el micrófono o la cámara.
10. ⚡ Lista de sitios a los que SurfBar se conecta, con interruptor.
11. ◆ Cifrar notas y tareas en disco.
12. ◆ Copias de seguridad cifradas con contraseña.
13. ◆ Firma digital del instalador (sin aviso de SmartScreen).
14. ◆ Verificación de la firma de cada actualización.
15. ◆ Portapapeles: ignorar apps elegidas por el usuario.
16. ◆ Permisos por widget (red, archivos).
17. ◆ Auditoría de dependencias en CI.
18. ◆ Modo sin internet total.
19. ◆ Borrado seguro de temporales.
20. ◆ Detectar apps al iniciar sospechosas.
21. ⬢ Revisión de seguridad externa.
22. ⬢ Sandbox para extensiones de terceros.
23. ⬢ Política de privacidad clara en la app y el sitio.
24. ⬢ Reproducible builds (cualquiera puede comprobar el instalador).
25. ⬢ Programa de reporte de vulnerabilidades.
26. ⬢ Cifrado con Windows DPAPI.
27. ⬢ Panel de permisos de Windows (cámara, ubicación) por app.
28. ⬢ Bloqueo automático al detectar Bluetooth del teléfono lejos.
29. ⬢ Escaneo rápido con Microsoft Defender desde el dock.
30. ⬢ Contraseñas: integración con el gestor del usuario.

## 10. Personalización y temas
Que cada persona sienta que el dock es suyo.

1. ⚡ ✅ Gadgets en tres tamaños.
2. ⚡ ✅ Notas en seis colores.
3. ⚡ Fuente del dock a elegir.
4. ⚡ Grosor del borde.
5. ⚡ Sombras más o menos fuertes.
6. ⚡ Separadores con texto.
7. ⚡ Iconos monocromos.
8. ⚡ Ocultar el nombre del clima o de la canción.
9. ⚡ Formato de fecha propio.
10. ⚡ Ciudad distinta para el gadget de clima.
11. ◆ Perfiles (Trabajo, Juego, Casa) con dock y gadgets distintos.
12. ◆ Cambiar de perfil según la hora o la red Wi-Fi.
13. ◆ Temas exportables en un archivo.
14. ◆ Widgets del dock con tamaño propio.
15. ◆ Colores por widget.
16. ◆ Gadgets con estilo propio (borde, fondo, opacidad).
17. ◆ Iconos propios para apps ancladas.
18. ◆ Saludo del Inicio personalizado.
19. ◆ Sonidos propios para el pomodoro.
20. ◆ Fondos animados con colores propios.
21. ⬢ Tienda de temas de la comunidad.
22. ⬢ Editor de widgets sin código.
23. ⬢ Skins de Rainmeter compatibles.
24. ⬢ Diseños del dock completos (estilo macOS, Windows 7, Ubuntu).
25. ⬢ Sincronizar temas entre equipos.
26. ⬢ Dock que cambia de color según la app activa.
27. ⬢ Gadgets en HTML propios del usuario.
28. ⬢ Pantalla de bloqueo personalizada.
29. ⬢ Salvapantallas de SurfBar.
30. ⬢ Cursor del ratón temático.

## 11. Instalación, actualizaciones y datos
Instalar, actualizar y llevarte tus cosas sin miedo.

1. ⚡ ✅ La copia de seguridad incluye los gadgets con su posición y contenido.
2. ⚡ ✅ «Restablecer todo» también quita los gadgets.
3. ⚡ Notas de la versión dentro de la app con imágenes.
4. ⚡ Elegir canal: estable o pruebas.
5. ⚡ Recordar «no actualizar ahora» por una semana.
6. ⚡ Actualizar al cerrar SurfBar.
7. ⚡ Copia automática diaria (últimos 7 días).
8. ⚡ Restaurar desde una copia automática.
9. ⚡ Exportar notas y tareas a Markdown.
10. ⚡ Importar tareas desde un archivo de texto.
11. ◆ Instalador con elección de opciones (fondo animado, ocultar barra).
12. ◆ Instalación desde winget y Microsoft Store.
13. ◆ Asistente de bienvenida con gadgets recomendados.
14. ◆ Migrar desde otras barras (Seelen, Nexus) importando apps.
15. ◆ Volver a la versión anterior con un clic.
16. ◆ Sincronizar ajustes en OneDrive.
17. ◆ Desinstalador que pregunta si guardar los datos.
18. ◆ Versión portable con datos junto al ejecutable.
19. ◆ Actualizar en segundo plano sin cerrar.
20. ◆ Verificar integridad de archivos al arrancar.
21. ⬢ Cuenta SurfBar opcional para sincronizar todo.
22. ⬢ Instalación para todos los usuarios del equipo.
23. ⬢ Paquete MSIX para empresas.
24. ⬢ Despliegue con Intune.
25. ⬢ Historial de versiones con diferencias.
26. ⬢ Copia en la nube cifrada.
27. ⬢ Migración entre equipos con código QR.
28. ⬢ Actualizaciones por partes (solo lo que cambió).
29. ⬢ Firma con certificado EV.
30. ⬢ Modo demo en el sitio idéntico a la app.

## 12. Ayuda, comunidad y extensiones
Lo último en importancia, pero lo que hace crecer a SurfBar a largo plazo.

1. ⚡ Recorrido guiado la primera vez.
2. ⚡ Consejo del día en el Inicio.
3. ⚡ Botón «Enviar comentario».
4. ⚡ Página de preguntas frecuentes.
5. ⚡ Video corto de cada función nueva.
6. ⚡ Ejemplos que se pueden copiar en la ayuda.
7. ⚡ Lista pública de ideas votables.
8. ⚡ Página de estado de SurfBar.
9. ⚡ Notas de la versión en el sitio.
10. ⚡ Cuenta en redes con trucos.
11. ◆ Foro o Discord de la comunidad.
12. ◆ Documentación para crear widgets.
13. ◆ Galería de configuraciones de usuarios.
14. ◆ Programa beta con encuestas.
15. ◆ Traducciones hechas por la comunidad.
16. ◆ Retos semanales de productividad.
17. ◆ Insignias por usar funciones.
18. ◆ Sitio con comparativa frente a otras barras.
19. ◆ Plantillas de escritorio compartibles.
20. ◆ Soporte por chat.
21. ⬢ API de extensiones para widgets, gadgets y comandos.
22. ⬢ Tienda de extensiones con reseñas.
23. ⬢ SDK con plantilla y pruebas.
24. ⬢ Extensiones de pago para creadores.
25. ⬢ Integración con Claude para crear widgets hablando.
26. ⬢ Programa de embajadores.
27. ⬢ Versión para escuelas.
28. ⬢ Versión para empresas con soporte.
29. ⬢ Código abierto del núcleo.
30. ⬢ SurfBar para macOS y Linux.

---

## Ideas de otras barras (revisadas para 1.14)

Revisé glass-dock (Nixouuu), Familiar (familiardesktop.com), Norbanner (NobodyNot543), Lucent (Ayoub-Yone) y Serpantinum (ilyamiro). SurfBar ya tenía la mayoría de lo que ofrecen (dock de vidrio, gadgets, visualizador, reproductor, brillo y volumen, buscador con comandos, actualizaciones propias). Lo que faltaba:

✅ Hechas en 3.3: vista previa de ventanas, estilos de icono y categorías en la búsqueda (Yadokari); centro de control, calculadora y ajustes del vidrio (Glass Dock de @glassdock); ecualizador, casetera y escenas nuevas del visualizador (Familiar).
✅ Hechas en 3.0: el estante (Lucent), archivos recientes (Lucent) y la pantalla con reloj grande por inactividad, sin bloquear (Serpantinum).
✅ Hechas en 1.14: uso de Claude Code (Norbanner, Lucent), la app con más memoria (Lucent), temas de escritorio (Norbanner, Serpantinum), buscar en Ajustes con Ctrl+K (Norbanner) y `SurfBar.exe --run` (Norbanner).
✅ Ya hechas en 1.13: perfiles (Norbanner), la rueda sobre la barra (glass-dock) y la red de seguridad si SurfBar se cierra de golpe (Norbanner).

Pendientes, con su origen:
1. ⚡ Aviso en pantalla (OSD) al cambiar volumen o brillo, centrado y breve (Norbanner).
2. ⚡ Widget de distribución del teclado (ES/EN) con clic para cambiarla (Lucent).
3. ⚡ Modo comando con `>` en la búsqueda: solo acciones, sin apps ni archivos (Norbanner).
4. ◆ Temperatura y uso de la GPU (Lucent). Necesita leer sensores desde el ayudante de Windows.
7. ◆ Widget de escritorios virtuales con cambio de un clic (Lucent).
8. ◆ Reproductor flotante: separar el widget de música en una ventanita (Lucent).
9. ◆ Centro de notificaciones propio con historial (Serpantinum).
10. ◆ Herramienta de captura con recorte y anotaciones (Serpantinum).
11. ◆ Panel que aparece al pasar el ratón por el borde, con todo de un vistazo (Norbanner).
12. ◆ Variantes del color de acento a partir del fondo, al estilo Material You (Norbanner).
13. ◆ Gadgets apilables: varios en el mismo sitio, cambiando con la rueda (Familiar).
14. ◆ Arrastre con Mayús/Ctrl para alinear gadgets (Familiar).
15. ⬢ Letra de la canción sincronizada (Norbanner). Necesita un servicio de letras con licencia.
16. ⬢ Animación al minimizar ventanas hacia su icono (Lucent).
18. ⚡ Publicar la huella SHA-256 de cada instalador junto a la descarga (Lucent).

---

## Ronda 3.5: 15 ideas puntuadas

Todas aprovechan algo que SurfBar ya tiene. Uso, esfuerzo y riesgo van de 1 a 5. Puntaje = uso × 2 − esfuerzo − riesgo.

| # | Idea | Se apoya en | Uso | Esfuerzo | Riesgo | Puntaje | Estado |
|--:|------|-------------|--:|--:|--:|--:|--------|
| 1 | Soltar archivos sobre un icono del dock y abrirlos con esa app | Apps ancladas | 5 | 2 | 1 | 7 | ✅ 3.5 |
| 2 | Panel con lo último de Descargas y Escritorio | Archivos | 5 | 2 | 1 | 7 | ✅ 3.5 |
| 3 | Aviso cuando termina una descarga, con Abrir y Mostrar | Avisos, Archivos | 5 | 2 | 2 | 6 | ✅ 3.5 |
| 4 | Repisa en el dock: junta archivos de varias carpetas y llévalos juntos | Repisa de Archivos | 4 | 2 | 1 | 5 | ✅ 3.5 |
| 5 | Progreso de copias de Archivos sobre su icono del dock | Copias con pausa | 4 | 2 | 1 | 5 | Siguiente |
| 6 | Buscar texto dentro de capturas guardadas | Captura, búsqueda | 4 | 3 | 2 | 3 | Pendiente |
| 7 | Reabrir la última ventana que cerraste | Vista previa de ventanas | 4 | 3 | 2 | 3 | Pendiente |
| 8 | Sesión de enfoque: temporizador, silencio y ventanas del trabajo con un clic | Enfoque, escenas, sonido | 3 | 2 | 1 | 3 | Pendiente |
| 9 | Copiar texto de cualquier parte de la pantalla | Captura | 4 | 3 | 2 | 3 | Pendiente |
| 10 | Volumen de cada app con la rueda sobre su icono | Mezclador | 3 | 2 | 1 | 3 | Pendiente |
| 11 | Informe semanal de tu PC, solo con datos medidos | Optimizar, tiempo en pantalla | 3 | 3 | 1 | 2 | Pendiente |
| 12 | Crear 7z y TAR desde Archivos (hoy, en «Más opciones de Windows») | Comprimir en ZIP | 2 | 2 | 1 | 1 | Pendiente |
| 13 | Acomodo de ventanas automático al conectar un monitor | Escenas | 3 | 3 | 3 | 0 | Pendiente |
| 14 | Arrastrar con el botón derecho en Archivos: mover, copiar o crear acceso | Archivos | 2 | 3 | 1 | 0 | Pendiente |
| 15 | Contadores de mensajes sin leer en los iconos | Notificaciones de Windows | 4 | 4 | 4 | 0 | Pendiente: Windows no da ese dato a otras apps de forma confiable |

---

## Ronda 9.1: 80 funciones

38 frases, 6 trucos, 33 ajustes y 3 herramientas. Todas están hechas. La lista vive en `app/src/renderer/extras.js`: la Ayuda, Ajustes y las pruebas se arman con ella.

| # | Función | Qué hace |
|--:|---------|----------|
| 1 | «morse hola» | A morse y de vuelta |
| 2 | «deletrea Ana» | Alfabeto de radio, para dictar por teléfono |
| 3 | «1250.50 pesos en letras» | Cantidades con palabras, también para cheques |
| 4 | «json» | Ordena y revisa un JSON |
| 5 | «limpia texto copiado» | Quita formato raro y espacios de más |
| 6 | «extrae correos» | También enlaces y teléfonos |
| 7 | «ordena lista» | De la A a la Z; «quita repetidos» deja uno de cada |
| 8 | «500 más iva» | 16 %, o el que digas: «500 más iva 8%» |
| 9 | «cuenta 900 entre 4 propina 15%» | Cuánto pone cada quien |
| 10 | «gasolina 300 km 12 km/l 24» | Litros y costo de un viaje |
| 11 | «si 3 son 45 cuánto son 7» | Regla de tres |
| 12 | «proporción 1920x1080» | Y el alto que toca: «proporción 1920x1080 a 1280» |
| 13 | «contraste #ffffff #777777» | Si se lee bien, según WCAG |
| 14 | «descargar 50 gb a 100 mbps» | Cuánto tarda |
| 15 | «2d6+3» | Dados de rol |
| 16 | «equipos 2: Ana, Luis, Eva, Leo» | Reparte nombres en equipos parejos |
| 17 | «frase segura» | Contraseña de palabras, fácil de recordar |
| 18 | «pin 6» | De 4 a 12 números |
| 19 | «qué tan segura es Verano2026» | Qué tan segura es una contraseña. No sale de tu PC ni se guarda |
| 20 | «despertar a las 7» | A qué hora dormir para completar ciclos |
| 21 | «luna» | Fase de hoy |
| 22 | «día del año» | Cuánto va del año y qué semana es |
| 23 | «qué día cae 14/02/2027» | El día de la semana de una fecha |
| 24 | «próximo festivo» | Días de descanso obligatorio en México |
| 25 | «5pm de madrid en tokio» | Una hora de una ciudad en otra, o en la tuya |
| 26 | «qr https://ejemplo.com» | Cualquier texto. Tu wifi: «qr wifi Mi Red \| clave» |
| 27 | «di buenos días» | Lo lee en voz alta |
| 28 | «respirar» | Un minuto de respiración guiada |
| 29 | «avísame en 20 min sacar la ropa» | O «avísame a las 5pm…». Sigue ahí si reinicias |
| 30 | «diario hoy salió bien» | Agrega un renglón con fecha a tus notas |
| 31 | «exportar tareas» | Copia en Markdown: tareas, notas o todo |
| 32 | «cronometra logo» | Mide el tiempo de un proyecto; «para cronómetro» lo cierra |
| 33 | «horas» | Tiempo por proyecto en los últimos 7 días |
| 34 | «deshacer ajuste» | Regresa el último ajuste que cambiaste |
| 35 | «apagar en 30 min» | También reiniciar o suspender. «cancelar apagado» lo detiene |
| 36 | «despierta 2 horas» | La pantalla no se apaga en ese tiempo |
| 37 | «modo presentación» | Pantalla encendida, sin gadgets y en silencio |
| 38 | «código de tema» | Copia tu aspecto para compartirlo; pega uno aquí para usarlo |
| 39 | «tasa = 16*2» | Guarda un número con nombre y úsalo: «tasa*3» |
| 40 | «ans*2» | Sigue la cuenta con el último resultado que copiaste |
| 41 | «ponlo rosa; dock arriba» | Varias cosas a la vez, separadas con ; |
| 42 | «!!» | Repite lo último que pediste |
| 43 | «> ajustes» | Solo acciones, sin apps ni archivos |
| 44 | «alias trabajo = ponlo azul; modo oscuro» | Tu propia palabra para lo que quieras |
| 45 | Ajuste: Claro de día, oscuro de noche | Claro de 7 a 19 h. Si eliges un tema a mano, se apaga |
| 46 | Ajuste: Un color distinto cada día | Doce tonos que se turnan. Si eliges un color a mano, se apaga |
| 47 | Ajuste: Separación del borde | Cuánto flota la barra sobre el borde de la pantalla |
| 48 | Ajuste: Fondo de la barra | Apagado, solo se ven tus iconos y widgets |
| 49 | Ajuste: Letra | En la barra y los paneles |
| 50 | Ajuste: Atenuar cuando no la usas | Se aclara al acercar el ratón |
| 51 | Ajuste: Espera antes de ocultarse | Cuando la barra se oculta sola |
| 52 | Ajuste: Espacio entre apps | Iconos |
| 53 | Ajuste: Forma de los iconos | Pone a todos sobre la misma ficha |
| 54 | Ajuste: Iconos en gris | Recuperan su color al pasar el ratón y mientras la app está al frente |
| 55 | Ajuste: Marca de app abierta | Iconos |
| 56 | Ajuste: Alcance de la lupa | Cuántos vecinos crecen con el icono |
| 57 | Ajuste: Rebote al abrir una app | Iconos |
| 58 | Ajuste: Fecha en la barra | Reloj |
| 59 | Ajuste: La hora con palabras | «diez y cuarto» en vez de 10:15 |
| 60 | Ajuste: La semana empieza en | Calendario |
| 61 | Ajuste: Número de semana | Al lado de cada semana del calendario |
| 62 | Ajuste: Rueda sobre la barra | Con Ctrl siempre cambia el brillo |
| 63 | Ajuste: Rueda sobre una app | «Su volumen» sube o baja solo esa app |
| 64 | Ajuste: Clic con la rueda en una app | Ratón en la barra |
| 65 | Ajuste: Doble clic en un hueco de la barra | Ratón en la barra |
| 66 | Ajuste: Cuánto duran los avisos | Cómo avisa |
| 67 | Ajuste: Destello al avisar | Un borde de luz en la barra, por si no oyes el sonido |
| 68 | Ajuste: Leer los avisos en voz alta | Con la voz en español de Windows |
| 69 | Ajuste: Horas de silencio | Sin sonidos, voz, destellos ni avisos de Windows. Los de la barra se siguen viendo |
| 70 | Ajuste: Avisar de la batería | Al 20 % para conectarla; al 80 % para desconectarla y cuidarla |
| 71 | Ajuste: Modo privado | Mientras está encendido no se guardan búsquedas, apps que abres, portapapeles ni tiempo en pantalla |
| 72 | Ajuste: Medir el tiempo en pantalla | Se queda en esta PC, 31 días |
| 73 | Ajuste: Sin internet | SurfBar no se conecta a nada: sin clima, divisas, Liquid ni actualizaciones. Tus otras apps siguen igual |
| 74 | Ajuste: Copia diaria | Guarda en esta PC las últimas 7 |
| 75 | Ajuste: Foco del teclado más visible | Un borde grueso en lo que tienes elegido |
| 76 | Ajuste: Texto más legible | Letra más gruesa y con más aire |
| 77 | Ajuste: Colores para daltonismo | Bien, cuidado y mal se ven azul, amarillo y naranja |
| 78 | Rutinas | Una frase a una hora o cuando pasa algo |
| 79 | Lo que SurfBar sabe de ti | Qué guarda, qué sitios contactó y cómo borrarlo |
| 80 | Pausar actualizaciones | No avisa durante una semana |

La idea 10 de la ronda 3.5 (volumen de cada app con la rueda) quedó hecha aquí.
