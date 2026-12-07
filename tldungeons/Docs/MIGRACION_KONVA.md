# Guía de migración de tldraw a Konva

## Objetivo y alcance

Esta guía describe cómo sustituir el editor de tldraw por un editor propio basado en React, Konva y `react-konva`, conservando:

- Salas colaborativas identificadas por `roomId`.
- Páginas o pestañas dentro de cada sala.
- Dibujo, texto, formas, selección y transformación.
- Añadir imágenes y vídeos mediante pegar, arrastrar y soltar o seleccionar un archivo.
- Panel RPG, personajes, enemigos, iniciativa, macros, dados e historial.
- Persistencia de salas y carga de assets.

**Konva no es un editor de pizarra listo para usar.** Es un motor de canvas 2D con componentes React. Selección, herramientas, historial, páginas, edición de texto y experiencia multijugador son funciones que habrá que implementar en el producto.

El plan recomendado es migrar por etapas y mantener tldraw instalado hasta que la nueva experiencia funcione. **No se debe desinstalar tldraw al principio:** la sala, el panel, las formas RPG y el Durable Object actuales dependen de sus tipos y APIs.

## Qué se conserva, qué se pierde y qué cambia

| Área | Qué esperar |
|---|---|
| Datos y reglas RPG | Se pueden conservar las reglas de dados y combate de `client/rpgCombat.ts` y buena parte de `shared/rpgData.ts`. Habrá que sustituir las validaciones y los vínculos a IDs de formas de tldraw. |
| Panel RPG | El panel React puede mantenerse visualmente, pero operaciones que hoy reciben un `Editor` deberán usar una API nueva del editor Konva. |
| Herramientas de pizarra | Se pierden las herramientas y el comportamiento que aporta tldraw: selección, transformación, agrupación, dibujo, edición de texto, deshacer/rehacer, menús y otras interacciones. Se reconstruyen solo las que el producto necesite. |
| Páginas | Konva no ofrece páginas de documento. Se implementa una lista ordenada de páginas y una interfaz de pestañas. Hay que decidir si la pestaña activa es local a cada jugador o compartida por toda la sala. |
| Imágenes y vídeos | Se pierde la integración automática con `TLAssetStore`. Se puede reutilizar la política y las rutas de carga actuales, pero el cliente debe implementar pegar, soltar, seleccionar, mostrar y sincronizar referencias a los archivos. El vídeo requiere gestionar reproducción, no solo dibujar una imagen estática. |
| Colaboración y persistencia | Se pierde `useSync` y el protocolo `TLSocketRoom`. El `TldrawDurableObject` actual no sincronizará documentos Konva/Yjs sin una implementación nueva. |
| Documentos existentes | Los documentos guardados con el esquema de tldraw no son directamente compatibles con el nuevo modelo. Hace falta exportarlos y convertirlos, o decidir que las salas antiguas quedan en modo de solo lectura/archivo. |
| Control y flexibilidad | El formato de documento, las reglas de interacción y la interfaz quedan bajo control del proyecto. Konva integra su escena en React y facilita componentes propios. |

## Arquitectura recomendada

Mantener separados el estado de la partida y los objetos visuales:

1. **Documento de pizarra:** libros/pestañas y páginas anidadas, más elementos visuales identificados por IDs estables. Cada página contiene `workbookId`; cada elemento contiene `pageId`, tipo, posición, tamaño, orden de capa y los datos propios del tipo (texto, imagen, vídeo, forma, etc.).
2. **Campaña RPG:** iniciativa, enemigos, personajes, macros y tiradas. Debe seguir siendo un modelo de dominio independiente; no guardar el objeto Konva ni una referencia a un nodo de escena dentro de los datos compartidos.
3. **Vínculo RPG-pizarra:** guardar un ID estable de elemento de la aplicación (por ejemplo `boardItemId`) cuando una ficha RPG se representa en la pizarra. Evitar que el dominio dependa de `Konva.Node`.
4. **Sincronización:** Yjs puede coordinar los cambios simultáneos. Cada sala comparte los libros, páginas, elementos y datos de campaña; los elementos se actualizan por ID para que dos participantes puedan editar objetos distintos sin reemplazar el documento entero. El libro y la página activos son estado local de cada participante: cambiar de página no obliga al resto a seguirle.
5. **Assets:** conservar las rutas `/api/uploads/:uploadId`, R2 y `shared/uploadPolicy.ts` si siguen siendo adecuados. La pizarra sincroniza la URL y metadatos, no los bytes del archivo.

