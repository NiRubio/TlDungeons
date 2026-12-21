# Arquitectura actual de TLDungeons

## Estado

La aplicación utiliza actualmente una única arquitectura basada en React,
Konva, Yjs y Cloudflare Workers. La ruta activa es:

```text
/board/:roomId
```

La arquitectura anterior no llegó a desplegarse en la cuenta de Cloudflare
utilizada para este proyecto. Por tanto, no hay salas remotas antiguas,
documentos ni assets que exportar antes de la retirada. La compatibilidad con
el protocolo anterior se ha eliminado del código activo.

## Flujo general

```text
Navegador
  |
  | HTTPS / WebSocket
  v
Cloudflare Worker
  |-- cliente Vite compilado
  |-- /api/board/:roomId
  |-- /api/uploads/:uploadId
  |-- /api/unfurl
  v
BoardYjsDurableObject
  |-- documento Yjs en memoria
  |-- snapshot persistido en SQLite Durable Object
  |-- presencia y difusión WebSocket
```

## Cliente

### Entrada y navegación

- [client/main.tsx](../client/main.tsx) registra la raíz y la ruta
  `/board/:roomId`.
- [client/pages/Root.tsx](../client/pages/Root.tsx) crea o recupera un
  identificador local y redirige siempre a la ruta Konva.
- [client/pages/KonvaRoom.tsx](../client/pages/KonvaRoom.tsx) compone la
  pizarra, la conexión Yjs y el panel RPG.

### Pizarra

- [Konva/BoardEditor.tsx](../Konva/BoardEditor.tsx) dibuja la escena y gestiona
  herramientas, selección, movimiento, transformación, páginas y zoom.
- [shared/boardData.ts](../shared/boardData.ts) contiene el modelo serializable
  de libros, páginas y elementos.
- Los elementos RPG se vinculan mediante `rpgEntityId`.
- Los overlays de CA, vida y condiciones son derivados y no se persisten como
  elementos independientes.

### RPG

- [client/KonvaRpgPanel.tsx](../client/KonvaRpgPanel.tsx) gestiona enemigos,
  personajes, iniciativa, macros, dados, condiciones e historial.
- [shared/rpgData.ts](../shared/rpgData.ts) contiene exclusivamente el modelo
  de dominio RPG.
- Las entidades vinculadas a la pizarra utilizan `boardItemId`.
- Las reglas de combate están separadas en [client/rpgCombat.ts](../client/rpgCombat.ts).

## Documento compartido

Cada sala mantiene un `Y.Doc` con estos mapas principales:

```text
board       -> id y versión del documento
workbooks   -> libros/pestañas
pages       -> páginas ordenadas
items       -> elementos de la pizarra
rpg         -> campaña RPG serializada
```

[client/useYjsBoard.ts](../client/useYjsBoard.ts) gestiona:

- conexión WebSocket;
- sincronización inicial;
- actualizaciones remotas y locales;
- presencia de participantes;
- reconexión;
- persistencia local del estado recibido;
- deshacer y rehacer mediante `Y.UndoManager`.

Las actualizaciones del cliente se marcan con un origen local para que el
historial colaborativo no mezcle cambios remotos con deshacer local.

## Servidor

- [worker/worker.ts](../worker/worker.ts) expone las rutas HTTP y WebSocket.
- [worker/BoardYjsDurableObject.ts](../worker/BoardYjsDurableObject.ts) aloja
  una sala por `roomId`, valida actualizaciones, difunde cambios y guarda el
  snapshot Yjs.
- [shared/boardYjs.ts](../shared/boardYjs.ts) serializa, lee y valida el
  documento compartido.
- Las actualizaciones se aplican primero sobre una copia del documento; si la
  validación o la persistencia fallan, el documento activo no se modifica.

## Assets

- [worker/assetUploads.ts](../worker/assetUploads.ts) valida tamaño y tipo MIME
  en el servidor.
- El binding actual es `TLDUNGEONS_BUCKET`.
- El bucket de producción previsto es `tldungeons-assets`.
- El bucket de preview es `tldungeons-assets-preview`.
- El documento compartido guarda URLs y metadatos, nunca los bytes del asset.

## Configuración de Cloudflare

[wrangler.toml](../wrangler.toml) contiene actualmente:

- Worker: `tldungeons`;
- Durable Object: `BoardYjsDurableObject`;
- migración inicial del Durable Object Yjs;
- binding R2 `TLDUNGEONS_BUCKET`;
- dominio personalizado pendiente de configurar;
- fallback SPA para los assets compilados.

No se ha desplegado todavía el Worker en producción. El desarrollo local se
ejecuta con:

```powershell
npm run dev
```

La URL local es:

```text
http://localhost:5173/board/test-room
```

## Validación actual

La base técnica se valida actualmente con:

```powershell
npm run typecheck
npm run lint -- --max-warnings=0
npm test -- --run
npm run build:konva
```

Resultado de la última validación: 49 tests correctos, sin errores de
TypeScript ni ESLint y build Konva correcto. El build mantiene únicamente un
aviso de tamaño del chunk principal de la pizarra.

