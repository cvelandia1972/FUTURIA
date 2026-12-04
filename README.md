# FUTURIA · Isla 01 (piloto visual)

FUTURIA es una fábrica de mundos interactivos: la persona entra a un mundo, cambia sus condiciones, provoca acontecimientos, decide, ve las consecuencias y crea nuevas versiones de ese mundo.

Este repositorio contiene el **primer piloto visual jugable**: la Isla 01, un diorama 3D isométrico en el navegador hecho con Three.js.

## Qué se puede hacer en el piloto

- **Cambiar las condiciones**: tala del bosque, promoción turística, inversión en agua, energía limpia e impuestos.
- **Provocar eventos**: sequía, huracán y auge turístico.
- **Ver las consecuencias en la isla**: el bosque se reduce y quedan tocones, el lago baja y aparece el barro, el pasto y los cultivos se secan, aparecen hoteles, barcos, plantas desalinizadoras, molinos y paneles, la bruma cubre la isla, las casas se abandonan, llueve con el huracán.
- **Entender por qué**: la bitácora "¿Qué está pasando?" explica las causas cuando algo cambia (por ejemplo, cuántos años de agua quedan).
- **Crear versiones del mundo**: copiar el presente y probar otro camino (hasta 4 universos), y comparar sus futuros en la gráfica.
- **Vida en la isla**: 72 habitantes con rutina diaria (duermen, trabajan, van a la playa o a la plaza), energía y ánimo, y pensamientos que dependen de lo que pasa en el mundo. Ocho personajes con nombre (pescadora, profesora, alcaldesa, guía, agricultor, leñador, ingeniera de agua y un estudiante): clic para ver su ficha y seguirlos con la cámara.
- **Día y noche**: luces en ventanas, faroles y hoteles; carros en las calles y botes de pesca que salen de madrugada.
- **Dilemas**: cada cierto tiempo un habitante pide una decisión y la respuesta cambia el mundo.
- **El tanque de agua**: en la isla hay un tanque cuyo nivel sube y baja con el agua subterránea de la simulación (la lección "El agua como un tanque").
- **Modelos 3D del equipo de arte**: árboles (sanos y secos), tocones, casas (habitadas y abandonadas), hotel (obra, abierto, sin agua), planta desalinizadora (obra, operando), campos (verde, seco, abandonado) y el tanque son archivos .glb en `src/assets/modelos`, creados con `tools/blender/crear_modelos_isla01.py`.
- **Reto**: llegar a 2046 con agua para todos y bienestar alto.

## Cómo correrlo

Requiere Node.js 20 o superior.

```bash
npm install
npm run dev          # abre http://localhost:5173
npm test             # pruebas del modelo de la isla
npm run build        # sitio estático en dist/
npm run build:single # un solo index.html con todo adentro (para vistas previas)
```

## Estructura

```
src/
  sim/      Simulación pura (sin Three.js): estado, ecuaciones, eventos, versiones, explicaciones
    isla01.ts   Especificación de la Isla 01 (variables, políticas, eventos, efectos visuales) y ecuaciones
    engine.ts   Universos paralelos: ramas, historia, bitácora
    insights.ts Mensajes de causa y efecto
    visuals.ts  Traduce el estado a "canales visuales" de 0 a 1
    life.ts     Habitantes: rutina, oficio, necesidades y pensamientos (no cambia las ecuaciones, las refleja)
    dilemmas.ts Peticiones de los habitantes con dos opciones y sus efectos
  render/   Escena 3D (Three.js): relieve, bosque, pueblo, hoteles, barcos, plantas, clima, día y noche, personas y carros
  ui/       Interfaz HTML: indicadores, controles, eventos, versiones, gráfica
tests/      Pruebas del modelo
docs/       Arquitectura (incluida la migración a Unreal) y guía de estilo para el equipo de arte
```

Más detalle en [docs/arquitectura.md](docs/arquitectura.md) y [docs/estilo.md](docs/estilo.md).

## Aviso sobre el modelo

Las ecuaciones y los parámetros de la Isla 01 son **ilustrativos**. Deben ser revisados por el modelador o economista del equipo antes de usarse en un aula.
