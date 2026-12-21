
# Proyecto TLDungeons

### Evolución desde sistema de tiradas hacia sistema de resolución de acciones

---

# 1. Introducción

Actualmente TLDungeons proporciona una capa de soporte para partidas de rol dentro de TLDraw, permitiendo gestionar:

- Tiradas de dados.
- Macros personalizadas.
- Iniciativa.
- Enemigos.
- Información básica de combate.

Esta base ya reduce significativamente la carga operativa de los jugadores y del Director de Juego, permitiendo centralizar información relevante dentro de una única herramienta colaborativa.

Sin embargo, el modelo actual sigue centrado en la ejecución manual de acciones:


Jugador → Lanza ataque

Director → Comprueba AC

Jugador → Lanza daño

Director → Modifica HP

Aunque funcional, esta aproximación desaprovecha información que ya se encuentra almacenada dentro del sistema, como:

- Clase de armadura (AC).
- Puntos de vida.
- Estados.
- Futuras estadísticas de salvación.

La siguiente evolución propone transformar las macros desde simples lanzadores de dados a representaciones de acciones de juego completas.

---

# 2. Objetivos

## 2.1 Reducción de fricción durante la partida

Reducir el número de pasos necesarios para realizar acciones recurrentes.

Los usuarios no deberían tener que:

- Abrir continuamente el panel lateral.
- Buscar una macro concreta.
- Realizar operaciones manuales repetitivas.

La interacción principal debe trasladarse hacia mecanismos de acceso rápido.

---

## 2.2 Minimizar ocupación visual

Actualmente el panel RPG ocupa una zona importante de la pantalla.

Aunque resulta adecuado para:

- Configuración.
- Administración.
- Creación de contenido.

No es el medio ideal para la interacción principal durante la partida.

El objetivo es convertir el panel en una herramienta de configuración mientras que la ejecución de acciones se realiza mediante accesos rápidos y elementos integrados en la interfaz principal.

---

## 2.3 Automatización de combate

Aprovechar la información almacenada en tokens y personajes para automatizar operaciones que actualmente dependen del Director de Juego.

---

# 3. Evolución del Sistema de Macros

## Situación Actual

Una macro representa una expresión de dados.

Ejemplo:


Ataque espada

1d20+5

Al ejecutarse:



Resultado: 18

---

## Situación Objetivo

Una macro representa una acción de juego.

Ejemplo:

⚔ Ataque espada

Al ejecutarse:

Seleccionar objetivo

↓

Tirada de ataque

↓

Comparación contra AC

↓

Resultado HIT / MISS

↓

Aplicación de efectos

El usuario ejecuta una acción mientras que el sistema se encarga de resolver la mecánica asociada.

---

# 4. Sistema de Accesos Rápidos

## 4.1 Favoritos

Cada macro podrá marcarse como favorita.

Las macros favoritas tendrán acceso mediante:


Alt + 1

Alt + 2

Alt + 3

...

La numeración será asignada según el orden de incorporación a favoritos.

---

## 4.2 Barra de Herramientas Inferior

Se añadirá una sección específica integrada en la barra de herramientas de TLDraw.

Ubicación propuesta:


[ Herramientas TLDraw ] [ RPG ]

Situada a la derecha del botón de expansión para minimizar interferencias con el uso habitual de la aplicación.

Su contenido estará limitado a:

- Macros favoritas.
- Acciones rápidas.
- Comandos de combate.

No se expondrán todas las macros para evitar saturación visual.

---

## 4.3 Command Palette

Funcionalidad futura.

Permitir lanzar acciones mediante búsqueda rápida:


Ctrl + Espacio

Ejemplo:


> fire

Resultado:


🔥 Fireball

---

# 5. Clasificación de Macros

Cada macro dispondrá de un tipo funcional.

---

## Tipo: Ataque

Representa una acción destinada a impactar sobre un objetivo.

Ejemplo:


⚔ Ataque espada

Configuración:


Tirada ataque

Modificador

AC objetivo

Flujo:


Seleccionar objetivo

↓

Lanzar ataque

↓

Comparar AC

↓

Impacta / Falla

---

## Tipo: Daño

Representa daño directo.

Ejemplo:



🩸 Daño espada

Flujo:



Seleccionar objetivo

↓

Tirada daño

↓

Reducir HP automáticamente

---

## Tipo: Salvación

Representa una tirada defensiva del propio usuario.

Ejemplo:

🛡 Salvación de Destreza

Flujo:

Ejecutar

↓

Resultado

No requiere seleccionar objetivo.

---

## Tipo: Hechizo

Representa una acción que involucra:

- Daño.
- Salvaciones.
- Efectos.

Ejemplo:

🔥 Fireball

Configuración:

DC

Tipo salvación

Daño

Daño alternativo

Flujo:


Seleccionar objetivo

↓

Tirada salvación

↓

Éxito / Fallo

↓

Aplicación automática

---

## Tipo: Utilidad

Acciones sin interacción con combate.

Ejemplos:

👁 Percepción

📖 Investigación

🥷 Sigilo

---

# 6. Evolución del Sistema de Tokens

Actualmente los tokens representan principalmente enemigos visibles.

Para soportar automatizaciones deberán convertirse en entidades jugables.

---

## Información mínima requerida


Nombre

HP actual

HP máximo

AC

---

## Información avanzada


STR

DEX

CON

INT

WIS

CHA

---

## Salvaciones

Cada estadística dispondrá de un modificador.

Ejemplo:

DEX +4

CON +1

WIS +0

Por defecto:


0

---

# 7. Resolución Automática de Acciones

## Ataque

Seleccionar ataque

↓

Seleccionar objetivo

↓

Tirada

↓

Comparación AC

↓

HIT / MISS

Visualización:

✅ HIT

o

❌ MISS

---

## Daño

Seleccionar daño

↓

Seleccionar objetivo

↓

Reducir HP

---

## Hechizos


Seleccionar hechizo

↓

Seleccionar objetivo

↓

Comprobar salvación

↓

Aplicar daño

Ejemplo:


Fireball

Si supera la DC:

Daño reducido

Si falla:

Daño completo

---

# 8. Sistema Visual de Feedback

Se propone introducir animaciones ligeras destinadas a aumentar la claridad de las acciones.

---

## Impacto


✅ HIT

Animación verde.

---

## Fallo


❌ MISS

Animación roja.

---

## Crítico


🎯 CRITICAL HIT

Animación especial.

---

## Muerte

Cuando los HP alcancen:


0

Se mostrará:


☠ Derrotado

---

# 9. Plan de Desarrollo

## Fase 1

### Accesibilidad

- Favoritos.
- Atajos Alt + número.
- Clasificación de macros.
- Iconografía.

---

## Fase 2

### Interacción con tokens

- Selección de objetivos.
- Ataques automáticos.
- Aplicación de daño.
- Actualización de HP.

---

## Fase 3

### Sistema de estadísticas

- AC.
- Salvaciones.
- Atributos.

---

## Fase 4

### Hechizos y efectos

- DC.
- Salvaciones automáticas.
- Daño condicionado.
- Efectos especiales.

---

## Fase 5

### Mejora visual

- Animaciones.
- Feedback de combate.
- Barra RPG integrada.
- Command Palette.

---

# Conclusión

La evolución propuesta transforma TLDungeons de un sistema centrado en tiradas de dados a un sistema centrado en la resolución de acciones de juego. Esto permite aprovechar la información ya almacenada en enemigos y personajes para automatizar una parte significativa de la gestión del combate, reduciendo la carga operativa sobre jugadores y Director de Juego y mejorando la fluidez general de las partidas.