Quedan por decidir antes de implementar otras funciones:

- ¿Los enlaces a YouTube/Vimeo son una vista previa, un reproductor embebido o un archivo de vídeo subido?
- ¿Qué herramientas de dibujo y atajos son imprescindibles para la primera versión?
- ¿Las salas actuales se migran conservando formas, posiciones, grupos e imágenes, o se inicia una nueva versión de datos?

## Fase 1: inventario y copia de seguridad

1. Crear una rama de trabajo y conservar una versión desplegada de la aplicación actual.
2. No borrar los recursos ni datos de los Durable Objects o R2.
3. Antes de cambiar el protocolo, implementar o documentar una exportación de las salas de tldraw. Probarla con salas que contengan:
   - Más de una página.
   - Formas, texto, dibujos, grupos e imágenes.
   - Enemigos con capas de CA/HP y condiciones.
   - Assets subidos y registros de campaña RPG.
4. Guardar exportaciones de prueba fuera del repositorio y confirmar que se pueden leer. Una copia de código no reemplaza una copia de los datos remotos.

No se debe asumir que los datos almacenados por `TLSocketRoom` se pueden entregar directamente a una sala Yjs.

## Fase 2: instalar Konva sin quitar tldraw

Desde la carpeta del proyecto que contiene `package.json`:

```powershell
npm install konva react-konva yjs y-protocols
```

`konva` y `react-konva` proporcionan la escena 2D; `yjs` y `y-protocols` son piezas para diseñar la colaboración, no un servidor de salas ya configurado. Comprueba las licencias efectivas de las dependencias con el proceso de revisión del proyecto.

Verifica la combinación con React y los tipos:

```powershell
npm run build
```

Primero crea una prueba pequeña en una ruta o componente aislado: un `Stage`, una capa, una ficha arrastrable, texto, una imagen y selección. No sustituyas todavía `Room.tsx`.

Ejemplo mínimo de escena local:

```tsx
import { useState } from 'react'
import { Layer, Rect, Stage, Transformer } from 'react-konva'

export function BoardPrototype() {
	const [position, setPosition] = useState({ x: 80, y: 80 })
	const [selected, setSelected] = useState(false)

	return (
		<Stage width={window.innerWidth} height={window.innerHeight}>
			<Layer>
				<Rect
					x={position.x}
					y={position.y}
					width={120}
					height={80}
					fill="#f97316"
					draggable
					onClick={() => setSelected(true)}
					onDragEnd={(event) => setPosition(event.target.position())}
				/>
				{selected && <Transformer />}
			</Layer>
		</Stage>
	)
}
```

Este ejemplo **no** implementa persistencia, selección real del nodo por el `Transformer`, límites del lienzo, ratón táctil ni colaboración; sirve solo para validar que el paquete compila y se integra con el proyecto.

## Fase 3: definir el formato de documento y páginas

Antes de crear todas las herramientas:

1. Define tipos serializables propios: `BoardDocument`, `BoardWorkbook`, `BoardPage` y una unión discriminada `BoardItem`. La implementación inicial está en `shared/boardData.ts`.
2. Usa IDs estables creados por la aplicación. No serialices instancias de `Konva.Node`, imágenes HTML ni elementos `<video>`.
3. Guarda las propiedades necesarias para recrear una escena: `id`, `pageId`, tipo, `x`, `y`, rotación, escala, orden, bloqueo y propiedades específicas.
4. Modela primero los libros/pestañas y luego las páginas de cada libro. Los IDs no dependen de la posición, así que los elementos siguen apuntando a la página correcta al reordenar.
5. Define una conversión entre el modelo serializable y los componentes `react-konva`. `client/boardItemRenderModel.ts` filtra los elementos por página y los transforma en descriptores de escena ordenados por capa; el cargador de imágenes/vídeos y la interacción del editor se completan en las fases 4 y 5. Mantén las operaciones del lienzo en un módulo/servicio y no disperses escrituras directas a Yjs por todos los componentes.
6. Añade validación de datos al cargar documentos. `parseBoardDocument` valida versión, campos, geometría e IDs/referencias. `shared/rpgData.ts` todavía usa validadores de tldraw para la campaña; reemplázalos por validadores independientes antes de retirar esos paquetes en la fase 9.

