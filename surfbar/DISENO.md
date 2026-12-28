# SurfBar: sistema visual «Marea»

Un solo sistema para el dock, los paneles, la barra superior, las vistas de pantalla completa, los gadgets y Archivos. Los valores viven en [`app/src/renderer/tokens.css`](app/src/renderer/tokens.css).

## La idea
La profundidad es tono, no líneas. Cada superficie lleva un poco de tu color de acento, así que al cambiarlo cambia toda la app.

| Nombre | Para qué | Dónde |
|--------|----------|-------|
| `--sheet` | Lo que lees | Fondo de paneles y ventanas |
| `--well` | Donde escribes o eliges | Campos, controles segmentados, barra lateral |
| `--raise` | Lo que se puede presionar | Botones y fichas |
| `--active`, `--mark` | Lo que está encendido o elegido | Interruptores, pestaña y fila elegida |
| `--primary` | La acción principal, una por vista | «Limpiar», «Guardar» |

## Por qué esta dirección
Se compararon tres con capturas: **A, Pizarra** (grises neutros), **B, Marea** y **C, Cartel** (bloques grandes de acento).

| Criterio | A | B | C |
|----------|---|---|---|
| Se lee con texto al 130 % y en alto contraste | Sí | Sí | A medias |
| Respeta acento, radio, opacidad y tema de cada quien | A medias: el acento casi no se nota | Sí | No: algunos acentos chocan |
| Tranquila en la orilla de la vista, todo el día | Sí | Sí | No |
| Igual en dock, barra, vistas, gadgets y Archivos | Sí | Sí | A medias |
| Costo para la tarjeta gráfica | Bajo | Bajo | Bajo |
| Se reconoce como SurfBar | No | Sí | Sí |

## Reglas
- **Sin bordes,** salvo en alto contraste, donde `--rule` los devuelve. Nunca una caja dentro de otra.
- **El acento significa algo:** encendido, elegido o acción principal. No decora.
- **Texto:** 12 px como mínimo, títulos de panel de 20 px, sin mayúsculas sostenidas.
- **Radios:** `--pr` para la ventana, `--rm` para lo de adentro y `--rc` para controles. Siguen tu ajuste de esquinas.
- **Iconos** de línea de `icons.js`. Nunca caracteres sueltos como ✓ o ×.
- **Alto contraste:** fondos sólidos y líneas visibles.

## Movimiento
- Solo `transform` y `opacity`. De 120 a 250 ms. Siempre se puede interrumpir.
- Cada movimiento explica algo: de dónde sale un panel, hacia dónde entras en una carpeta, qué icono se movió.
- En reposo no se mueve nada, salvo el fondo animado que tú enciendas.
- Con «Reducir movimiento», los cambios son inmediatos.

## Fondos animados
Cada escena usa los cuadros por segundo y la resolución que necesita, en la tabla `COST` de `wallpaper.js`. Lo que no cambia se dibuja una vez y se guarda. Se detienen cuando no se ven.
