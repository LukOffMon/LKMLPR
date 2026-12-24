# Canica

Bicho de dos ojos a pantalla completa para el celular. Sin servidor, cuentas ni compilación; proyecto aparte de `pelusa/`.

`assets/`: `ojos.js` 480 pares (20 formas × 24 colores; no cambiar el orden), `cerebro.js` emociones y mañas, `sentidos.js` movimiento, micrófono, temperatura y batería, `camara.js` + `manos.js` cara y gestos (MediaPipe desde CDN, el video no sale del teléfono), `trino.js` intercambio entre teléfonos por sonido, `app.js` pantalla.

Local: `python -m http.server 5179` en la raíz y abrir `/canica/`. Pruebas: `npm test`. Al publicar, subir `VERSION` en `sw.js`.
