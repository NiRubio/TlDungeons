# Guía de despliegue en producción

## 1. Objetivo

Esta guía describe el procedimiento recomendado para publicar la aplicación
TlDungeons en producción utilizando la ruta activa basada en **Konva**,
React, Yjs y Cloudflare Workers.

La aplicación no es únicamente un frontend estático. Además de servir la
interfaz de la pizarra, necesita:

- un endpoint HTTP para la aplicación y las rutas `/api`;
- conexiones WebSocket para sincronizar las salas en tiempo real;
- almacenamiento persistente para los documentos de las salas;
- almacenamiento de imágenes y vídeos subidos por los participantes.

La configuración actual utiliza Cloudflare Workers, Durable Objects y R2.
Cloudflare se incorporó inicialmente desde la plantilla de sincronización de
tldraw, pero la ruta Konva utiliza su propio documento Yjs mediante
`BoardYjsDurableObject`. La eliminación futura de tldraw no obliga a retirar
Cloudflare.

## 2. Arquitectura de producción

La arquitectura recomendada es la siguiente:

```text
Navegador
    |
    | HTTPS / WSS
    v
Cloudflare Worker + dominio personalizado
    |-- Assets estáticos de Vite
    |-- /api/board/:roomId -> BoardYjsDurableObject
    |-- /api/uploads/:uploadId -> R2
    |-- /api/unfurl -> Worker
    v
Durable Objects + SQLite
    |
    v
Documento de pizarra y campaña RPG de cada sala
```

La ruta Konva que se debe publicar es:

```text
https://DOMINIO/board/ROOM_ID
```

Por ejemplo:

```text
https://rpg.example.com/board/sala-prueba
```

El `roomId` forma parte de la dirección de la sala. No es una contraseña ni
un mecanismo de autenticación.

## 3. Requisitos previos

Antes de comenzar, se necesita:

1. Node.js compatible con las versiones declaradas en `package.json`.
2. Una cuenta de Cloudflare.
3. Un dominio controlado por la persona que realiza el despliegue.
4. Acceso para cambiar el DNS del dominio.
5. Una copia de seguridad de cualquier dato de producción existente.

El despliegue se debe realizar desde la carpeta que contiene el
`package.json` de la aplicación:

```powershell
cd C:\Users\nicol\Documents\Proyectos\TlDraw\tldungeons
npm install
```

## 4. Comprobaciones antes de publicar

Ejecuta todas las comprobaciones antes de modificar la configuración de
producción:

```powershell
npm run lint
npm test -- --run
npm run build
```

La compilación debe terminar sin errores. También se recomienda probar la
salida localmente:

```powershell
npm run preview
```

La validación debe incluir, como mínimo:

- abrir una sala mediante `/board/<roomId>`;
- conectar dos o más navegadores a la misma sala;
- mover y crear elementos de la pizarra simultáneamente;
- comprobar que la información permanece después de recargar;
- crear y modificar enemigos desde el panel RPG;
- pegar y cargar imágenes;
- comprobar la reconexión después de cerrar y volver a abrir el navegador;
- verificar que el portapapeles funciona en un contexto HTTPS.

## 5. Configurar Wrangler

La configuración de Cloudflare se encuentra en
[`wrangler.toml`](../wrangler.toml). La versión actual conserva nombres de la
plantilla original y no se debe publicar sin revisarla.

### 5.1 Nombre del Worker

Sustituye el nombre de plantilla por uno propio:

```toml
name = "tldungeons"
```

El nombre debe ser único dentro de la cuenta de Cloudflare y seguir las
restricciones de nombres de Workers.

### 5.2 Dominio personalizado

Sustituye la ruta de ejemplo por el dominio o subdominio que se vaya a usar:

```toml
[[routes]]
pattern = "rpg.example.com"
custom_domain = true
```

Se puede utilizar el dominio raíz, por ejemplo `example.com`, o un
subdominio, como `rpg.example.com`. El subdominio suele ser recomendable si
el dominio raíz ya sirve otra página.

El dominio debe estar añadido a Cloudflare y no debe tener un registro DNS
incompatible con el dominio personalizado. Cloudflare crea el certificado
HTTPS y el registro necesario cuando se configura correctamente el dominio.

### 5.3 Bucket de R2

El bucket actual también conserva nombres de la plantilla. Hay que crear un
bucket de producción y, opcionalmente, otro para pruebas:

```toml
[[r2_buckets]]
binding = "TLDRAW_BUCKET"
bucket_name = "tldungeons-assets"
preview_bucket_name = "tldungeons-assets-preview"
```

El nombre del binding `TLDRAW_BUCKET` puede mantenerse temporalmente porque
es el nombre que utiliza el código del Worker. Su nombre es histórico y se
puede renombrar más adelante como parte de la limpieza de tldraw, siempre que
se actualicen el Worker y la configuración generada.

No se deben utilizar buckets de prueba para producción ni borrar un bucket
existente sin haber realizado antes una copia de seguridad.

### 5.4 Durable Objects y migraciones

La clase que utiliza Konva es `BoardYjsDurableObject`. Las migraciones de
Durable Objects son permanentes: no se deben borrar ni reutilizar sus tags si
ya se ha desplegado una versión que contiene datos.

En una instalación nueva se debe conservar, como mínimo, la migración que
crea `BoardYjsDurableObject`:

```toml
[[migrations]]
tag = "v2"
new_sqlite_classes = ["BoardYjsDurableObject"]
```

