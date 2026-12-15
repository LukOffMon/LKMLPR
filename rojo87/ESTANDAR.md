# Estándar Rojo 87 para desarrollo web

> **Regla:** todo sitio, menú digital o propuesta que se haga para un restaurante, bar o café usa **todas las disposiciones de Rojo 87**, completas. Nunca una pieza suelta. Si una luz no aplica al lugar, se dice por qué en la propuesta; no se omite en silencio.

Esto aplica a cualquier copia de este repositorio y a cualquier persona o agente (Claude incluido) que trabaje en él.

## Las disposiciones (checklist obligatorio)

| # | Disposición | Dónde vive | Hecho cuando |
|---|---|---|---|
| 1 | **Carta** real del local | `mesa/locales/<local>.json` | Todos los platillos de su carta pública, con precio. Nada inventado: lo que no tiene precio publicado se captura en el alta. `tema` con los colores del local y `aviso` mientras sea vista previa (`ejemplo: true`). |
| 2 | **Comanda**: pedido desde la mesa y para llevar | `mesa/?r=<local>&m=<n>` · `mesa/?r=<local>` | Un pedido de prueba se arma con número de mesa (o nombre) y nota. |
| 3 | **Luz Roja**: Llamar, La cuenta (con forma de pago), Otra ronda | `mesa/?r=<local>&m=<n>` | Los tres botones funcionan en la mesa de demo. |
| 4 | **Agenda**: reserva directa | `mesa/?r=<local>&v=reservar` | El formulario arma el mensaje de reserva. |
| 5 | **Regreso**: lealtad | `lealtad/` (alta en `lealtad/panel.html?lugar=<Nombre>&giro=<giro>`) | La propuesta incluye la tarjeta de lealtad y una recompensa sugerida con un platillo real del local. |
| 6 | **Sitio propio** (maqueta) | `propuestas/<local>/sitio.html` | Franja fija «maqueta de propuesta · no es el sitio oficial», `noindex`, botones a Carta, Reservar y Para llevar. |
| 7 | **Propuesta** | `propuestas/<local>/index.html` | Diagnóstico con datos públicos verificables, demo en un celular con la carta real (iframe a `mesa/`), las 5 luces con su estado honesto, calculadora con supuestos que el dueño mueve, imprimibles, precio y siguientes pasos. |
| 8 | **Imprimibles** + PDF | `propuestas/<local>/imprimibles.html` → `<local>-imprimibles.pdf` y `<local>-tarjetas-<N>-mesas.pdf` | Propuesta en una hoja, tarjetas de mesa con QR, cartel «Toca la luz», stickers de puerta (para llevar y reservar), tarjeta de celebración y carta de mostrador generada desde el mismo JSON. Ninguna hoja se desborda de carta (216 × 279 mm). |
| 9 | **Mensajes** | `propuestas/<local>/MENSAJE.md` | Primer mensaje sin enlaces; segundo con enlace y QR solo si respondieron; notas de visita (hora valle, qué pedir). |

## Reglas de forma

- **Honestidad**: solo se promete lo que está en «Funciona hoy» (`PLAN_MAESTRO.md` §11). Lo demás se marca *en desarrollo*.
- **Marca ajena**: nunca se usa el logo del local ni se publica como si fuera su sitio. Todo va `noindex` y con aviso de propuesta. Fotos: solo reales y con permiso, en el alta; mientras tanto, tipografía e ilustración propia.
- **Identidad Rojo 87**: rojo `#E10600`, negro `#0B0B0B`, hueso `#EFE9DF`; Anton + Instrument Serif + Inter; grano, brasas/luz y entrada animada con `prefers-reduced-motion` respetado.
- **Precio**: primer mes $20 MXN / $1 USD; después el plan de su receta (`app.js` → `PRICES`). 0 % de comisión. WhatsApp de ventas 449 209 4034.
- **Fuentes**: al pie de la propuesta, qué se consultó y cuándo.

## Cómo empezar una nueva

1. Copia `propuestas/monosanto/` a `propuestas/<local>/` (es la plantilla de referencia).
2. Crea `mesa/locales/<local>.json` (ver `mesa/LEEME.md`).
3. Cambia textos, datos y QR; genera los PDF con Edge o Chrome headless:
   `msedge --headless=new --no-pdf-header-footer --virtual-time-budget=8000 --print-to-pdf=<salida>.pdf http://localhost:8000/rojo87/propuestas/<local>/imprimibles.html`
4. Revisa el checklist de arriba completo antes de publicar.
