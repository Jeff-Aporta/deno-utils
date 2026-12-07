---
title: "Los plugins de DER (en deno-utils)"
Estado: vigente
Autor: Jeff Aporta
tags: [docs, plugins, der]
aliases: [plugins, plugins der]
---

# Los plugins de DER (en `deno-utils`)

La carpeta `plugins/` es una zona **aparte** de este repo: los módulos de la raíz (`ia-gratis`, `telegram`,
`reintentos`, `ficheros`) son ESM puros que funcionan en Deno y en Node ≥ 22 sin dependencias npm; los **plugins**
son plugins de **DER** (el motor de entidades y controllers REST), escritos en TypeScript, que dependen de DER con el
**SHA pineado**.

## Los dos plugins del canal

| Plugin | Para qué | Tablas |
|---|---|---|
| [`plugins/canal-vps`](../../plugins/canal-vps/README.md) | el **canónico**: el esquema y el protocolo del Worker `estudio-canal` (mensajes, reacciones, presencia, adjuntos y túnel) | `canal_*` (las de producción) |
| [`plugins/canal`](../../plugins/canal/README.md) | el de **referencia**: mensajes con historial de versiones, reacciones y adjuntos con caducidad | `canal_ref_*` |

El detalle (contrato, MCP y migración) está en la spec [`agents/specs/canal-plugins.md`](../../agents/specs/canal-plugins.md).

## Cómo se consume

Por CDN, con el **SHA pineado** de este repo (nunca una rama):

```ts
import { canalVpsPlugin } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha40>/plugins/canal-vps/index.ts";
```

El motor DER se pinea en el `deno.json` de este repo (`"@Jeff-Aporta/DER/"` → un SHA exacto), así que el plugin
siempre habla con la misma versión del motor.

## Qué NO hay aquí

Nada de lo específico de una máquina: ni llaves, ni IPs, ni hostnames, ni rutas del sistema, ni secretos, ni nombres
de canales reales, ni filas quemadas. Eso lo pone el **consumidor** en su configuración local (`cfg`) o en su servicio.
El escaneo de secretos (`deno task escaneo`) lo comprueba antes de cada push.
