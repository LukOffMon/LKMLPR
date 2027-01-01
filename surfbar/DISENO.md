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
- **Alto contraste:** nunca negro plano. Conserva el tono del acento, sube la opacidad del dock a 80 % o más, usa texto blanco y líneas visibles.
- **Vidrio:** el fondo de pantalla se desenfoca una sola vez y se guarda como imagen (`softWall` en `app.js`). Lo usan el dock y los paneles oscuros. Nunca `blur()` en vivo.
- **Borde líquido:** se calcula una vez por tamaño y fondo en un lienzo (`paintLens`), nunca por cuadro.
- **Otros programas:** SurfBar usa solo funciones públicas de Windows. No inyecta código, y lo que cambia en otras ventanas vuelve a la normalidad al cerrar.
- **Ajustes:** cada fila tiene una sección y un grupo del menú. Un ajuste nuevo se declara una vez en `extras.js`: de ahí salen su fila, su búsqueda, su valor de fábrica y su prueba.

## Aspecto y lectura
- En **Barra**, la muestra queda a la vista al recorrer los ajustes. Usa el tamaño, las esquinas, el color, la textura, el vidrio y los estilos de icono del dock. La escena es ilustrativa, queda fuera del recorrido del teclado y del lector de pantalla y no se anima.
- **Bahía, Arena y Abisal** combinan ajustes existentes. Cada estilo se deshace con un solo «Deshacer» o Ctrl+Z. Una flecha devuelve solo su ajuste al valor de fábrica. Solo se agrupan los cambios seguidos de un mismo deslizador o selector de color.
- Cada muestra visual lleva nombre y estado. Usa las flechas para moverte entre opciones y Enter o Espacio para elegir. Los enlaces de sección llevan el foco al título. Ctrl+K encuentra los ajustes aunque estén fuera de la vista.
- Las filas usan `--panel-row`, los controles `--target`, los espacios `--space` y los márgenes `--inset`. Archivos calcula por separado la altura de sus filas según la vista y el tamaño de icono.
- Busca un contraste mínimo de 4.5 a 1 para texto y etiquetas. Usa `--mark` para texto destacado y `--primary` con texto blanco. Reserva las líneas para el alto contraste y el foco.
- Con poco espacio, las opciones pasan debajo del nombre. El índice, los enlaces y el contenido se desplazan por separado. Prueba con texto al 130 %, en horizontal y vertical, con la barra en cada borde. Al ubicar menús, convierte las coordenadas de pantalla a la escala del menú una sola vez.

## Movimiento
- Solo `transform` y `opacity`. Siempre se puede interrumpir.
- Dos resortes en `tokens.css`: `--soft` para superficies (paneles, dock, menús) y `--spring` para piezas pequeñas (interruptores, iconos). Lo que se va, se va más rápido de lo que llegó.
- La magnificación persigue al ratón cuadro por cuadro en un solo ciclo, que se detiene al llegar.
- Se mide el **cuadro más lento** de cada acción, no el promedio: un promedio de tres segundos esconde el tirón que sí se siente.
- Cada movimiento explica algo: de dónde sale un panel, hacia dónde entras en una carpeta, qué icono se movió.
- En reposo no se mueve nada, salvo el fondo animado que tú enciendas.
- Con «Reducir movimiento», los cambios son inmediatos.

## Fondos animados
Cada escena usa los cuadros por segundo y la resolución que necesita, en la tabla `COST` de `wallpaper.js`. Lo que no cambia se dibuja una vez y se guarda. Se detienen cuando no se ven.
