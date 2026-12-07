# TlDungeons

## Plan de trabajo para consolidación y puesta en producción

**Versión:** 1.0  
**Fecha:** 6 de diciembre de 2026  
**Ámbito:** editor Konva, colaboración Yjs y panel RPG  
**Estado:** propuesta de ejecución

---

## 1. Objetivo del documento

Este documento define el orden de trabajo recomendado para convertir la ruta
basada en Konva en la versión principal de TlDungeons, estabilizar la
colaboración entre usuarios y preparar el despliegue en producción.

El criterio principal de priorización es el siguiente:

> Primero se debe proteger la integridad de los datos y la colaboración;
> después se deben incorporar las funciones avanzadas de mesa de juego.

La ruta heredada de tldraw se conservará únicamente como mecanismo temporal de
compatibilidad y recuperación. No se añadirán nuevas funcionalidades a ella.

## 2. Estado de partida

La aplicación ya dispone de una ruta Konva con:

- pizarra colaborativa basada en Yjs;
- libros, páginas y elementos de pizarra;
- selección múltiple y menú contextual;
- arrastre con actualizaciones transitorias;
- imágenes pegadas en fichas de enemigos;
- panel RPG con enemigos, personajes, iniciativa, macros y tiradas;
- sincronización mediante `BoardYjsDurableObject`;
- guía inicial de despliegue en Cloudflare.

La ruta Konva todavía comparte el proyecto con la implementación heredada de
tldraw. La arquitectura y la configuración relacionada se describen en
[`MIGRACION_KONVA.md`](./MIGRACION_KONVA.md) y en la
[`GUIA_DESPLIEGUE_PRODUCCION.md`](./GUIA_DESPLIEGUE_PRODUCCION.md).

## 3. Principios de ejecución

1. **No migrar datos sin copia de seguridad.** Las salas y los assets remotos
   deben poder recuperarse antes de modificar el modelo.
2. **No publicar Konva como versión principal sin pruebas multiusuario.** Una
   prueba de un único navegador no valida la colaboración.
3. **No confiar en validaciones exclusivamente de cliente.** El servidor debe
   validar los documentos antes de persistirlos y retransmitirlos.
4. **Separar datos de dominio y representación visual.** El panel RPG no debe
   depender de nodos de Konva ni persistir overlays derivados.
5. **Cerrar primero los bloqueos técnicos.** Las funciones de combate se
   implementarán después de estabilizar sincronización, persistencia y acceso.

## 4. Fase 0 — Cimientos y línea base

### Objetivos

- Crear una referencia reproducible del estado actual.
- Evitar que las siguientes fases introduzcan regresiones silenciosas.
- Preparar la automatización mínima de calidad.

### Tareas

1. Crear una rama de trabajo específica para la consolidación de Konva.
2. Realizar una copia de seguridad de las salas y de los assets actuales.
3. Ejecutar y registrar las comprobaciones existentes:

   ```bash
   npm run lint
   npm test -- --run
   npm run build
   ```

4. Configurar CI para ejecutar TypeScript, lint, tests y build.
5. Corregir los avisos relevantes de hooks.
6. Eliminar el ternario redundante de `KonvaRpgPanel`.

### Criterio de aceptación

Existe una línea base identificada y cualquier pull request ejecuta
automáticamente las comprobaciones de calidad.

## 5. Fase 1 — Konva como ruta de producción

### Problema

La redirección de [Root.tsx](../client/pages/Root.tsx) depende actualmente de
`import.meta.env.MODE`. El comando genérico `vite build` utiliza el modo
`production`, por lo que la raíz podría redirigir a la ruta heredada de tldraw.

### Tareas

1. Añadir un script explícito en [package.json](../package.json):

   ```json
   "build:konva": "vite build --mode konva"
   ```

2. Usar `npm run build:konva` en el proceso de despliegue.
3. Mantener `npm run tld` únicamente para validar temporalmente la ruta
   heredada.
4. Comprobar que la raíz de la aplicación abre `/board/<roomId>` en un build
   de producción.
5. Documentar el comando definitivo en el README y en la guía de despliegue.

### Criterio de aceptación

Un build de producción sin parámetros adicionales abre Konva en la raíz y
mantiene disponible la ruta heredada solo durante el periodo de transición.

## 6. Fase 2 — Integridad y validación de datos

### 6.1 Validación del portapapeles

La función `pasteContextItems` de
[BoardEditor.tsx](../Konva/BoardEditor.tsx) no debe aceptar cualquier JSON que
contenga una propiedad `type`.

Debe reutilizarse el parser del documento compartido, evitando duplicar reglas
de validación entre el cliente y el modelo común.

Se añadirán tests para:

