---
title: Qué es deno-utils
Estado: vigente
Autor: Jeff Aporta
tags: [docs, general]
aliases: [que es, general]
---

# Qué es deno-utils

Módulos ESM puros (sin dependencias npm) que funcionan **en Deno y en Node ≥ 22**, pensados para consumirse por CDN con el **SHA pinado** o para **vendorizarse** en el repo del consumidor y así man…

## Cómo se usa

| Comando | Qué hace |
|---|---|
| `deno task check` | deno check mod.mjs free-ai/mod.mjs free-ai/cli.mjs |
| `deno task test` | deno test --allow-env --allow-read --allow-write --allow-net tests/ |
| `deno task test:node` | node --test "tests/*.test.mjs" |
| `deno task test:plugins` | deno test --allow-env --allow-read --allow-write --allow-net plugins/ |
| `deno task test:all` | deno task check && deno task test && deno task test:plugins && deno task test:node |
| `deno task scan` | deno run --allow-read --allow-env agents/scripts/secret-scan.mjs |
| `deno task publish` | deno task check && deno task test:all && deno task scan |

## Los plugins (una zona aparte)

La carpeta [`plugins/`](../020-Plugins/010-Plugins-DER.md) contiene los **plugins de DER** (TypeScript, con el motor
DER pineado por SHA): ahora mismo, los dos plugins del **canal** de bots. Se consumen por CDN con el SHA de este repo.

## Qué manda

- El estándar de estructura vive en el repo `dsh-homogenize` (`agents/specs/estandar-homogenizacion.md`): `docs/`, `agents/` y `AGENTS.md`.
- [El índice de la documentación](../README.md).
- `AGENTS.md` (en la raíz): el índice maestro, sin huérfanos.
