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
| `deno task check` | deno check mod.mjs ia-gratis/mod.mjs ia-gratis/cli.mjs |
| `deno task test` | deno test --allow-env --allow-read --allow-write --allow-net pruebas/ |
| `deno task test:node` | node --test "pruebas/*.test.mjs" |
| `deno task test:all` | deno task check && deno task test && deno task test:node |
| `deno task escaneo` | deno run --allow-read --allow-env agents/scripts/escaneo-secretos.mjs |
| `deno task publicar` | deno task check && deno task test:all && deno task escaneo |

## Qué manda

- El estándar de estructura vive en el repo `dsh-homogenize` (`agents/specs/estandar-homogenizacion.md`): `docs/`, `agents/` y `AGENTS.md`.
- [El índice de la documentación](../README.md).
- `AGENTS.md` (en la raíz): el índice maestro, sin huérfanos.