- JSON válido;
- JSON incompleto;
- tipos de elemento desconocidos;
- valores no numéricos;
- imágenes con URLs inválidas;
- elementos bloqueados o con IDs duplicados.

### 6.2 Validación en el Durable Object

En [BoardYjsDurableObject.ts](../worker/BoardYjsDurableObject.ts) el flujo debe
ser:

1. Recibir y comprobar el formato del mensaje.
2. Crear una copia de prueba del documento persistido.
3. Aplicar la actualización sobre esa copia.
4. Ejecutar `readBoardDocument` y `readRpgCampaign`.
5. Persistir únicamente si ambas validaciones tienen éxito.
6. Retransmitir la actualización solo después de persistirla.
7. En caso de error, informar al cliente sin alterar el documento activo.

No basta con comprobar el tamaño del mensaje: una actualización válida desde
el punto de vista de Yjs puede contener datos que no cumplen el esquema de la
aplicación.

### Criterio de aceptación

Un cliente que envía datos inválidos recibe un error y no puede dejar la sala
en un estado ilegible para los demás clientes. El comportamiento está cubierto
por tests.

## 7. Fase 3 — Modelo correcto de overlays

### Problema

Actualmente los overlays de enemigos se representan como elementos de pizarra y
se identifican parcialmente mediante `Number.MAX_SAFE_INTEGER`. Esta solución
mezcla datos derivados con datos persistentes y complica el historial,
la selección y la sincronización.

### Modelo objetivo

```text
Campaña RPG del enemigo
          |
          v
Token base persistido en Yjs
          |
          v
Nombre, HP, CA y condiciones calculados
          |
          v
Overlays visuales no persistidos
```

### Tareas

1. Persistir únicamente el token base del enemigo.
2. Derivar nombre, HP, CA y condiciones desde la campaña RPG.
3. Dibujar los overlays en una capa visual separada.
4. Eliminar gradualmente `canvasShapeId`, `canvasImageShapeId` y campos
   equivalentes de la representación activa.
5. Crear una migración única para salas que todavía contengan overlays
   antiguos.
6. Sustituir el uso de `Number.MAX_SAFE_INTEGER` como marcador de overlays.
7. Verificar que arrastrar un enemigo genera una sola modificación persistente.

### Criterio de aceptación

Mover un enemigo actualiza el token y los overlays se reposicionan sin crear
registros independientes en Yjs. Deshacer el movimiento no genera estados
inconsistentes en HP, CA o nombre.

## 8. Fase 4 — Colaboración y persistencia

### 8.1 Deshacer y rehacer colaborativos

El historial local de [BoardEditor.tsx](../Konva/BoardEditor.tsx) debe
sustituirse por `Y.UndoManager` con orígenes locales controlados.

Debe verificarse que:

- A deshace su último cambio local;
- B recibe el resultado del deshacer;
- los cambios de B no entran en la pila de deshacer de A;
- los cambios remotos no vacían el historial local;
- rehacer funciona después de un deshacer válido.

### 8.2 Granularidad de Yjs

El modelo debería organizarse por identificador:

```text
workbooks  -> Y.Map
pages      -> Y.Map
items      -> Y.Map
enemies    -> Y.Map
characters -> Y.Map
macros     -> Y.Map
history    -> Y.Array
```

Se debe introducir una versión explícita del documento, manteniendo lectura
compatible para los documentos de la versión anterior.

### 8.3 Persistencia del servidor

En [BoardYjsDurableObject.ts](../worker/BoardYjsDurableObject.ts) se deben:

1. probar salas con cientos de elementos;
2. medir el tamaño de snapshots y actualizaciones;
3. establecer un límite práctico por sala;
4. implementar compactación periódica;
5. verificar recuperación tras reiniciar el Durable Object;
6. comprobar que una actualización rechazada no queda aplicada en memoria.

### Criterio de aceptación

Dos o más clientes pueden editar elementos distintos sin sobrescribirse. Una
sala se recupera correctamente después de reiniciar el objeto y los límites de
tamaño producen errores claros sin corrupción.

## 9. Fase 5 — Acceso y despliegue de producción

La configuración se encuentra en [wrangler.toml](../wrangler.toml) y todavía
contiene nombres heredados de la plantilla original.

### Tareas

1. Sustituir el nombre del Worker.
2. Configurar un dominio personalizado propio.
3. Crear el bucket R2 de producción.
4. Revisar las migraciones de Durable Objects sin borrar migraciones ya
   desplegadas.
5. Configurar HTTPS y WebSocket seguro.
6. Restringir el origen permitido en el Worker.
7. Configurar Cloudflare Access o autenticación equivalente.
8. Configurar alertas de consumo y límites de gasto.
9. Establecer copias de seguridad y procedimiento de recuperación.
10. Desplegar con:

    ```bash
    npm run build:konva
    npx wrangler deploy
    ```