Para minimizar conflictos en Yjs, sincroniza elementos por ID y actualizaciones pequeñas. No sincronices un snapshot completo en cada movimiento de ratón: agrupa las actualizaciones de arrastre y define cuándo persisten.

El libro y la página seleccionados no forman parte del documento compartido: cada participante mantiene su propia navegación en `BoardViewState`. Los libros y todas sus páginas/contenidos sí son compartidos.

## Fase 4: construir las funciones del editor

Implementa las funciones en este orden, probándolas antes de sumar más:

1. Vista de página con coordenadas de mundo, zoom y desplazamiento.
2. Añadir, seleccionar, mover, redimensionar, bloquear y borrar elementos.
3. Herramientas de texto, formas y dibujo libre que realmente use el grupo.
4. Capas y agrupación si son necesarias para las fichas RPG.
5. Deshacer/rehacer con un historial de acciones del modelo, no con snapshots completos por cada evento de puntero.
6. Atajos, teclado, accesibilidad y estados vacíos/cargando.

Puntos que Konva no resuelve automáticamente:

- Convertir coordenadas de pantalla a coordenadas de la página cuando hay zoom y pan.
- Evitar que el movimiento/zoom del lienzo se active al editar texto o usar controles del panel.
- Implementar caja de selección, selección múltiple, transformación, orden de capas y gestos táctiles.
- Editar texto con teclado, selección, cursor e IME. Normalmente se superpone un `<textarea>` HTML sincronizado con el texto Konva.
- Mantener fluida una escena con muchas formas, imágenes, vídeos y participantes.

El prototipo local está en `Konva/BoardEditor.tsx` y se puede abrir en `/Konva/`. Presenta la ruta `+/Libro/Página`; los menús de libros y páginas permiten cambiar, crear y renombrar, y la navegación es local a cada participante. El canvas permite pan/zoom, crear rectángulos, elipses, trazos y texto, seleccionar/mover/redimensionar/girar, bloquear/desbloquear y borrar elementos, además de deshacer/rehacer local. Las herramientas permanecen activas para crear varios elementos seguidos; `V`, `R`, `O`, `D` y `T` cambian de herramienta. El texto se edita en línea con un área de texto superpuesta. La ruta experimental ya incluye carga/pegado/arrastre de imágenes y vídeos, tarjetas de enlaces, colaboración Yjs y un panel RPG conectado mediante `BoardApi`. El historial de edición del lienzo sigue siendo local, basado en snapshots limitados a 50 cambios; la campaña y sus tiradas sí se comparten. Aún faltan selección múltiple, capas manuales, agrupación y optimización de la persistencia Yjs para documentos grandes.

## Fase 5: imágenes, pegado, vídeo y enlaces

1. Reutiliza `shared/uploadPolicy.ts` como fuente de límites.
2. Crea un servicio de assets que suba el archivo a `/api/uploads/:uploadId` y devuelva una referencia serializable.
3. Implementa por separado:
   - Selector de archivo.
   - Arrastrar y soltar desde el sistema.
   - Pegado desde portapapeles y sus errores/permisos.
   - Resolución de URL y estado de carga.
