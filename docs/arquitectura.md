# Arquitectura del piloto

## Tres capas separadas

```
  Simulación (src/sim)  ──►  Estado visual (0 a 1 por canal)  ──►  Render (src/render)
        ▲                                                              
        └──────────── Interfaz (src/ui): políticas, eventos, versiones
```

1. **Simulación** (`src/sim`). TypeScript puro, sin navegador ni Three.js. Un modelo de System Dynamics con paso mensual: población, bosque, acuífero, plantas desalinizadoras, energía limpia instalada, contaminación, turismo, presupuesto, empleo y bienestar. El estado es un objeto de números: se puede copiar (versiones del mundo), guardar o enviar por red.
2. **Puente visual** (`src/sim/visuals.ts` y la sección `visuals` de `isla01.ts`). Dice qué variable mueve qué efecto en pantalla, por ejemplo `bosque → cantidad de árboles` o `contaminación → bruma`. Es la sección nueva del esquema de mundos propuesta en la auditoría. El render solo recibe estos canales, nunca las ecuaciones.
3. **Render** (`src/render`). Three.js con cámara ortográfica isométrica. Las piezas (árboles, casas, hoteles, barcos, plantas, molinos) son geometría provisional generada por código; el kit final lo hará el modelador en glTF.

4. **Vida** (`src/sim/life.ts`, `src/sim/dilemmas.ts`). Habitantes con rutina y necesidades, y dilemas. Es lógica pura como la simulación: recibe un mapa de lugares que arma el render (`src/render/town-life.ts`). La vida refleja el modelo (cuántos trabajan en cada oficio, cómo se sienten) pero no altera sus ecuaciones; solo los dilemas cambian el estado o las condiciones, igual que lo haría quien juega.

## Por qué así

- **El World Compiler podrá producir mundos nuevos** escribiendo especificaciones como `isla01.ts` (variables, políticas, eventos, visuales) sin tocar el render.
- **Las versiones del mundo son baratas**: copiar el estado y seguir simulando.
- **Se puede probar el modelo sin gráficos** (`npm test`).
- **Se puede cambiar de motor gráfico** sin rehacer la simulación.

## ¿Se puede migrar a Unreal más adelante?

Sí, y esta separación es la que lo hace posible. Unreal sería **un cliente adicional** (por ejemplo, una versión de escritorio de alta gama o un tráiler), no un reemplazo de la web, porque la web es lo que corre en los computadores de un colegio sin instalar nada.

Qué se reutiliza y qué no:

| Pieza | En Unreal |
|---|---|
| Especificación del mundo (variables, políticas, eventos, visuales) | Se reutiliza tal cual (datos). |
| Simulación | Dos caminos: correrla en un servidor y que Unreal reciba el estado, o traducir las ecuaciones a C++ (son pocas y están aisladas en `step`). Las pruebas sirven para verificar que ambas den lo mismo. |
| Canales visuales (0 a 1) | Se reutilizan: Unreal lee los mismos canales y decide cómo mostrarlos. |
| Modelos 3D del artista (glTF/FBX) | Se reutilizan; Unreal los importa directamente. |
| Render de Three.js y la interfaz HTML | Se rehacen en Unreal (escena, materiales, UI en UMG). |

Recomendación: mantener la web como producto principal y decidir Unreal solo si aparece un caso concreto (feria, museo, tráiler) que justifique el costo.

## Próximos pasos sugeridos

1. Revisión de las ecuaciones por el modelador; mover los parámetros a un JSON validado.
2. Kit de piezas del artista en glTF reemplazando la geometría provisional (ver `docs/estilo.md`).
3. Modo Explorador (10 a 14 años) y modo Analista (universidad) sobre la misma isla.
4. Comparar universos lado a lado en pantalla dividida.
5. World Compiler 0.1: la IA propone políticas y componentes nuevos sobre esta misma especificación.
