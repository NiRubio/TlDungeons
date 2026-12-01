# TlDungeons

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

Se necesita Node.js compatible con las versiones instaladas en `package.json` para desarrollo. El backend autoalojado previsto para WireGuard todavía no está implementado; no se necesita una cuenta de Cloudflare para el objetivo de despliegue descrito aquí.

```bash
npm install
npm run dev
```

Vite muestra la URL local al iniciar (normalmente `http://localhost:5173`). La ruta `/` redirige a una sala local guardada en el navegador. Para compartir una partida, comparte su URL `/<roomId>`; todos los participantes que abran la misma ruta se conectan a la misma sala.

Comandos disponibles:

```bash
npm run build    # comprobación TypeScript y compilación de producción
npm run preview  # sirve localmente la compilación
```

## Arquitectura y sincronización

- `client/main.tsx` configura las rutas: `/` y `/:roomId`.
- `client/pages/Room.tsx` conecta tldraw con el servicio de sincronización, registra el tipo de dato RPG y conecta el pegado de imágenes con el panel.
- `client/RpgPanel.tsx` implementa los controles RPG, la creación y sincronización de fichas de enemigo y las capas de CA/HP de la pizarra.
- `client/rpgData.ts` define y valida los datos compartidos de campaña, enemigos, macros, iniciativa e historial.
- `client/multiplayerAssetStore.tsx` conecta la carga de assets de tldraw con el Worker.
- `worker/worker.ts` expone las rutas HTTP; `worker/TldrawDurableObject.ts` mantiene las salas; `worker/assetUploads.ts` gestiona las cargas y descargas.

Cada sala se identifica por `roomId`. En el backend actual, el Worker dirige la conexión WebSocket a un Durable Object de Cloudflare; este guarda el documento compartido en su almacenamiento SQLite y distribuye los cambios a los participantes. La campaña RPG se registra como un custom record de ámbito documento dentro del mismo store sincronizado, de modo que no tiene un almacenamiento separado de la pizarra. Para el despliegue WireGuard habrá que sustituir las partes específicas de Cloudflare, como se detalla más abajo.

Los enemigos se guardan en la campaña con los IDs de las shapes que componen su ficha. Nombre, imagen, CA, etiqueta de HP y barra de vida son shapes de tldraw agrupadas; la vida actual se obtiene de un único dato compartido del enemigo y se refleja en ambos lados. Al cargar la sala, el panel repara las capas antiguas que falten o tengan que migrarse.

El nombre del jugador se guarda en `localStorage` del navegador. La campaña, las tiradas y el contenido de la pizarra se sincronizan entre los participantes de la sala.

## Multijugador y acceso online

### Cómo se conectan las personas

Cada sala vive en una URL `/<roomId>`. La página incluye el botón **Copy link**, que copia la URL actual para compartirla manualmente por chat, correo o cualquier otro medio. No hace falta descargar la aplicación: si el anfitrión sirve la web en una máquina accesible por la VPN, los participantes conectados a esa VPN abren el enlace en un navegador.

Al entrar en la misma URL, el cliente de [client/pages/Room.tsx](./client/pages/Room.tsx) conecta el documento mediante WebSocket a `/api/connect/:roomId`. En la implementación actual, el Worker usa el identificador de sala para dirigir esa conexión a un Durable Object de Cloudflare. Para el objetivo WireGuard habrá que sustituir ese backend por un servidor autoalojado que gestione las conexiones y persista cada sala. Se comparte la pizarra y el registro RPG de campaña; el nombre del jugador y otros estados de presentación locales no se comparten.

### Desarrollo local frente a uso por VPN

- **Desarrollo (`npm run dev`):** el frontend y el backend de desarrollo se ejecutan en el ordenador anfitrión. `localhost` solo es accesible desde ese ordenador; el script Vite usa `--host`, así que en principio otros dispositivos de la LAN o VPN pueden probarlo mediante la IP del anfitrión si el firewall lo permite. Todos deben abrir esa misma dirección y el mismo `roomId`. Es un modo de desarrollo, no el despliegue estable previsto.
- **Uso previsto (WireGuard):** una máquina anfitriona dentro de la VPN servirá el frontend y el backend autoalojado. Cada participante se conecta a WireGuard y abre una dirección privada de esa máquina. No hace falta publicar la aplicación en Internet ni desplegarla en Cloudflare.
- **Invitaciones:** actualmente se comparte el enlace manualmente con **Copy link**. No hay cuentas, envío de invitaciones, sala de espera ni gestión de miembros.

### Acceso y privacidad actuales