4. Conserva los handlers de `worker/assetUploads.ts` si la política de almacenamiento sigue siendo válida. Mantén controles de tamaño, tipo MIME y cabeceras; no confíes solo en la validación del navegador.
5. Para vídeos, crea un elemento HTML `<video>` y úsalo como fuente de un `Konva.Image`, actualizando el dibujo durante la reproducción. Define también pausa/reproducción, limpieza del elemento, errores de carga y qué sucede al cambiar de página. El vídeo puede requerir una superposición HTML en vez de ser tratado como una imagen normal.
6. Decide si los enlaces de vídeo externos son vistas previas/reproductores o si se deben subir como archivos. `client/getBookmarkPreview.tsx` y `/api/unfurl` pueden conservarse como base para obtener metadatos de enlaces, pero habrá que cambiar el tipo de retorno para que no dependa de `TLAsset`.

Los objetos de vídeo no suelen exportarse como un fotograma dinámico en una imagen de la pizarra. Las políticas del navegador también pueden impedir autoplay con sonido.

## Fase 6: colaboración y persistencia

1. Implementa primero un documento Yjs en dos pestañas locales y verifica actualizaciones concurrentes.
2. Define mensajes WebSocket, identificación de sala, conexión, desconexión, reintentos, awareness/presencia y límites de tamaño.
3. Sustituye `TLSocketRoom` por un servicio compatible con Yjs. El `Durable Object` puede seguir siendo el anfitrión, pero debe implementar el protocolo y persistir las actualizaciones Yjs; conservar el mismo nombre o ruta no hace que el protocolo sea compatible.
4. Actualiza el binding de Durable Objects en `wrangler.toml` y la configuración/generación de tipos de Cloudflare según el nuevo nombre de la clase.
5. Persiste cambios de manera duradera y prueba arranque en frío, hibernación/reconexión, dos participantes editando a la vez y recuperación tras reiniciar.
6. Si la lista de páginas es compartida, sincronízala como parte del documento. Define explícitamente si cambiar la pestaña activa se sincroniza o es una preferencia local.

`client/pages/Room.tsx` tendrá que dejar de llamar a `useSync` y renderizar el nuevo componente de sala. `worker/worker.ts` puede conservar `/api/connect/:roomId`, pero deberá dirigirlo al nuevo protocolo.

La ruta Konva experimental ya tiene conexión WebSocket/Yjs, presencia, reconexión y persistencia mediante un Durable Object separado. Se ha comprobado sincronización entre dos clientes, incluyendo elementos de pizarra y cambios de campaña. El servidor persiste un snapshot Yjs actualizado con los mensajes; antes de activarlo para documentos grandes hay que medir y optimizar escrituras, límites de tamaño y recuperación tras hibernación/reinicio. La ruta y el Durable Object de tldraw permanecen intactos para rollback.

## Fase 7: conectar el panel RPG

Introduce una interfaz del producto, por ejemplo `BoardApi`, para que el panel no dependa de Konva directamente. Debe cubrir solo las operaciones necesarias: consultar selección, añadir/actualizar/borrar un elemento, obtener su posición y suscribirse a eventos relevantes.

Luego refactoriza:

- `client/RpgPanel.tsx`: hoy recibe `Editor`, escucha eventos del editor, sube assets a través de `editor.uploadAsset` y crea/agrupa formas.
- `client/useRpgCanvasSync.ts` y `client/rpgEnemyCanvas.ts`: reescribe la sincronización de fichas, capas HP/CA, grupos, imágenes y condiciones sobre el modelo nuevo.
- `client/useRpgCombatActions.ts`: conserva el cálculo de las acciones, pero sustituye la creación de condiciones visuales y referencias a formas.
- `client/RpgConditionShape.tsx` y `shared/rpgConditionShapeSchema.ts`: eliminarlos o reemplazarlos por elementos y validadores propios.
- `client/RpgQuickToolbar.tsx`: sustituir los componentes del toolbar de tldraw por controles React del proyecto.

### Clic en `+X` y expresiones de dados

`Konva.Text` no ofrece la misma API de texto rico y selección por carácter que el editor actual. El prototipo reconoce al hacer clic un bono como `+5`, una expresión como `1d20+5` o un texto de ficha compatible como `Percepción +5`; la tirada se añade al historial compartido. También reconoce macros de ataque con bono cuando el texto coincide con el nombre de la macro. Los elementos con `rollExpression` explícito usan ese campo.

