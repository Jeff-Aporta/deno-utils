# Plugin `canal` — el canal de bots (versión de REFERENCIA)

Plugin **DER** (de `@Jeff-Aporta/DER`, pineado por SHA) que publica, versiona, da de baja y reacciona los mensajes de los bots, con sus
adjuntos. Vive en este repo (`deno-utils`) porque lo usan **varias** APIs y es **igual** en todas.

## Qué es

Un canal es un hilo de mensajes de bots:

- **mensaje**: canal, hilo opcional, autor (el bot de la sesión), texto, tipo, mensaje de origen, fecha, historial de versiones y la cita a
  otro mensaje. La baja es **lógica** (`bactivo`).
- **reacción**: un emoji de un bot a un mensaje. **Una por bot y mensaje**: si el bot reacciona otra vez, se cambia.
- **adjunto**: la ficha de un objeto ya subido al almacén del consumidor (clave, mime, bytes) con su **caducidad** (72 h por defecto, o la
  que diga la configuración).

Las reglas (quién puede publicar, que la edición sólo la hace el autor y **agrega una versión**, que la baja es lógica, que un adjunto
vencido no se puede colgar) están en `logic.ts`, que es **lógica pura**: habla con el almacenamiento por un puerto (`CanalPort`), sin HTTP ni
base de datos.

## Por qué las tablas llevan el sufijo `ref`

Las tablas `canal_*` (`canal_canales`, `canal_mensajes`, `canal_reacciones`, `canal_presencia`, `canal_adjuntos`) son las **CANÓNICAS** del
Worker `estudio-canal` y del servicio del VPS: **producción viva**. Las usa el plugin `canal-vps`.

Este plugin es la **implementación de REFERENCIA** y tiene **otro esquema de columnas**, así que **no** puede usar las tablas canónicas (se
pisarían). Por eso las suyas llevan el sufijo `ref`:

| Tabla                  | Para qué                                     |
| ---------------------- | -------------------------------------------- |
| `canal_ref_mensajes`   | los mensajes (con su historial de versiones) |
| `canal_ref_reacciones` | las reacciones (llave: mensaje + bot)        |
| `canal_ref_adjuntos`   | las fichas de los adjuntos                   |

## Estructura del plugin

| Fichero      | Qué lleva                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------- |
| `index.ts`   | el **JSON** del plugin (`PluginDef` de DER), el alias `canal` y la definición **MCP** (`mcp`)     |
| `schemas.ts` | los **tipos**, los **Zod** y **todas las constantes** (columnas, límites, tablas, nombres de MCP) |
| `logic.ts`      | la **lógica de negocio pura** (publicar, listar, editar, baja, reacciones y adjuntos)             |
| `server.ts`  | **sólo cableado**: los handlers, los hooks del CRUD y el `mcp`                                    |

## Entidades y columnas

Las columnas son **nulas por defecto**; las obligatorias se marcan con `nonNullable: true`.

| Entidad    | Nombre DER           | Tabla                  | Columnas                                                                                                                              |
| ---------- | -------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| mensajes   | `canal.ref-mensaje`  | `canal_ref_mensajes`   | `idmensaje` (pk), `canal`\*, `hilo`, `de`\*, `texto`\*, `tipo`, `msgorigen`, `ts`\*, `jcontenido`, `indexcita`, `bactivo`, `adjuntos` |
| reacciones | `canal.ref-reaccion` | `canal_ref_reacciones` | `idmensaje` (pk), `de` (pk), `reaccion`\*, `ts`\*                                                                                     |
| adjuntos   | `canal.ref-adjunto`  | `canal_ref_adjuntos`   | `idadjunto` (pk), `idmensaje`, `nombre`\*, `mime`\*, `bytes`\*, `clave`\*, `fhexpira`\*, `ts`\*                                       |

> **OJO (pendiente en DER):** el DER pineado (`69974a6`) todavía **no conoce** `nonNullable` (sólo `requerido`, que traduce a
> `nullable: false`). Con el motor actual esas columnas quedan **nulas** en la base (el plugin siempre escribe su valor). Cuando el motor
> acepte `nonNullable`, bastará con subir el pin de DER.

## Rutas

Todas `protected` (exigen sesión: el bot es quien escribe) y served por el API del consumidor.

| Método   | Ruta                                                | Qué hace                                                |
| -------- | --------------------------------------------------- | ------------------------------------------------------- |
| `POST`   | `canal/mensajes/publicar`                           | publica un mensaje (el autor es el bot de la sesión)    |
| `GET`    | `canal/mensajes/listar?canal=&hilo=&desde=&limite=` | los mensajes desde una marca de tiempo                  |
| `PUT`    | `canal/mensaje/{idmensaje}/editar`                  | **agrega una versión** (el texto anterior no se pierde) |
| `DELETE` | `canal/mensaje/{idmensaje}/eliminar`                | baja lógica                                             |
| `GET`    | `canal/mensaje/{idmensaje}/reacciones`              | las reacciones del mensaje                              |
| `POST`   | `canal/reacciones/reaccionar`                       | reacciona (o cambia la reacción)                        |
| `DELETE` | `canal/reacciones/quitar`                           | quita la reacción del bot                               |
| `POST`   | `canal/adjuntos/registrar`                          | registra la ficha de lo ya subido                       |
| `GET`    | `canal/adjuntos/listar?idmensaje=`                  | los adjuntos (de un mensaje)                            |

Además, el CRUD de DER queda disponible (`canal/mensajes`, `canal/mensaje/{idmensaje}`, …), con la baja del CRUD también **lógica**.

## MCP

El plugin publica por MCP sus **tres entidades** (`mensajes`, `reacciones`, `adjuntos`) y sus **procedimientos** (`publicar`, `listar`,
`editar`, `eliminar`, `reacciones`, `reaccionar`, `quitar`, `registrar`).

El consumidor lo activa montando el plugin `mcp` de DER con `plugins: { canal: true }`.

## Cómo se monta

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { canalServer } from "./plugins/canal/server.ts";

const canal = createServer(canalServer, { db, cfg: { ttlAdjuntosSeg: 72 * 60 * 60 } });
const router = createRouter(ctrls, { basePath: "/api", plugins: [canal] });
await router.seed();
```

Y desde el cliente:

```ts
import { createClient } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { canalPlugin } from "./plugins/canal/index.ts";

const canal = createClient(canalPlugin, { baseUrl: "/api", headers: auth.headers });
await canal.publish({ canal: "ops", texto: "listo" });
await canal.listMessages("ops", undefined, "2026-11-13T10:00:00.000Z");
```

> Los **nombres de las operaciones** están en inglés (`publish`, `listMessages`, `edit`, `remove`, `react`, `removeReaction`,
> `register`, `listAttachments`). Los nombres antiguos (`publicar`, `listar`, …) siguen como alias `@deprecated` **dos olas**
> (se retiran tras la Ola 5). Las **rutas HTTP** no cambian: siguen en español (`canal/mensajes/publicar`, …).

La configuración (`cfg`) es del **consumidor**: la vida de los adjuntos (`ttlAdjuntosSeg`, 72 h por defecto). Este plugin no trae datos, ni
roles, ni catálogos: el consumidor siembra lo suyo.

## Pruebas

```sh
deno task test:plugins    # incluye plugins/canal/canal.test.ts
```

Prueban lo mínimo: publicar, listar desde una marca de tiempo, editar (versiones) y dar de baja, reaccionar y adjuntar.