El `roomId` identifica la sala, pero no es un permiso ni un inicio de sesión. El endpoint de conexión actual no comprueba una lista de invitados o una identidad autenticada. WireGuard restringe la conectividad a los pares autorizados en la VPN, pero no crea permisos dentro de la aplicación: cualquier par que pueda alcanzar el servidor y conozca la URL podría conectarse y editar la pizarra. Hay que configurar firewall y reglas de WireGuard para limitar el acceso al anfitrión; si se necesitan permisos por persona o por sala, también habrá que añadir autenticación/autorización a la aplicación.

### Objetivo: servidor privado accesible por WireGuard

WireGuard proporciona una red privada entre los dispositivos, pero no ejecuta la aplicación ni sincroniza la partida por sí mismo. El objetivo es tener un único ordenador o servidor anfitrión, siempre encendido y accesible por su IP o DNS privado de WireGuard, que ejecute el frontend, el servicio de sincronización y el almacenamiento de imágenes.

**Esta topología todavía no está implementada en el proyecto.** El backend actual depende de APIs de Cloudflare Workers, Durable Objects y R2. La configuración de [wrangler.toml](./wrangler.toml) y el plugin de Cloudflare para Vite forman parte de la plantilla heredada; no deben interpretarse como el despliegue de producción previsto.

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
2. **Imágenes subidas por los participantes:** `editor.uploadAsset` las envía a `/api/uploads/:uploadId`. En la implementación actual, el Worker las almacena en R2; en el servidor WireGuard previsto, ese endpoint deberá guardar en el almacenamiento autoalojado. El documento sincroniza la referencia al asset, no los bytes de la imagen.

Para pegar una imagen en una ficha, primero selecciona la ficha del enemigo (o una de sus capas agrupadas) en la pizarra y pega. Si no hay una ficha seleccionada, el pegado normal de tldraw continúa sin cambios.

## Desarrollo y backend actual

El plugin de Cloudflare para Vite permite ejecutar y probar localmente el frontend y el Worker actual. El Worker de producción usa Cloudflare Workers, Durable Objects y R2; `wrangler.toml` todavía describe esa infraestructura de plantilla. **No se planea usar Cloudflare como despliegue final.** El backend autoalojado para WireGuard aún debe implementarse; hasta entonces, el modo `npm run dev` sirve para desarrollo y pruebas.

## Aplicación de escritorio

**La aplicación todavía no tiene una versión de escritorio.** El repositorio no incluye Electron, Tauri ni scripts para generar instaladores. Convertirla es viable, pero empaquetar la interfaz no sustituye al backend multijugador: los clientes de escritorio tendrían que conectarse al servidor autoalojado dentro de la VPN.

Opciones posibles:

- **Tauri:** empaquetado normalmente más ligero; usa el WebView del sistema y requiere preparar Rust y las herramientas nativas de cada plataforma.
- **Electron:** integración directa con el ecosistema web y Chromium incluido; suele generar aplicaciones más grandes, pero puede ser más sencillo si se necesitan APIs de escritorio o integraciones Node.
- **PWA instalable:** es el paso más sencillo para ofrecer una experiencia tipo aplicación desde el navegador, pero no genera por sí mismo los instaladores nativos tradicionales. Instalarla tampoco añade modo offline ni sincronización offline.

Para este proyecto, primero conviene implementar y probar el backend autoalojado por WireGuard. Después, una versión Tauri o Electron podría empaquetar el frontend y conectarse al servidor privado. **Hay un ajuste técnico importante antes de empaquetar:** ahora mismo las direcciones del WebSocket en `client/pages/Room.tsx`, las cargas en `client/multiplayerAssetStore.tsx` y las vistas previas en `client/getBookmarkPreview.tsx` usan `window.location.origin` o rutas relativas `/api/...`. Eso funciona cuando el frontend y el backend comparten origen; un frontend empaquetado necesitaría una URL configurable del servidor VPN y usarla de forma coherente para WebSocket, cargas y vistas previas. También habría que probar el acceso al portapapeles y a los assets estáticos en cada WebView objetivo.

Una versión de escritorio conectada al anfitrión seguiría necesitando que el usuario esté conectado a WireGuard y que el servidor esté activo; compartiría las mismas salas que la versión web. El paquete de escritorio no crearía el servidor ni haría de anfitrión automáticamente. Antes de distribuir instaladores también quedarían por hacer los iconos, la configuración de compilación por plataforma, firma de código, actualizaciones y pruebas en Windows/macOS/Linux.

## Licencia y atribución

Este proyecto parte de la plantilla de sincronización de tldraw. La plantilla se distribuye bajo la licencia MIT indicada en [LICENSE.md](./LICENSE.md), y el SDK de tldraw está sujeto a su [licencia propia](https://github.com/tldraw/tldraw/blob/main/LICENSE.md). El nombre y el logotipo de tldraw son marcas de tldraw Inc.; consulta sus [directrices de marcas](https://github.com/tldraw/tldraw/blob/main/TRADEMARKS.md).