### Criterio de aceptación

La aplicación abre mediante el dominio definitivo, mantiene la sincronización
por WebSocket y permite cargar assets sin depender de `localhost` ni de
recursos de la plantilla original.

El `roomId` no debe considerarse un sistema de autenticación. Conocer un
enlace no debería ser la única barrera si la aplicación se comparte fuera del
grupo de confianza.

## 10. Fase 6 — Migración y retirada de tldraw

Esta fase se ejecutará solo después de validar la ruta Konva en producción de
prueba.

1. Decidir si las salas antiguas se convierten, se archivan o se abandonan.
2. Crear exportación y copia de seguridad de los documentos existentes.
3. Renombrar referencias heredadas, como `canvasShapeId`, a nombres propios de
   la aplicación, como `boardItemId`.
4. Retirar la ruta antigua de tldraw.
5. Retirar `TldrawDurableObject` cuando no existan datos dependientes.
6. Eliminar las dependencias de tldraw de [package.json](../package.json).
7. Limpiar `wrangler.toml`, comentarios y documentación heredada.
8. Actualizar [`MIGRACION_KONVA.md`](./MIGRACION_KONVA.md).

No se deben eliminar Durable Objects ni buckets por el mero hecho de que ya no
aparezcan referencias en el código. Los datos remotos deben revisarse y
respaldarse previamente.

## 11. Fase 7 — Funciones de producto

Una vez estabilizada la base técnica, las funciones se implementarán por
prioridad.

### Bloque imprescindible

1. Rol de director y jugador.
2. Información privada del director.
3. Permisos por elemento.
4. Fondo de mapa por página.
5. Rejilla configurable.
6. Ajuste a rejilla y tamaños de token.
7. Medición de distancias.
8. Iniciativa automática.
9. Foco de turno.
10. Ventaja y desventaja.
11. Grupos de enemigos con HP independiente.

### Segundo bloque

1. Niebla de guerra manual.
2. Condiciones con duración.
3. Resolución multiobjetivo.
4. Derrota y muerte.
5. Barra rápida y atajos.
6. Feedback visual de combate.
7. Exportación e importación de salas.

### Bloque posterior

1. Plantillas de enemigos y bestiario.
2. Notas y recursos compartidos.
3. Escenas y plantillas de página.
4. Sonidos opcionales.
5. Paleta de comandos.
6. Tema oscuro propio de Konva.
7. Accesibilidad avanzada.
8. Compatibilidad táctil completa.

Los roles y la información privada deben diseñarse antes de implementar
encuentros ocultos o notas del director. Los datos privados no se pueden enviar
a todos los clientes para ocultarlos únicamente mediante CSS.

## 12. Definición de terminado

Una tarea se considerará terminada cuando cumpla todos los criterios que le
sean aplicables:

1. `tsc`, `eslint` y `vitest` pasan correctamente.
2. Existe un test que habría detectado el fallo original cuando proceda.
3. La funcionalidad se prueba con al menos tres clientes en la misma sala.
4. Se prueba la desconexión y reconexión de un cliente.
5. Se prueba una sala nueva y una sala ya persistida.
6. Los cambios de servidor se prueban también con entradas inválidas.
7. La documentación refleja el comportamiento real.

La prueba E2E mínima debe cubrir:

1. Crear o abrir una sala.
2. Mover un token desde un cliente.
3. Comprobar el cambio desde otro cliente.
4. Realizar dos tiradas simultáneas.
5. Recargar los clientes.
6. Confirmar que el estado se conserva.

## 13. Orden inmediato de ejecución

El primer bloque de trabajo recomendado es:

1. Corregir el build para que Konva sea la ruta de producción.
2. Añadir tests de siembra, pegado y sincronización.
3. Validar las actualizaciones en el servidor.
4. Rediseñar los overlays para que no se persistan.
5. Implementar deshacer colaborativo.
6. Probar con tres o cuatro clientes.
7. Preparar un despliegue de prueba en Cloudflare.
8. Comenzar después con roles, rejilla y combate.

Este orden reduce el riesgo de construir nuevas funciones sobre un modelo de
datos o una colaboración todavía inestables.

## 14. Decisiones que deben cerrarse

Antes de comenzar las funciones de producto se deben decidir formalmente:

1. Si habrá un único director por sala o varios.
2. Si el acceso se realizará mediante enlaces diferenciados o cuentas.
3. Si la información privada utilizará un segundo documento Yjs o filtrado en
   servidor.
4. Si el sistema se limitará a D&D 5e/SRD o admitirá otros sistemas.
5. El tamaño y número habitual de mapas e imágenes.
6. Si tablet y móvil serán dispositivos de juego o únicamente de consulta.
7. La política de migración de las salas antiguas de tldraw.
