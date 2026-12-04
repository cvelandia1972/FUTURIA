# Modelos base de la Isla 01 en Blender

`crear_modelos_isla01.py` crea las 9 piezas de prioridad 1 de la ficha de modelos
(tanque, árboles, tocón, planta desalinizadora, casas, hotel y campo de cultivo)
con sus estados, la paleta y los materiales, y las exporta como `.glb`.

Son **mallas base**: la escala, el origen, los nombres, los estados y los materiales
ya están bien; la forma es sencilla a propósito para que el diseñador le dé el acabado.

## Cómo correrlo

Requiere **Blender 4.2 o más nuevo** (probado con Blender 5.2).

### En Windows (recomendado): doble clic en `correr_en_windows.bat`

1. Dejar `correr_en_windows.bat` y `crear_modelos_isla01.py` en la misma carpeta.
2. Doble clic en `correr_en_windows.bat`. Busca Blender en `C:\Program Files\Blender Foundation`,
   crea los modelos **sin abrir la ventana de Blender** y al final abre la carpeta `isla01_modelos`.
3. Si Blender está instalado en otra ruta, abrir el `.bat` con el Bloc de notas y escribir la ruta
   en la línea `set "BLENDER=..."`.

Correr sin ventana evita un cierre de Blender que viene del controlador de video
(en algunos equipos con tarjeta AMD Blender se cierra con el error `amdvlk64.dll`).

### Desde la ventana de Blender

1. **Archivo > Nuevo > General** (empezar con un archivo vacío).
2. Pestaña **Scripting** > menú **Texto > Abrir** > elegir `crear_modelos_isla01.py`.
   No copiar y pegar el código: si se corta, aparece un error de sintaxis.
3. **Run Script** (▶). El avance se ve en **Ventana > Consola del sistema**.
   Los archivos quedan en la carpeta `isla01_modelos` junto al script.

Si Blender se cierra con una tarjeta AMD, otra salida es cambiar el motor gráfico:
**Editar > Preferencias > Sistema > Backend > OpenGL**, reiniciar Blender y volver a intentarlo.

Si una pieza falla, el script sigue con las demás y lo anota en `reporte.txt`.

### Desde la terminal

```bash
blender --background --python crear_modelos_isla01.py
blender --background --python crear_modelos_isla01.py -- --salida /ruta/a/carpeta
```

## Qué produce

| Archivo | Para qué |
| --- | --- |
| `glb/<pieza>.glb` | Lo que usa el juego |
| `blend/<pieza>.blend` | Fuente editable de cada pieza |
| `paleta.png` | Paleta compartida (256 × 256 px) |
| `reporte.txt` | Triángulos de cada pieza frente al máximo de la ficha |

## Reglas para el acabado artístico

1. Abrir `blend/<pieza>.blend` y mejorar la forma dentro de cada grupo `estado_<nombre>`.
   En Blender solo se ve el primer estado; los demás se muestran con el ojo del panel Outliner.
2. No cambiar nombres de archivo, de grupos `estado_…`, ni de los materiales
   `paleta`, `emisivo`, `agua` y `vidrio`. El juego los busca por nombre.
3. Para dar color, mover las caras (UV) al cuadro de `paleta.png` que corresponda.
   Si hace falta un color nuevo, agregarlo en una celda libre de la paleta.
4. En el tanque, `nivel_agua` debe seguir midiendo 1 m de alto con origen en su base:
   el juego lo estira para mostrar el nivel.
5. Exportar con **Archivo > Exportar > glTF 2.0**, formato **glTF Binary (.glb)**,
   con "+Y Up" activado (viene así por defecto) y "Apply Modifiers".
6. Revisar el archivo en https://gltf.report antes de entregarlo.