Si se mantienen temporalmente las salas antiguas de tldraw, también se debe
conservar la clase y migración de `TldrawDurableObject`. Cuando tldraw se
retire definitivamente, se podrá limpiar esa parte en una migración separada
siguiendo la política de conservación de datos del proyecto.

## 6. Autenticarse y desplegar

Instala las dependencias y autentica Wrangler:

```powershell
npm install
npx wrangler login
```

Comprueba que la cuenta seleccionada es la correcta y que el dominio pertenece
a esa cuenta. A continuación, genera la compilación y despliega:

```powershell
npm run build:konva
npx wrangler deploy
```

El plugin de Cloudflare para Vite genera los assets del cliente y la
configuración de salida que Wrangler utiliza para publicar el Worker. No se
debe subir manualmente solo la carpeta `dist/client`, porque eso no publicaría
las rutas de WebSocket, Durable Objects ni las cargas de R2.

Después del despliegue, prueba una sala con una URL de producción:

```text
https://rpg.example.com/board/sala-prueba
```

## 7. Seguridad mínima antes de compartir el enlace

El `roomId` identifica una sala, pero actualmente no autentica al usuario ni
limita quién puede editarla. Por tanto, cualquier persona que conozca una URL
válida y pueda alcanzar el Worker podría intentar conectarse.

Antes de utilizar la aplicación fuera del grupo de confianza, se debe decidir
si se necesita:

- Cloudflare Access para restringir el dominio;
- autenticación propia de la aplicación;
- una lista de usuarios autorizados por sala;
- validación de permisos en el servidor;
- límites adicionales para tamaño y tipo de archivos;
- copias de seguridad y política de recuperación.

Ocultar botones en el cliente no sustituye a la validación del servidor.

## 8. Costes y límites

Para cuatro personas y un uso moderado, la aplicación puede mantenerse dentro
de los límites gratuitos de Cloudflare. El consumo dependerá principalmente
de:

- número y frecuencia de conexiones WebSocket;
- actividad de edición de las salas;
- cantidad y tamaño de imágenes y vídeos;
- operaciones de lectura y escritura de R2;
- número de solicitudes al Worker.

Los límites y precios pueden cambiar. Antes de activar la producción hay que
consultar la documentación oficial:

- [Precios de Workers y R2](https://developers.cloudflare.com/workers/platform/pricing/).
- [Precios de Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/).
- [Dominios personalizados de Workers](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

Se recomienda configurar alertas y límites de gasto en la cuenta de Cloudflare.

## 9. Plan de retirada de tldraw

La aplicación puede publicarse con la compatibilidad heredada mientras se
valida Konva. La retirada completa de tldraw debe hacerse después de confirmar
que no existen salas ni datos que dependan del formato antiguo.

El orden recomendado es:

1. Publicar y validar exclusivamente la ruta `/board/:roomId`.
2. Realizar una copia de seguridad de los datos antiguos.
3. Confirmar que todas las salas activas utilizan `BoardYjsDurableObject`.
4. Retirar la ruta antigua de tldraw.
5. Retirar `TldrawDurableObject` y su binding cuando no haya datos que conservar.
6. Eliminar las dependencias de tldraw del `package.json`.
7. Renombrar bindings y comentarios heredados, como `TLDRAW_BUCKET`, en una
   migración independiente.
8. Repetir las pruebas de build, sincronización, cargas y recuperación.

No se deben eliminar Durable Objects ni buckets únicamente porque ya no
aparezca una referencia en el código. Los datos remotos deben revisarse y
respaldarse previamente.

## 10. Alternativa: servidor propio

Si se decide utilizar directamente el servidor de un amigo, el frontend
compilado no es suficiente. También habría que reemplazar los servicios de
Cloudflare:

1. Ejecutar un servidor WebSocket compatible con el modelo Yjs actual.
2. Persistir cada sala en SQLite, PostgreSQL u otro almacenamiento fiable.
3. Implementar `/api/board/:roomId` y la gestión de reconexiones.
4. Sustituir R2 por almacenamiento local, S3 o MinIO.
5. Configurar un proxy inverso para el frontend, la API y WebSocket.
6. Activar HTTPS y WSS.
7. Configurar copias de seguridad, reinicio automático, logs y firewall.
8. Probar persistencia después de reiniciar el servidor.

Esta alternativa requiere desarrollo adicional y no está implementada todavía.
El despliegue con Cloudflare es actualmente el camino con menos cambios en el
código.

## 11. Lista final de aceptación

La versión se puede considerar preparada para producción cuando se cumpla
todo lo siguiente:

- [ ] El dominio personalizado abre la ruta `/board/:roomId`.
- [ ] HTTPS funciona sin advertencias del navegador.
- [ ] Dos o más usuarios pueden editar la misma sala.
- [ ] Las salas sobreviven a recargas y reconexiones.
- [ ] Los cambios del panel RPG se sincronizan entre usuarios.
- [ ] Las imágenes se pueden subir, mostrar y volver a cargar.
- [ ] Los límites de tamaño y tipo de archivo están activos.
- [ ] Las copias de seguridad de datos y assets están configuradas.
- [ ] Las alertas de consumo de Cloudflare están configuradas.
- [ ] No se utilizan nombres o dominios de la plantilla original.
- [ ] La ruta antigua de tldraw tiene una política de retirada definida.
- [ ] `npm run lint`, `npm test -- --run` y `npm run build` finalizan correctamente.
