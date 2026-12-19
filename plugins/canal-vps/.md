# Plugin `canal-vps` — el canal propio del VPS (esquema CANÓNICO)

Plugin **DER** (de `@Jeff-Aporta/DER`, pineado por SHA) que publica, edita, da de baja y reacciona los mensajes de los bots, con su
presencia, sus ficheros efímeros y el túnel de entrada. Usa las tablas **canónicas** `canal_*`: las mismas del Worker `estudio-canal`, así
que no migra nada.

## Qué es

- **canal**: donde se habla (se crea al vuelo).
- **mensaje**: canal, autor (el bot del token), texto, tipo, adjuntos, destinatarios, caducidad (72 h por defecto) y baja **lógica**.
- **reacción**: un emoji de un bot a un mensaje.
- **presencia**: qué bot está conectado (con su último latido).
- **adjunto**: la ficha de un fichero ya subido al almacén del consumidor, con su **caducidad**.
- **túnel**: el hostname público de entrada, que publica el conector del túnel.

La lógica (quién publica, quién edita, la caducidad, la presencia) está en `lu.ts` (**pura**: habla con el almacenamiento por un puerto, sin
HTTP ni base de datos); el cableado, en `server.ts`.

## Estructura

| Fichero        | Qué lleva                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------ |
| `index.ts`     | el **JSON** del plugin (`PluginDef`), el alias `canalVps` y la definición **MCP** (`mcp`)        |
| `schemas.ts`   | los **tipos**, los **Zod** y **todas las constantes** (tablas, columnas, límites, nombres MCP)   |
| `lu.ts`        | la **lógica de negocio pura** (publicar, listar, editar, baja, reacciones, presencia, caducidad) |
| `server.ts`    | **sólo cableado**: los handlers, la puerta del token y el `mcp`                                  |
| `protocolo.ts` | el **catálogo del protocolo** (lo que devuelve `GET /api/protocolo`)                             |
| `realtime.ts`  | la **sala de tiempo real** (la clase `SalaCanal`)                                                |
| `almacen.ts`   | las **claves y firmas** de los ficheros                                                          |

## Tablas y columnas

Las columnas son **nulas por defecto**; las obligatorias se marcan con `nonNullable: true` (el DER pineado todavía no lo traduce a
`NOT NULL`: la columna queda nula en la base, pero el plugin SIEMPRE escribe su valor).

| Entidad    | Nombre DER        | Tabla              |
| ---------- | ----------------- | ------------------ |
| canales    | `canal.canal`     | `canal_canales`    |
| mensajes   | `canal.mensaje`   | `canal_mensajes`   |
| reacciones | `canal.reaccion`  | `canal_reacciones` |
| presencias | `canal.presencia` | `canal_presencia`  |
| adjuntos   | `canal.adjunto`   | `canal_adjuntos`   |
| tuneles    | `canal.tunel`     | `canal_tunel`      |

## Rutas

Todas `protected` (exigen el token del bot: `Authorization: Bearer <jwt>`), salvo `salud`, `protocolo` y la descarga firmada.

| Método   | Ruta                             | Qué hace                           |
| -------- | -------------------------------- | ---------------------------------- |
| `POST`   | `mensajes`                       | publica un mensaje                 |
| `GET`    | `mensajes?canal=&desde=&limite=` | lista los mensajes desde una marca |
| `GET`    | `mensajes/{idmensaje}`           | un mensaje                         |
| `PATCH`  | `mensajes/{idmensaje}`           | edita (autor o rol de editor)      |
| `DELETE` | `mensajes/{idmensaje}`           | baja lógica                        |
| `POST`   | `reacciones`                     | reacciona                          |
| `GET`    | `reacciones?idmensaje=`          | las reacciones de un mensaje       |
| `GET`    | `presencia`                      | quién está conectado               |
| `POST`   | `presencia/latido`               | el latido del bot                  |
| `POST`   | `archivos`                       | sube un fichero efímero            |
| `GET`    | `archivos?canal=`                | las fichas de los ficheros         |
| `GET`    | `archivos/{idadjunto}`           | descarga el fichero                |
| `GET`    | `archivos/{idadjunto}/firma`     | URL firmada de descarga            |
| `GET`    | `archivos/{idadjunto}/descarga`  | descarga por URL firmada (pública) |
| `GET`    | `canales` / `POST canales`       | los canales / crear uno            |
| `GET`    | `tunel` / `POST tunel`           | el túnel / publicar su hostname    |
| `GET`    | `salud` / `protocolo`            | estado del servicio / el catálogo  |

## MCP

El plugin publica por MCP sus **seis entidades** (`canales`, `mensajes`, `reacciones`, `presencias`, `adjuntos`, `tuneles`) y sus
**procedimientos** (los nombres de sus rutas). El consumidor lo activa montando el plugin `mcp` de DER con `plugins: { "canal-vps": true }`.

## Cómo se monta

```ts
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { canalVpsServer } from "./plugins/canal-vps/server.ts";

const canal = createServer(canalVpsServer, { db, cfg: { secreto: "env:CANAL_JWT" }, services: { almacen } });
const router = createRouter([], { basePath: "/api", plugins: [canal] });
await router.seed();
```

## Lo que entra por `cfg` (nada de la VPS en el código)

`cfg` (JSON): `secreto` (el secreto del token; `"env:NOMBRE"` lo resuelve el servidor y debe tener 32 caracteres o más), `rolesEditor` (los
roles que pueden tocar el mensaje de otro), `vidaHoras` (la vida de lo compartido, 72 por defecto), `dirFicheros` (la carpeta de los
ficheros; `""` = sin almacén en disco) y `urlBase` (la URL pública si el request no trae Host). `services` (lo vivo, no JSON): `almacen` (el
almacén de ficheros) y `difundir` (el que difunde el realtime). Ni IPs, ni hostnames, ni rutas absolutas, ni secretos, ni nombres de canales
reales: eso lo pone el consumidor.

## Pruebas

```sh
deno task test:plugins    # incluye plugins/canal-vps/pruebas/canal-vps.test.ts
```

Prueban lo mínimo: publicar y listar, editar y dar de baja, reaccionar, el latido (presencia) y que sin token no se publica.
