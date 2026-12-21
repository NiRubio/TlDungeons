# Fase 0: línea base y copias de seguridad

Fecha de referencia: 7 de diciembre de 2026  
Rama: `Konva`

## Comprobaciones reproducibles

Ejecutadas desde `tldungeons/`:

| Comprobación | Resultado |
| --- | --- |
| `npm run lint` | Correcto, sin avisos de ESLint ni `react-hooks` |
| `npm test -- --run` | Correcto: 8 archivos y 47 tests |
| `npm run build` | Correcto: alias de `build:konva`; TypeScript y Vite completan el build |

Vite muestra únicamente el aviso informativo de chunks superiores a 500 kB;
no bloquea el build ni corresponde a un aviso de hooks.

La misma secuencia se ejecuta en cada pull request mediante
`.github/workflows/quality.yml`, incluyendo además `npm run typecheck` y lint
con `--max-warnings=0`.

## Copias de seguridad

El código no tiene acceso administrativo a los Durable Objects ni dispone de
credenciales Cloudflare o de un inventario de `roomId`. Por ello no es posible
crear desde este checkout una copia remota verificable de salas o assets sin
riesgo de inventar datos. Antes de desplegar cambios se debe completar este
procedimiento con una identidad de Cloudflare autorizada:

1. Exportar cada sala activa desde un cliente conectado y guardar la
   exportación fuera del repositorio.
2. Descargar el contenido del bucket R2 de producción en un almacenamiento de
   backup separado.
3. Registrar fecha, bucket, salas incluidas y hash de los archivos.
4. Leer una exportación y restaurar al menos un asset en un entorno de prueba.

La ausencia de un endpoint de exportación/inventario de salas queda registrada
como pendiente operativa de la fase 0; no se deben modificar ni borrar datos
remotos hasta completarla.
