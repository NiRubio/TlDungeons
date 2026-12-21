# TlDungeons

## Migración de tldraw a Konva

El proyecto está migrando progresivamente el editor de pizarra de **tldraw** a
**Konva** mediante React y `react-konva`. La implementación nueva mantiene una
experiencia colaborativa, pero usa un modelo propio (`BoardDocument`) y
sincronización Yjs. Ambas rutas se mantienen en paralelo mientras se validan
las salas existentes.

- **Ruta nueva (Konva):** `/board/:roomId`.
- **Ruta heredada (tldraw):** `/:roomId`.
- **Documentación técnica:** [Docs/MIGRACION_KONVA.md](./Docs/MIGRACION_KONVA.md).
- **Guía de producción:** [Docs/GUIA_DESPLIEGUE_PRODUCCION.md](./Docs/GUIA_DESPLIEGUE_PRODUCCION.md).
- **Plan de trabajo:** [Docs/TrabajoPdf.md](./Docs/TrabajoPdf.md).

La ruta Konva incluye pizarra, páginas, formas, texto, imágenes, vídeos,
presencia, reconexión, persistencia Yjs y panel RPG. Los documentos guardados
por tldraw no son automáticamente compatibles con `BoardDocument`; la
conversión de salas existentes debe hacerse de forma explícita antes de retirar
la ruta heredada.

TlDungeons es una pizarra colaborativa basada en tldraw con un compañero de rol integrado. Cada sala comparte la pizarra y los datos de la partida en tiempo real para que el grupo pueda dibujar, gestionar enemigos y consultar las tiradas desde la misma URL.

## Funciones

- **Pizarra multijugador:** dibujo y cambios sincronizados en tiempo real.
- **Panel RPG:** se puede ocultar por completo; sus secciones y el historial de tiradas se pueden contraer por separado.
- **Dados y macros:** tiradas visibles en la pizarra durante unos segundos y registradas en un historial de tamaño limitado. Se admiten dados d4, d6, d8, d12, d20 y d100, por ejemplo `2d6+3` o `1d20-2`; se permiten hasta 100 dados por término.
- **Iniciativa:** lista compartida de participantes y control del turno actual.
- **Enemigos:** fichas con nombre, CA, HP actual/máximo e imagen. La CA y la barra de vida se muestran en el panel y en la ficha agrupada de la pizarra. Los cambios de HP actualizan ambas vistas.
- **Imágenes de enemigos:** selecciona una ficha y pega una imagen del portapapeles, o usa el selector de archivo del enemigo. La imagen se recorta para cubrir la ficha y permanece agrupada con ella; el límite de carga del panel es 10 MB.
- **Niebla de guerra:** permite añadir un rectángulo semitransparente a la pizarra.

## Empezar

Se necesita Node.js compatible con las versiones instaladas en `package.json` para desarrollo. El proyecto conserva Cloudflare Workers, Durable Objects y R2 como backend actual. El modo local no requiere una cuenta de Cloudflare; para desplegar recursos en Cloudflare sí se necesita una cuenta y configurar los recursos propios.

```bash
npm install
```

Vite muestra la URL local al iniciar (normalmente `http://localhost:5173`).
Ejecuta los comandos desde `tldungeons/`:

```bash
# Versión nueva basada en Konva (por defecto)
npm run dev

# Versión heredada basada en tldraw
npm run tld
```

El build de producción usa Konva explícitamente:

```bash
npm run build:konva
npx wrangler deploy
```

`npm run build` es un alias de `build:konva`. `npm run build:tld` se conserva
únicamente para validar temporalmente la ruta heredada.

Para probar la versión **Konva**, abre:

```text
http://localhost:5173/board/test-room
```

`test-room` es solo un ejemplo: sustitúyelo por el `roomId` que quieras
compartir. Todos los participantes deben abrir la misma ruta `/board/<roomId>`.
Al ejecutar `npm run tld`, la raíz `/` redirige a la ruta heredada
`/<roomId>`.

