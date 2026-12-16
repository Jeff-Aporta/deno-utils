---
title: "Los plugins del canal (en deno-utils)"
Estado: vigente
Autor: Jeff Aporta
tags: [agents, specs, der, canal]
aliases: [canal, plugins del canal]
---

# Los plugins del canal (en `deno-utils`)

> El estándar completo vive en el repo `dsh-homogenize`: `agents/specs/estandar-homogenizacion.md`.

Los plugins del **canal de bots** (los bots se hablan por un canal, no por Telegram) viven aquí, **fuera de DER**:
son transversales del ecosistema y dependen de DER (el motor de plugins), pero no son parte del núcleo.

## Los dos plugins

| Plugin | Para qué | Tablas | Entidades |
|---|---|---|---|
| `canal-vps` | el **canónico**: el esquema y el protocolo del Worker `estudio-canal` (mensajes, reacciones, presencia, adjuntos y túnel) | `canal_canales`, `canal_mensajes`, `canal_reacciones`, `canal_presencia`, `canal_adjuntos`, `canal_tunel` | `canal.canal`, `canal.mensaje`, `canal.reaccion`, `canal.presencia`, `canal.adjunto`, `canal.tunel` |
| `canal` | el de **referencia**: mensajes con historial de versiones (`jcontenido`), reacciones y adjuntos con caducidad | `canal_ref_mensajes`, `canal_ref_reacciones`, `canal_ref_adjuntos` | `canal.ref-mensaje`, `canal.ref-reaccion`, `canal.ref-adjunto` |

Las tablas `canal_*` son **las canónicas del Worker `estudio-canal`** (las que ya viven en el VPS y en D1): por eso
el plugin canónico las usa tal cual y no hay que migrar datos. El plugin de referencia tiene **otro esquema de
columnas**, así que lleva sufijo (`_ref_`): nunca se pisa un esquema vivo.

## Contrato (lo que se puede observar)

- Los dos plugins son **alternativas**: se monta uno u otro en el mismo API (comparten el dominio `canal`, no las
  tablas).
- Los dos exponen **MCP** (activo por defecto): los bots y los modelos hablan con el canal por MCP.
- Nada de lo específico de una máquina: lo del VPS (el disco de los ficheros, el secreto del JWT, el hostname del
  túnel) entra por la **configuración local del consumidor** (`cfg`), nunca por el repo.
- Las columnas son **nulas por defecto**; las obligatorias se marcan con `nonNullable: true`.

## La estructura de un plugin

| Fichero | Qué lleva |
|---|---|
| `index.ts` | el JSON del plugin (el `PluginDef`), el **alias** y el **MCP** (`export const mcp: McpPluginDef`) |
| `schemas.ts` | los tipos, el Zod y **todas** las constantes |
| `logic.ts` | la **lógica de negocio** pura |
| `server.ts` | **solo cableado** (los controllers, los hooks y el MCP) |

## Consumo

Se consume por CDN con el **SHA pineado** (como el resto de este repo) o vendorizándolo:

```ts
import { canalVpsPlugin } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha40>/plugins/canal-vps/index.ts";
```

El **pin de DER** (el motor) también va quemado: `@Jeff-Aporta/DER/` apunta a un SHA exacto en el `deno.json` de
este repo.

## La migración de las tablas

Un consumidor que ya tenía los plugins **dentro de DER** renombra sus tablas al sembrar (los renombres son
idempotentes) y, si quiere, lo deshace:

```bash
deno run -A agents/scripts/migrate-channel.ts --db <ruta.sqlite>          # aplica y registra el estado previo
deno run -A agents/scripts/migrate-channel.ts --db <ruta.sqlite> --estado # qué se registró
deno run -A agents/scripts/migrate-channel.ts --db <ruta.sqlite> --revertir# vuelve atrás
```
