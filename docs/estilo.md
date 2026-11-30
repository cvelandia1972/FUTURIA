# Guía de estilo inicial (para el artista y el modelador)

Dirección elegida: **diorama 3D isométrico**, luminoso y detallado, con interfaz moderna en paneles oscuros translúcidos. Estilo propio: las imágenes de referencia del documento original sirven solo como ambiente, no se copian juegos comerciales.

## Paleta

| Uso | Color |
|---|---|
| Mar profundo / poco profundo | `#1d6f86` / `#58c7c2` |
| Arena | `#ead9a6` |
| Pasto sano / seco | `#6dbb4f` / `#c9b26a` |
| Suelo de bosque | `#3f8a3c` |
| Roca | `#8d8a83` |
| Fachadas | pasteles: `#f4e9d8`, `#f7d6b0`, `#bfe3e0`, `#f2c6c2`, `#fff4c9` |
| Techos | terracota `#c4613f`, azul `#3f7fa8`, ocre `#d1813e` |
| Interfaz: fondo / acento / alerta / peligro | `rgba(12,26,38,0.78)` / `#2fd3c0` / `#ffb547` / `#ff6b6b` |

## Luz y cámara

- Sol cálido desde el noroeste, sombras suaves, cielo turquesa claro.
- Cámara ortográfica isométrica (sin perspectiva), giro limitado, zoom.
- La isla se presenta como un diorama: un bloque con corte de tierra y agua visibles en los lados.

## Kit de piezas que se necesita (glTF, poca geometría)

Cada pieza necesita **estados**, porque los números se tienen que ver:

| Pieza | Estados |
|---|---|
| Árboles (pino, frondoso, palma) | sano, seco, quemado, tocón |
| Casas (3 o 4 tamaños) | habitada, abandonada |
| Hotel de playa (2 tamaños) | en construcción, abierto |
| Planta desalinizadora | construyéndose, operando |
| Molino de viento y panel solar | — |
| Barcos (pesca, velero, crucero) | — |
| Campos de cultivo | verde, amarillo, seco |
| Lago | lleno, medio, seco con barro |

Escala: 1 unidad = 1 metro aproximadamente en edificios (una casa mide unos 2 de ancho). Origen de cada pieza en la base, centrado.

## Efectos que reaccionan a la simulación

Están definidos en `src/sim/isla01.ts`, sección `visuals`. Al agregar piezas nuevas, se conectan a uno de esos canales.