Comandos disponibles:

```bash
npm run build    # comprobación TypeScript y compilación de producción
npm run preview  # sirve localmente la compilación
```

## Arquitectura y sincronización

Las referencias a `Room.tsx`, `RpgPanel.tsx` y `TldrawDurableObject.ts` que
aparecen más abajo describen la ruta heredada. Para la migración activa usa
`KonvaRoom`, `Konva/BoardEditor`, `useYjsBoard` y `BoardYjsDurableObject`.
Esto permite mantener el cliente anterior disponible durante el cambio sin
mezclar los formatos de documento.

- `client/main.tsx` configura la ruta heredada `/:roomId` y la ruta nueva de Konva `/board/:roomId`.
- `client/pages/Room.tsx` mantiene la integración heredada de tldraw.
- `client/pages/KonvaRoom.tsx` monta el editor Konva y el panel RPG.
- `Konva/BoardEditor.tsx` implementa la escena y la interacción de la pizarra.
- `client/useYjsBoard.ts` sincroniza el `BoardDocument` y la campaña RPG mediante Yjs.
- `client/RpgPanel.tsx` implementa los controles RPG, la creación y sincronización de fichas de enemigo y las capas de CA/HP de la pizarra.
- `shared/rpgData.ts` define y valida los datos compartidos de campaña, enemigos, macros, iniciativa e historial.
- `client/multiplayerAssetStore.tsx` conecta la carga de assets de la ruta heredada tldraw con el Worker.
- `worker/worker.ts` expone las rutas HTTP; los Durable Objects correspondientes mantienen las salas tldraw y Konva; `worker/assetUploads.ts` gestiona las cargas y descargas.

Cada sala se identifica por `roomId`. En el backend actual, el Worker dirige la conexión WebSocket a un Durable Object de Cloudflare; este guarda el documento compartido en su almacenamiento SQLite y distribuye los cambios a los participantes. La campaña RPG se registra como un custom record de ámbito documento dentro del mismo store sincronizado, de modo que no tiene un almacenamiento separado de la pizarra.

Los enemigos se guardan en la campaña con los IDs de las shapes que componen su ficha. Nombre, imagen, CA, etiqueta de HP y barra de vida son shapes de tldraw agrupadas; la vida actual se obtiene de un único dato compartido del enemigo y se refleja en ambos lados. Al cargar la sala, el panel repara las capas antiguas que falten o tengan que migrarse.

El nombre del jugador se guarda en `localStorage` del navegador. La campaña, las tiradas y el contenido de la pizarra se sincronizan entre los participantes de la sala.

## Multijugador y acceso online

### Cómo se conectan las personas

Cada sala vive en una URL `/<roomId>`. La página incluye el botón **Copy link**, que copia la URL actual para compartirla manualmente por chat, correo o cualquier otro medio. No hace falta descargar la aplicación: si el anfitrión sirve la web en una máquina accesible por la VPN, los participantes conectados a esa VPN abren el enlace en un navegador.

Al entrar en la misma URL, el cliente de [client/pages/Room.tsx](./client/pages/Room.tsx) conecta el documento mediante WebSocket a `/api/connect/:roomId`. En la implementación actual, el Worker usa el identificador de sala para dirigir esa conexión a un Durable Object de Cloudflare. Para el objetivo WireGuard habrá que sustituir ese backend por un servidor autoalojado que gestione las conexiones y persista cada sala. Se comparte la pizarra y el registro RPG de campaña; el nombre del jugador y otros estados de presentación locales no se comparten.

### Desarrollo y despliegue actual