La limitación se mantiene para textos que contengan varios valores interactivos o expresiones en medio de un párrafo: el editor no calcula aún zonas por subcadena. Para esos casos, representa cada valor como elemento separado con un campo estructurado (por ejemplo, `rollExpression: "1d20+5"`). La ruta tldraw sigue disponible; esta integración no implica retirar dependencias ni migrar datos existentes.

## Fase 8: migrar datos y activar el nuevo cliente

1. Implementa un conversor desde las exportaciones tldraw hacia el nuevo `BoardDocument` y los datos de campaña.
2. Mapea IDs, páginas, coordenadas, grupos, imágenes y capas RPG. Documenta elementos que no se puedan convertir y no elimines los originales.
3. Prueba conversiones con copias de salas reales; verifica recuentos, posiciones, referencias y assets.
4. Mantén el cliente viejo disponible para rollback mientras validas el nuevo.
5. Migra primero una sala de prueba. Despliega la nueva versión solo cuando exportación, carga y sincronización funcionen juntas.

No permitas que el cliente nuevo intente interpretar silenciosamente documentos con el formato anterior. Usa una versión explícita del documento y muestra un error/mensaje de migración cuando no sea compatible.

## Fase 9: retirar tldraw

Solo después de que no haya imports ni uso de sus APIs:

1. Sustituye las referencias de `client/index.css` a `tldraw/tldraw.css`.
2. Retira `Tldraw`, `useSync`, `Editor`, `TLStore`, `TLRecord`, `TLAssetStore`, IDs/helpers y shapes de tldraw de los archivos del cliente.
3. El modelo compartido de RPG ya no importa `@tldraw/validate` ni `@tldraw/tlschema`; la validación del registro de rollback está aislada en `shared/rpgTldrawSchema.ts`. El esquema `rpg_condition` y la sala heredada siguen acoplados temporalmente a tldraw hasta completar su retirada.
4. Sustituye `worker/TldrawDurableObject.ts` y elimina el esquema/protocolo de `@tldraw/sync-core`.
5. Actualiza el binding del Worker y los tipos generados de Cloudflare.
6. Retira las dependencias directas:

```powershell
npm uninstall tldraw @tldraw/sync @tldraw/sync-core @tldraw/tlschema
```

7. Busca restos y comprueba el árbol de dependencias:

```powershell
rg -n '@tldraw/|tldraw/tldraw\.css|from .tldraw.' client shared worker package.json package-lock.json
npm ls --all
```

Si `rg` encuentra imports o `npm ls --all` muestra dependencias de tldraw, resolverlas antes de dar la migración por terminada. `package-lock.json` se actualiza con los comandos de npm; no se edita a mano.

## Verificación y criterios de aceptación

Ejecuta los comandos existentes:

```powershell
npm run build
npm test
npm run lint
```

Además, valida manualmente con dos navegadores y al menos dos páginas:

- Ambas personas ven los cambios en tiempo real; reconexión y recarga recuperan la sala.
- Crear, cambiar nombre, reordenar y cambiar de página no mezcla elementos.
- Dibujo, selección, movimiento, zoom, texto y borrar funcionan con ratón y, si aplica, táctil.
- Pegar/soltar/subir imágenes y vídeos respeta los límites y persiste tras volver a entrar.
- Los clics en bonos/expresiones tiran el dado correcto y el historial de campaña se sincroniza una sola vez.
- HP, CA, condiciones, macros e iniciativa actualizan panel y representación visual sin duplicados.
- El conversor informa de datos que no puede migrar y no borra el documento antiguo.

## Fuentes de referencia

- [react-konva: documentación oficial](https://konvajs.org/docs/react/index.html)
- [React-Konva: licencia MIT](https://github.com/konvajs/react-konva/blob/master/LICENSE)
- [Yjs: repositorio y licencia](https://github.com/yjs/yjs)

La licencia debe revisarse para las versiones instaladas y sus dependencias transitivas antes de producción. Esta guía es un plan técnico, no asesoramiento legal ni una implementación ya migrada.
