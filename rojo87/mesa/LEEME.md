# Rojo 87 · fase 0 (mesa)

Lo que el plan Carta y el plan Servicio entregan **hoy**, sin servidor:

| Página | Para qué |
|---|---|
| `mesa/?r=<local>&m=<mesa>` | Carta de la mesa, pedido y Luz Roja (llamar, la cuenta con forma de pago, otra ronda). Cada aviso llega al WhatsApp del local con el número de mesa. |
| `mesa/?r=<local>` | Carta para llevar: el pedido pide el nombre del cliente. |
| `mesa/?r=<local>&v=reservar` | Reserva por WhatsApp (nombre, personas, fecha, hora). |
| `mesa/qr.html?r=<local>` | Tarjetas de mesa con QR para imprimir, cuatro por hoja carta. |

Todas son `noindex`. Español e inglés.

## Alta de un local

1. Copia `locales/demo.json` a `locales/<local>.json` (minúsculas y guiones) y quita `"ejemplo": true`.
2. Llena `nombre`, `whatsapp` (número que recibe pedidos y Luz Roja, con 52 adelante; idealmente el celular de la barra o del capitán), `whatsappReservas` (si es otro), `mesas` y `pagos` (`efectivo`, `tarjeta`, `transferencia`).
3. Captura la carta **real** (regla LKM’r: solo lo que aparece en su carta o en sus fotos). `foto` es opcional y debe ser foto real del platillo; `agotado: true` lo apaga.
4. Prueba en un celular: un pedido, Llamar, La cuenta y una reserva tienen que llegar al WhatsApp del local.
5. Opcional: `tema` (colores de la marca del local: `rojo`, `rojo-2`, `ink`, `ink-2`, `hueso`, `hueso-2`, `gris`, en hex) y `aviso` (`{"es":…,"en":…}`, texto de la franja mientras sea vista previa con `ejemplo: true`).
6. Imprime `qr.html?r=<local>` y escanea una tarjeta impresa antes de entregarlas.

## Límites honestos (díselos al dueño)

- Los avisos llegan como mensajes de WhatsApp: el cliente tiene que tocar «Enviar». No hay pantalla de cocina ni mapa del salón todavía (fase 1, en desarrollo).
- Agotados y cambios de precio los hace LKM’r cuando el dueño los manda por WhatsApp; el dueño aún no los edita solo.
- «Otra ronda» repite el último pedido enviado desde ese celular.
