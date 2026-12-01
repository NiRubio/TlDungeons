## Proyecto: TLDraw RPG Companion

### Versión 1.0

---

# 1. Introducción

## 1.1 Contexto

En la actualidad, las sesiones de rol del grupo se llevan a cabo utilizando **TLDraw** como la herramienta principal para compartir mapas, notas y elementos visuales de forma colaborativa.

Anteriormente, se utilizaba **Tabletop Simulator**, una plataforma más enfocada en la simulación de juegos de mesa que ofrecía características específicas para juegos de rol:

- Tiradas de dados en conjunto.
- Scripts personalizados.
- Gestión visual de elementos del tablero.
- Mayor sensación de interacción compartida.

Después de la migración a TLDraw, se han identificado varias fricciones que impactan la experiencia de juego y que justifican el desarrollo de una solución complementaria.

---

## 1.2 Objetivo del proyecto

Crear una extensión, complemento o aplicación asociada a TLDraw que aborde las necesidades particulares de una mesa de rol en línea, preservando las ventajas actuales de la plataforma.

La solución debe:

- Mejorar la interacción entre los jugadores.
- Disminuir las tareas repetitivas del director de juego.
- Centralizar la información relevante para las partidas.
- Mantener una experiencia ligera y accesible.

No se pretende reemplazar herramientas como Foundry VTT o Roll20, sino construir un conjunto de utilidades que complemente el flujo de trabajo actual del grupo.

---

# 2. Problemas Detectados

---

## 2.1 Tiradas de dados

### Situación actual

Las tiradas se realizan:

- Usando dados físicos.
- A través de páginas web externas.
- Utilizando generadores de números aleatorios.

### Problemas

- Los jugadores no ven la tirada simultáneamente.
- Se pierde la sensación de mesa compartida.
- No hay un historial centralizado.
- No se pueden automatizar acciones que se repiten con frecuencia.

### Objetivo

Desarrollar un sistema de tiradas integrado y visible para todos los miembros. Con una animación específica para cada tipo de dado (d4, d6, d12, d20 y d100).

---

## 2.2 Gestión de combate

### Situación actual

El director gestiona manualmente:

- El orden de iniciativa.
- La vida de enemigos.
- Estados.
- Eventos de combate.

### Problemas

- Aumento en la carga mental.
- Errores en el seguimiento.
- Lentitud durante encuentros complejos.

### Objetivo

Automatizar la gestión básica de los combates. Incluyendo la capacidad de seleccionar a quién se dirige un ataque para luego poder disminuir su barra de vida según el resultado de la tirada de daño. Para esto, se necesita crear un objeto con las características de una imagen/token que tenga propiedades tales como {
hp: Int,
AC: Int,
Imagen,
}
y que cuente con funciones para realizar tanto un POST de la tirada de dado como también un PUT.

---

## 2.3 Niebla de guerra

### Situación actual

Los jugadores pueden ver toda la información disponible en el mapa.

### Problemas

- Exposición involuntaria de información.
- Pérdida del sentido de exploración.
- Necesidad de soluciones manuales.

### Objetivo

Permitir ocultar y revelar información visual de acuerdo a las necesidades de la partida. Lo ideal sería poder "dibujar" o "definir" un área para que tenga cierto grado de opacidad que bloquee la información. Para no hacerlo innecesariamente complicado, la forma de revelarla debería ser simplemente seleccionando de nuevo una zona marcada con una nueva función.

---

# 3. Requisitos Funcionales

## RF-001 Sistema de dados compartido

### Descripción

Facilitar tiradas visibles para todos los usuarios conectados.

### Funcionalidades

- Tiradas libres.
- Soporte para expresiones complejas.
- Historiales compartidos.
- Identificación del jugador.
- Registro temporal.

### Ejemplos

Texto plano

1d20

2d6+5

3d8

1d100

Resultado esperado:

Texto plano

Nico lanzó 2d6+5

Dados:

4

6

Modificador:

+5

Resultado total:

15

---

## RF-002 Biblioteca de macros

### Descripción

Guardar y reutilizar tiradas comunes.

### Casos de uso

Texto plano

Ataque espada

1d20+7

Texto plano

Daño espada

2d6+4

Interfaz:

Texto plano

[⚔ Ataque]

[🩸 Daño]
### Objetivos
Lo lógico sería añadir un objeto "tirada" donde se puedan definir funciones custom, entendiendo como custom lo que se lanza y lo que se suma. Este objeto debería funcionar como un botón que ejecute la función de tirada de dados y además muestre el resultado en forma de {lista con los números obtenidos de los dados}/{resultado de la suma}.

---

## RF-003 Historial de acciones

### Descripción

Registrar automáticamente eventos relevantes. Las tiradas de dados pueden aparecer en un registro estático en una esquina de la pantalla, que pueda ser minimizado.

### Información registrada

- Tiradas.
- Modificaciones de vida.
- Estados.
- Turnos.

### Ejemplo


20:15 Nico lanzó iniciativa (18)

20:16 Goblin A recibió 4 de daño

20:16 Goblin A queda a 8/12 HP

---

## RF-004 Gestión de iniciativa

### Descripción

Control centralizado del orden de turnos.

### Funciones

- Añadir participantes.
- Eliminar participantes.
- Ordenar automáticamente.
- Avanzar turno.
- Retroceder turno.

### Visualización

Texto plano

1. Nico

2. Ana

3. Goblin A

4. Goblin B

---

## RF-005 Gestión de enemigos

### Descripción

Representación digital simplificada de enemigos.

### Datos mínimos


Nombre

HP actual

HP máximo

Estado

### Operaciones


+1 HP

-1 HP

