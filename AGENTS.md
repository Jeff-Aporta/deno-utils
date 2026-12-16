---
title: AGENTS.md — deno-utils
Estado: vigente
Autor: Jeff Aporta
tags: [agentes, indice]
aliases: [AGENTS, agents]
---

# AGENTS.md — deno-utils

> **Índice exhaustivo de los `.md` de este repo (cero huérfanos).**
> **Idioma:** ficheros, carpetas y código en **inglés**; comentarios y documentos en **español** (convención del autor, 11-dic-2026).

Módulos ESM puros (sin dependencias npm) que funcionan **en Deno y en Node ≥ 22**, pensados para consumirse por CDN con el **SHA pinado** o para **vendorizarse** en el repo del consumidor y así man…

## Documentos

### Raíz

| Documento | Para qué sirve |
|---|---|
| [README.md](README.md) | Módulos ESM puros (sin dependencias npm) que funcionan **en Deno y en Node ≥ 22**, pensados para consumirse por CDN con el **SHA pinado** o para **vendorizarse** en el repo del consumidor y así man… |

### `docs/` (documentación)

| Documento | Para qué sirve |
|---|---|
| [docs/README.md](docs/README.md) | Módulos ESM puros (sin dependencias npm) que funcionan **en Deno y en Node ≥ 22**, pensados para consumirse por CDN con el **SHA pinado** o para **vendorizarse** en el repo del consumidor y así man… |
| [docs/010-General/010-Que-es.md](docs/010-General/010-Que-es.md) | Módulos ESM puros (sin dependencias npm) que funcionan **en Deno y en Node ≥ 22**, pensados para consumirse por CDN con el **SHA pinado** o para **vendorizarse** en el repo del consumidor y así man… |

### `agents/` (material de los agentes)

| Documento | Para qué sirve |
|---|---|
| [agents/runbooks/README.md](agents/runbooks/README.md) | Los **runbooks** describen el CÓMO: los encargos repetibles ya resueltos, con pasos numerados, verificación por paso y qué hacer si falla. |
| [agents/runbooks/actualizar-pin.md](agents/runbooks/actualizar-pin.md) | **Objetivo**: llevar el módulo `free-ai` (u otro) de `Jeff-Aporta/deno-utils` a la última versión verificada en el repo del consumidor, dejando registrado el SHA que se usa. |
| [agents/runbooks/destilar-utilidad-publica.md](agents/runbooks/destilar-utilidad-publica.md) | **Objetivo**: que una utilidad que está **repetida en dos repos o más** pase a vivir **una sola vez** en este repo público (como módulo ESM pineado por SHA), y que cada consumidor la adopte **por s… |
| [agents/runbooks/publicar-version.md](agents/runbooks/publicar-version.md) | **Objetivo**: dejar una versión nueva de este repo (público) verificada, con su SHA publicado, para que los consumidores la puedan pinar. |
| [agents/runbooks/rutas-canonicas-en-repo-publico.md](agents/runbooks/rutas-canonicas-en-repo-publico.md) | **Objetivo**: cuando cambien las rutas de los repos del estudio, dejar las referencias de los documentos al día **sin filtrar la máquina** (este repo es público) y con la puerta en verde. |
| [agents/runbooks/stt-consumidores.md](agents/runbooks/stt-consumidores.md) | **Objetivo**: que el bot de WhatsApp y el de Telegram **transcriban las notas de voz con la MISMA función** (`transcribeFree` de este repo) y que ambos usen **el mismo SHA pinado**. Nada de una… |
| [agents/scripts/README.md](agents/scripts/README.md) | Los **scripts** son las herramientas: escaneos, verificadores y pins. Con `--help`, salida JSON y códigos 0/1/2. |
| [agents/scripts/migrate-channel.ts](agents/scripts/migrate-channel.ts) | La migración de las tablas del canal: aplica los renombres (idempotentes), registra el estado previo y puede revertirlos. |
| [agents/specs/README.md](agents/specs/README.md) | Las **specs** describen el QUÉ: el comportamiento observable, los contratos y los criterios de aceptación. Sobreviven a los refactors. |
| [agents/specs/ia-gratis.md](agents/specs/ia-gratis.md) | Una sola implementación de **lenguaje gratis** y **voz→texto gratis** que usen todos los sistemas del ecosistema (bots de Telegram, bot de WhatsApp, CRM, resúmenes, informes). Es la MISMA función e… |
| [agents/specs/inventario-duplicados.md](agents/specs/inventario-duplicados.md) | Uno por repo que tiene la utilidad duplicada. **Cada uno espera al encargo `agents-<repo>`** de su repo (para no fusionar cambios entre encargos): |
| [agents/specs/canal-plugins.md](agents/specs/canal-plugins.md) | Los plugins del canal de bots (`canal` y `canal-vps`): las tablas, el contrato, el MCP y la migración. |

## Estructura

```
deno-utils/
  agents/  (3 entradas) `runbooks/`, `specs/` y `scripts/` (el estándar del estudio)
  docs/  (6 entradas) la documentación, con índice y visor
  free-ai/  (4 entradas) el módulo de lenguaje y voz gratis (`keys.mjs`, `state.mjs`, `mod.mjs`, `cli.mjs`)
  plugins/  (2 entradas) los plugins de DER (TypeScript): `canal` (referencia) y `canal-vps` (canónico)
  tests/  (5 entradas) las pruebas (Deno y Node)
  atomic.mjs  el módulo de escritura atómica
  retry.mjs  el módulo de reintentos
  telegram.mjs  el módulo del transporte de Telegram
  mod.mjs  el reexport de todo lo de arriba
  ia-gratis/  (4 entradas) ALIAS de ruta de `free-ai/` (deprecated, dos olas)
  ficheros/  (1 entradas) ALIAS de ruta de `atomic.mjs` (deprecated, dos olas)
  reintentos/  (1 entradas) ALIAS de ruta de `retry.mjs` (deprecated, dos olas)
  telegram/  (1 entradas) ALIAS de ruta de `telegram.mjs` (deprecated, dos olas)
```

## El pin

El SHA de referencia (la ola de idioma, 11-dic-2026): `0aa2aa1…` (`0aa2aa163af4a66aac9769a592bd9a6e7ae2cb8f`). Los SHA
viejos (`58ed5eeb…`, `6d23b28c…`, `aded3a7f…`, `64756304…`, `b761c5b6…`) **siguen sirviendo** hasta que se retire la Ola 5.
Cada consumidor anota el suyo en su `vendor/deno-utils/vendor.json` y en su `AGENTS.md`.

## Reglas

1. **El gate manda**: `deno task check`. Nada en rojo; no se saltan ni se desactivan pruebas.
2. **Los `.md` de contexto al día**: todo cambio relevante se refleja en la documentación, las specs y los runbooks.
3. **Commit selectivo**: `git add <rutas>` (nunca `git add -A`), mensaje en español, **sin** trailers `Co-Authored-By`.
4. **Nada se borra**: lo publicado se archiva; los datos reales y los secretos no se tocan.
5. **La estructura manda**: `docs/` con índice y visor, `agents/` con specs/runbooks/scripts y este `AGENTS.md` sin huérfanos.
6. **El idioma manda**: ficheros, carpetas, identificadores, exports, claves y tareas en **inglés**; comentarios y documentos en **español**. Los nombres públicos viejos siguen como alias `@deprecated` (dos olas) y se retiran tras la Ola 5.