## Versionado y comprobación de actualizaciones

La versión actual de la aplicación es `0.6`, definida en
[client/appVersion.ts](../client/appVersion.ts) y reflejada en
`package.json`. Al abrir una sala, [client/VersionUpdateNotice.tsx](../client/VersionUpdateNotice.tsx)
consulta la release pública más reciente de GitHub mediante:

```text
https://api.github.com/repos/NiRubio/TlDungeons/releases/latest
```

Si la release tiene una etiqueta superior a la versión instalada, aparece un
aviso con un enlace a la página de la release. La comprobación no utiliza
tokens ni bloquea el arranque si GitHub no responde o todavía no existe una
release publicada.

### Qué configurar en GitHub

Para publicar la versión inicial:

1. Entra en el repositorio `NiRubio/TlDungeons`.
2. Abre **Releases** y pulsa **Draft a new release**.
3. Crea una etiqueta `v0.6.0` si quieres publicar esta versión inicial.
4. Escribe las notas y publica la release.

Para la siguiente versión:

1. Cambia `APP_VERSION` en [client/appVersion.ts](../client/appVersion.ts), por
   ejemplo a `0.7`.
2. Actualiza también la versión de `package.json` a `0.7.0`.
3. Ejecuta las validaciones y el build.
4. Publica una release de GitHub con la etiqueta `v0.7.0`.

La aplicación instalada como `0.6` detectará automáticamente `v0.7.0` o una
versión superior. No hace falta configurar secretos, acciones ni tokens para
esta comprobación mientras el repositorio y sus releases sean públicos.

## Configurar un dominio más adelante

El proyecto puede seguir funcionando en localhost mientras se termina el
desarrollo. Cuando se quiera publicar con un dominio, hay dos opciones.

### Dominio mediante Cloudflare Workers

1. Añadir el dominio a la cuenta de Cloudflare.
2. Elegir un subdominio, por ejemplo `rpg.example.com`.
3. Configurar el DNS del dominio en Cloudflare y eliminar registros que entren
   en conflicto.
4. Añadir en [wrangler.toml](../wrangler.toml):

   ```toml
   [[routes]]
   pattern = "rpg.example.com"
   custom_domain = true
   ```

5. Ejecutar el despliegue desde `tldungeons/`:

   ```powershell
   npm run build:konva
   npx wrangler deploy
   ```

6. Comprobar la sala en:

   ```text
   https://rpg.example.com/board/sala-prueba
   ```

Cloudflare gestiona HTTPS y el enrutamiento del Worker. El DNS debe apuntar a
Cloudflare y el dominio debe estar autorizado en la cuenta correcta.

### DNS hacia un servidor propio

Si se decide alojar la aplicación en un servidor propio, el DNS solo dirige el
nombre; el servidor debe proporcionar toda la infraestructura:

1. Crear un registro `A` o `AAAA`, o un `CNAME`, para el subdominio elegido.
2. Servir el frontend compilado de `dist/client` mediante un proxy inverso.
3. Mantener un proceso de servidor para `/api/board/:roomId` y las conexiones
   WebSocket.
4. Sustituir `BoardYjsDurableObject` por un servidor Yjs compatible que
   persista cada sala en SQLite, PostgreSQL u otro almacenamiento fiable.
5. Sustituir R2 por almacenamiento local, S3 o MinIO, manteniendo las rutas de
   subida y descarga o adaptando el cliente.
6. Configurar HTTPS/WSS con un certificado válido.
7. Configurar reinicio automático, logs, firewall y copias de seguridad.
8. Probar sincronización, reconexión y recuperación después de reiniciar el
   servidor.

El frontend compilado por sí solo no sustituye al Worker ni al Durable Object:
la colaboración, los assets y la persistencia necesitan esos servicios. La
alternativa de servidor propio requiere implementar esa infraestructura antes
de cambiar el DNS.

## Estado de la fase 6

La retirada del código anterior está completada. No hay exportación pendiente
porque no existen datos antiguos desplegados en la cuenta revisada. Queda como
trabajo de producción configurar el dominio, desplegar y realizar una prueba
final de sincronización con varios clientes.

Las menciones históricas del proceso de migración se conservan únicamente en
la documentación de planificación y migración.
## AplicaciÃ³n de escritorio para Windows

El proyecto incluye un empaquetado Electron para generar un instalador `.exe`.
El ejecutable contiene el frontend compilado, pero las salas, WebSocket y
subidas siguen dependiendo del Worker desplegado. La URL del backend se puede
cambiar desde el botÃ³n **Servidor** dentro de la aplicaciÃ³n.

Comandos:

```powershell
npm run desktop:run
npm run desktop:build
npm run desktop:build:portable
```

El valor inicial para el ejecutable es `http://localhost:8787`. Antes de
distribuirlo, despliega el Worker y configura desde **Servidor** su URL HTTPS.
La aplicaciÃ³n de escritorio actual muestra las nuevas releases, pero todavÃ­a
requiere instalar manualmente el nuevo `.exe`.
