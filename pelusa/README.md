# Pelusa

Mascota virtual para el celular. Vive en el navegador (localStorage): sin base de datos, sin cuentas y sin compilación.

- `index.html` sitio, `adoptar.html` adopción, `guia.html` guía de cuidados, `app/` la app instalable (PWA).
- `assets/js/`
  - `genes.js` aspecto, carácter e idioma a partir del código de etiqueta. Cambiar pesos o el orden de las listas cambia a las pelusas ya adoptadas.
  - `vida.js` motor de vida (funciones puras): necesidades, hilo, vínculo, idioma, carta y `simular()`, que alimenta el sitio y la guía.
  - `criatura.js` pelaje y cara en canvas. `sonido.js` voz sintetizada. `contexto.js` lugar, clima, batería, hora, movimiento y ruido.
  - `guardado.js` guardar, limpiar datos importados, copias y enlaces de visita. `app.js`, `juegos.js`, `adoptar.js`, `sitio.js` pantallas.
- Vida: nace con 30 días de hilo; cada día repone de 0 a 1 según su bienestar (`CURVA`). Mínimo 30 días, máximo 365.
- Servicios externos: Open-Meteo (clima, solo con permiso, coordenadas a un decimal) y Google Fonts. Open-Meteo es gratis para uso no comercial: si Pelusa se cobra algún día, hay que contratar su plan.

Local: `python -m http.server 5179` en la raíz del repo y abrir `/pelusa/`. En localhost, `?salto=20` adelanta 20 días y `__pelusa.salta(5)` avanza desde la consola.
Pruebas: `npm test`. Al publicar cambios, subir `VERSION` en `sw.js`.