- **Desarrollo Konva (`npm run dev`):** arranca Vite en modo `konva` y la raíz redirige a `/board/<roomId>`.
- **Desarrollo tldraw (`npm run tld`):** arranca Vite en modo `tld` y la raíz redirige a `/<roomId>`.
- En ambos casos `localhost` solo es accesible desde el ordenador anfitrión; el script Vite usa `--host`, así que otros dispositivos de la LAN pueden probarlo mediante la IP del anfitrión si el firewall lo permite. Todos deben abrir esa misma dirección y el mismo `roomId`.
- **Cloudflare (actual):** la producción usa Worker, Durable Objects y R2. La configuración actual de `wrangler.toml` conserva el dominio y los nombres de buckets de la plantilla y debe configurarse con recursos propios antes de desplegar.
- **WireGuard (posible alternativa futura):** no forma parte del despliegue actual; requeriría reemplazar el backend y almacenamiento de Cloudflare por servicios autoalojados.
- **Invitaciones:** actualmente se comparte el enlace manualmente con **Copy link**. No hay cuentas, envío de invitaciones, sala de espera ni gestión de miembros.

### Acceso y privacidad actuales

El `roomId` identifica la sala, pero no es un permiso ni un inicio de sesión. El endpoint actual no comprueba una lista de invitados ni una identidad; cualquier persona que pueda alcanzar el Worker y conozca el enlace podrá editar la pizarra. El uso previsto es entre amigos y sin login de aplicación, así que para limitar técnicamente el acceso el despliegue debe quedar detrás de una restricción de red. Compartir un enlace secreto por sí solo no da privacidad.

Los roles de director y jugador quedan para una fase futura. Las reglas —por ejemplo, permitir solo al director crear enemigos o modificar la niebla de guerra— tendrán que validarse en el servidor antes de aceptar cambios del documento. Ocultar botones en el cliente no sería suficiente, ya que el cliente sincroniza directamente las formas con la sala.

### Posible alternativa futura: servidor por WireGuard

WireGuard proporciona una red privada entre los dispositivos, pero no ejecuta la aplicación ni sincroniza la partida por sí mismo. Un futuro servidor anfitrión tendría que ejecutar el frontend, el servicio de sincronización y el almacenamiento de imágenes.

**Esta topología no está implementada y no sustituye al despliegue Cloudflare que se conserva por ahora.** Si más adelante se decide migrar, habría que reemplazar las APIs de Cloudflare Workers, Durable Objects y R2.

Para llegar al objetivo habrá que:

1. **Autoalojar el frontend y la sincronización.** Servir el frontend compilado desde el anfitrión y sustituir el Durable Object por un servidor WebSocket compatible con el protocolo de sincronización de tldraw, que gestione las salas por `roomId`.
2. **Añadir persistencia local del servidor.** Guardar cada documento/sala en almacenamiento persistente —por ejemplo, SQLite— para que sobreviva a reinicios. No basta con mantener el estado solo en memoria.
3. **Reemplazar las cargas R2.** El endpoint `/api/uploads/:uploadId` debe guardar y servir imágenes desde disco persistente o un almacén compatible autoalojado, como MinIO, con límites, nombres seguros y copias de seguridad.
4. **Mantener una misma dirección de origen.** El navegador usa el origen de la página para conectarse al WebSocket y rutas `/api/...` para cargas y vistas previas. Una configuración de proxy inverso puede servir el frontend y dirigir esas rutas al backend.
5. **Configurar la VPN y el servidor.** Dar al anfitrión una dirección estable o DNS privado de WireGuard, limitar con firewall los puertos de la aplicación a la VPN y mantener el servicio activo. Es recomendable servir HTTPS/WSS con un certificado confiable; algunas funciones del navegador, incluido el acceso al portapapeles, requieren un contexto seguro.
6. **Probar desde varios pares de la VPN.** Verificar sala compartida, edición simultánea, reconexión, persistencia tras reiniciar el servidor y cargas/lecturas de imágenes.

Una vez montado, el anfitrión comparte una URL privada, por ejemplo `https://tldungeons.<dns-privado>/<roomId>`. Solo será accesible para dispositivos conectados a la VPN y autorizados por su configuración de red. El almacenamiento, las copias de seguridad y el tiempo de actividad dependerán del anfitrión.

## Imágenes y otros assets

Hay dos ubicaciones diferentes:

1. **Assets estáticos de la interfaz:** guárdalos en `public/images/`. Vite los sirve desde `/images/<nombre>`. Por ejemplo, el icono de CA es `public/images/CA.png` y se usa desde `/images/CA.png`. Consulta [public/images/README.md](./public/images/README.md).
2. **Imágenes subidas por los participantes:** `editor.uploadAsset` las envía a `/api/uploads/:uploadId`. El Worker actual las almacena en R2; si se implementa el servidor WireGuard en el futuro, ese endpoint deberá guardar en almacenamiento autoalojado. El documento sincroniza la referencia al asset, no los bytes de la imagen.

El Worker limita las subidas a 10 MB para imágenes y 50 MB para vídeos. Estos límites se aplican también en el servidor, no solo en los formularios del panel.

Para pegar una imagen en una ficha, primero selecciona la ficha del enemigo (o una de sus capas agrupadas) en la pizarra y pega. Si no hay una ficha seleccionada, el pegado normal de tldraw continúa sin cambios.

## Desarrollo y backend actual

El plugin de Cloudflare para Vite permite ejecutar y probar localmente el frontend y el Worker. El despliegue actual sigue en Cloudflare Workers, Durable Objects y R2. `wrangler.toml` todavía describe recursos de la plantilla original (incluidos su dominio de ejemplo y sus buckets): sustitúyelos por recursos propios antes de desplegar. La aplicación no incorpora login ni control de miembros; una URL Cloudflare pública no queda restringida a amigos por el hecho de compartirla solo con ellos.

## Aplicación de escritorio

**La aplicación todavía no tiene una versión de escritorio.** El repositorio no incluye Electron, Tauri ni scripts para generar instaladores. Convertirla es viable, pero empaquetar la interfaz no sustituye al backend multijugador: el cliente de escritorio tendría que conectarse al backend configurado (Cloudflare actualmente).

Opciones posibles:

- **Tauri:** empaquetado normalmente más ligero; usa el WebView del sistema y requiere preparar Rust y las herramientas nativas de cada plataforma.
- **Electron:** integración directa con el ecosistema web y Chromium incluido; suele generar aplicaciones más grandes, pero puede ser más sencillo si se necesitan APIs de escritorio o integraciones Node.
- **PWA instalable:** es el paso más sencillo para ofrecer una experiencia tipo aplicación desde el navegador, pero no genera por sí mismo los instaladores nativos tradicionales. Instalarla tampoco añade modo offline ni sincronización offline.

Antes de empaquetar habría que decidir cómo configurar el backend para la aplicación de escritorio. **Hay un ajuste técnico importante:** ahora mismo las direcciones del WebSocket en `client/pages/Room.tsx`, las cargas en `client/multiplayerAssetStore.tsx` y las vistas previas en `client/getBookmarkPreview.tsx` usan `window.location.origin` o rutas relativas `/api/...`. Eso funciona cuando el frontend y el backend comparten origen; un frontend empaquetado necesitaría una URL configurable del servidor y usarla de forma coherente para WebSocket, cargas y vistas previas. También habría que probar el acceso al portapapeles y a los assets estáticos en cada WebView objetivo.

Una versión de escritorio compartiría las mismas salas que la versión web y seguiría dependiendo de que el backend esté activo; el paquete no crearía el servidor ni haría de anfitrión automáticamente. Antes de distribuir instaladores también quedarían por hacer los iconos, la configuración de compilación por plataforma, firma de código, actualizaciones y pruebas en Windows/macOS/Linux.

## Licencia y atribución

Este proyecto parte de la plantilla de sincronización de tldraw. La plantilla se distribuye bajo la licencia MIT indicada en [LICENSE.md](./LICENSE.md), y el SDK de tldraw está sujeto a su [licencia propia](https://github.com/tldraw/tldraw/blob/main/LICENSE.md). El nombre y el logotipo de tldraw son marcas de tldraw Inc.; consulta sus [directrices de marcas](https://github.com/tldraw/tldraw/blob/main/TRADEMARKS.md).