+5 HP

-5 HP

### Estados

Activo

Inconsciente

Otro

Muerto

---

## RF-006 Gestión de condiciones

### Descripción

Asignar estados temporales a personajes o enemigos.

Ejemplos:

Aturdido

Envenenado

Prono

Invisible

Inmovilizado

---

## RF-007 Fichas simplificadas

### Descripción

Almacenamiento de información básica de personajes.

### Campos


Nombre

Clase

Nivel

Puntos de vida

Armadura

Velocidad

Notas

Imagen

---

# 4. Sistema de Niebla de Guerra

---

## Fase 1 - Niebla manual

### Descripción

Creación de áreas ocultas en el mapa.

### Funciones

- Crear zona oculta.
- Mover zona oculta.
- Eliminar zona oculta.

### Complejidad

Baja.

### Prioridad

Alta.

---

## Fase 2 - Revelado parcial

### Descripción

Herramienta de borrado progresivo.

El director descubre áreas concretas utilizando una herramienta de pincel.

### Complejidad

Media.

### Prioridad

Media.

---

## Fase 3 - Visión dinámica

### Descripción

Sistema avanzado basado en la posición de los personajes.

Características potenciales:

- Campo visual.
- Distancia de visión.
- Iluminación.
- Exploración automática.

### Complejidad

Muy alta.

### Prioridad

Baja.

No se recomienda para versiones iniciales.

---

# 5. Requisitos No Funcionales

---

## RNF-001 Sincronización en tiempo real

Todos los cambios deben reflejarse de forma instantánea para los jugadores conectados.

---

## RNF-002 Persistencia

Los datos de la campaña deben mantenerse entre sesiones.

Información persistente:

- Personajes.
- Macros.
- Encuentros.
- Historiales.

---

## RNF-003 Facilidad de uso

La interfaz debe ser utilizable durante una sesión sin interrumpir el ritmo del juego.

---

## RNF-004 Integración con TLDraw

La solución debe buscar integrarse visualmente con TLDraw para disminuir cambios de contexto.

---

# 6. Requisitos Técnicos

## Frontend

Recomendado:

Texto plano

React

TypeScript

Motivos:

- Ecosistema nativo de TLDraw.
- Compatibilidad con el SDK.
- Gran disponibilidad de componentes.

---

## Backend

### Opción A

Texto plano

Spring Boot

WebSocket

PostgreSQL

Ventajas:

- Aprovecha experiencia previa.
- Alta productividad.

### Opción B

Texto plano

NestJS

TypeScript

WebSocket

PostgreSQL

Ventajas:

- Mismo lenguaje en frontend y backend.
- Más alineado con el ecosistema moderno de TLDraw.

---

# 7. Arquitectura Propuesta

Texto plano

┌────────────────────┐

│ TLDraw │

└─────────┬──────────┘

│

│ WebSocket

│

┌─────────▼──────────┐

│ RPG Companion │

│ API │

└─────────┬──────────┘

│

│

┌─────────▼──────────┐

│ PostgreSQL │

└────────────────────┘

---

# 8. Herramientas y Librerías Recomendadas

## Tiradas de dados

Evaluar:

Texto plano

rpg-dice-roller

dice-roller-parser

---

## Comunicación en tiempo real

Texto plano

Socket.IO

Spring WebSocket

STOMP

---

## Persistencia

Texto plano

PostgreSQL

Para MVP podría utilizarse:

Texto plano

SQLite

---

## Autenticación

Inicialmente opcional.

Posible evolución:

Texto plano

Google Login

Discord Login

---

# 9. Funcionalidades Futuras

## Bestiario

Creación de plantillas reutilizables de enemigos.

Ejemplo:

Texto plano

Goblin

HP: 12

CA: 15

Ataque: +4

---

## Gestión de campañas

Texto plano

Campañas

Sesiones

Mapas

Encuentros

---

## Sonidos

Eventos automáticos:

Texto plano

Crítico

Pifia

Inicio combate

Fin combate

---

## Panel de recursos compartidos

Información grupal:

Texto plano

Oro

Misiones

Objetivos

Notas

---

# 10. Alcance Propuesto para MVP

La primera versión debería enfocarse exclusivamente en:

✅ Sistema de tiradas compartidas  
✅ Historial de acciones  
✅ Biblioteca de macros  
✅ Iniciativa  
✅ Gestión de enemigos  
✅ Persistencia básica

No incluir inicialmente:

❌ Fichas complejas  
❌ Sistema avanzado de visión  
❌ Automatizaciones de reglas específicas  
❌ Sustitución completa de un VTT

---

# 11. Estimación Inicial

|Funcionalidad|Horas aproximadas|
|---|---|
|Sistema de dados|6-10|
|Historial compartido|2-4|
|Macros|6-10|
|Iniciativa|4-8|
|Gestión enemigos|8-12|
|Persistencia|6-12|
|Integración TLDraw|10-20|
|Niebla simple|8-15|

**Estimación total para MVP: 40-70 horas**

**Estimación total del proyecto: 100-200+ horas** dependiendo del nivel de integración y automatización que se desee.

---

### Conclusión

El proyecto es técnicamente factible para un desarrollador con experiencia en Java, SQL, Angular y tecnologías web actuales. La estrategia recomendada es desarrollar primero un MVP que se enfoque en las necesidades que generan más fricción en la actualidad (dados, iniciativa, enemigos y macros) y posponer funcionalidades complejas como la visión dinámica o características equivalentes a las de Foundry VTT para fases posteriores.

---

# Herramientas a utilizar

Frontend:
- React
- TLDraw SDK

Backend:
- Node.js

Base de datos:
- SQLite 