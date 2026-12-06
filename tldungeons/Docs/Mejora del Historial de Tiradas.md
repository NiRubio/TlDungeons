

# Contexto

Actualmente TLDungeons dispone de un historial público de acciones que registra:

- Tiradas simples.
- Ataques.
- Hechizos.
- Impactos.
- Fallos.
- Daño aplicado.
- Modificaciones de HP.
- Aplicación de estados.

El historial ya cumple correctamente su función principal como registro de eventos de combate.

---

# Objetivo

Mejorar la experiencia de uso del historial sin convertirlo en un nuevo sistema independiente.

La filosofía será:

> Extender una herramienta ya existente en lugar de crear una nueva ventana o sección adicional.

---

# Mejora 1 - Panel Arrastrable

## Problema

El historial ocupa una posición fija.

Durante una partida puede:

- Tapar enemigos.
- Obstaculizar mapas.
- Interferir con otras herramientas.

---

## Solución

Convertir el historial en una ventana arrastrable.

Características:

- Arrastrable desde la cabecera.
- Movimiento libre por el lienzo.
- Mantener posición durante la sesión.

---

## Beneficio

Cada usuario puede situarlo donde menos moleste según la partida.

---

# Mejora 2 - Transparencia Inteligente

## Problema

El historial ocupa una zona importante de la pantalla incluso cuando no está siendo consultado.

---

## Solución

Aplicar distintos niveles de opacidad.

### Estado normal

Opacidad reducida.

---

### Mouse hover

Opacidad completa.

---

### Minimizado

Opacidad muy baja.

---

## Beneficio

Mantiene visibilidad sin ocultar información importante del tablero.

---

# Mejora 3 - Repetición de Tiradas

## Problema

Algunas acciones se realizan repetidamente durante una sesión.

Ejemplos:

- Percepción.
- Sigilo.
- Investigación.
- Tiradas libres frecuentes.

Actualmente el usuario debe:

- Buscar la macro.
- O volver a escribir la expresión.

---

## Solución

Añadir la opción "Repetir" a entradas del historial.

Ejemplo:

- 🔄 Repetir acción.
- ⭐ Añadir a favoritos.

---

## Beneficio

Permite reutilizar acciones existentes sin crear nuevas interfaces ni duplicar funcionalidad.

---

# Mejora 4 - Historial Compacto

## Problema

Algunos mensajes ocupan varias líneas.

Esto reduce la cantidad de información visible simultáneamente.

---

## Solución

Evaluar formatos más compactos.

Ejemplo conceptual:

**Actual**

02:05 PM Jugador lanzó Bola de fuego contra Si: falla la CD 30; 1 de daño y aplica Aturdido; queda a 9/12 HP.

**Objetivo**

02:05 🔥 Bola de fuego → Si → 1 daño → Aturdido → 9/12 HP

---

## Beneficio

Mayor densidad de información y lectura más rápida durante combate.

---

# Prioridades

## Alta

- Panel arrastrable.
- Transparencia configurable.

---

## Media

- Repetir acción desde historial.

---

## Baja

- Compactación visual de mensajes.
- Acciones secundarias avanzadas.

---

# Criterio de Diseño

Cualquier mejora futura del historial deberá cumplir la siguiente regla:

> Si una funcionalidad puede integrarse dentro del historial existente, debe priorizarse esa solución frente a la creación de nuevas ventanas, paneles o sistemas independientes.

El historial ya actúa como el registro central de combate y debe evolucionar como una herramienta reutilizable en lugar de fragmentar la experiencia entre múltiples interfaces.