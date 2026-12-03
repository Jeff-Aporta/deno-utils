# deno-utils — índice maestro

> Este fichero es el **índice exhaustivo de todos los .md de este repo** (cero huérfanos).
> deno-utils es un repo **PÚBLICO** de utilidades transversales: solo código genérico (vale igual en el PC,
> en el VPS y en cualquier nodo nuevo). **Nada de llaves, IPs, hosts, rutas de secretos ni datos del sistema**:
> eso lo pone el consumidor en su configuración local. El escaneo de secretos es obligatorio antes de cada push.

## Qué es este repo

Utilidades sueltas y repetidas del ecosistema, destiladas como **módulos ESM puros** (sin dependencias npm) que
funcionan **en Deno y en Node ≥ 22**, para consumir por CDN **pineando el SHA** o **vendorizarlas** en el
repo del consumidor y así mantenerlas al día. Objetivo del autor (3-dic-2026): un repo público intermedio de
utilidades que **elimine redundancias y duplicados entre repos**, con **un solo sitio** donde nazcan.

## Documentos

### Raíz

| Documento | Para qué sirve |
|---|---|
| [`README.md`](README.md) | Qué hay, cómo se consume por CDN, cómo se vendoriza y el contrato de las llaves |
| [`AGENTS.md`](AGENTS.md) | Este índice |

### `docs/` (documentación)

| Documento | Para qué sirve |
|---|---|
| [`docs/README.md`](docs/README.md) | El índice de la documentación del repo: qué hay en cada sección y para qué sirve |
| [`docs/010-General/010-Que-es.md`](docs/010-General/010-Que-es.md) | Qué es este repo, cómo se usa (las tareas) y qué manda |
| [`docs/index.html`](docs/index.html) | El visor: lista los `.md` por sección y los abre (sin dependencias ni red) |

### `agents/specs/` (qué hace cada cosa)

| Documento | Para qué sirve |
|---|---|
| [`agents/specs/README.md`](agents/specs/README.md) | Qué va en las specs (el QUÉ) y cuáles hay ya en el repo |
| [`agents/specs/ia-gratis.md`](agents/specs/ia-gratis.md) | El módulo `ia-gratis`: qué garantiza (rotación, enfriamiento, candado `:free`), su contrato de entrada/salida y sus pruebas |
| [`agents/specs/inventario-duplicados.md`](agents/specs/inventario-duplicados.md) | Barrido de utilidades duplicadas entre repos: dónde está cada una y qué se hace con ella |

### `agents/runbooks/` (cómo se hace, paso a paso)

| Documento | Para qué sirve |
|---|---|
| [`agents/runbooks/README.md`](agents/runbooks/README.md) | Qué va en los runbooks (el CÓMO) y cuáles hay ya en el repo |
| [`agents/runbooks/actualizar-pin.md`](agents/runbooks/actualizar-pin.md) | Subir el pin de deno-utils en un repo consumidor (vendorizar, probar, commit, push, VPS) |
| [`agents/runbooks/publicar-version.md`](agents/runbooks/publicar-version.md) | Publicar una versión nueva: puerta de calidad, push, SHA en los sitios donde se lee y aviso a los consumidores |
| [`agents/runbooks/destilar-utilidad-publica.md`](agents/runbooks/destilar-utilidad-publica.md) | Cuando una utilidad está repetida en varios repos: destilarla aquí como módulo, publicarla y encolar **un** encargo por consumidor |
| [`agents/runbooks/stt-consumidores.md`](agents/runbooks/stt-consumidores.md) | Los dos bots que transcriben notas de voz (WhatsApp y Telegram) con ESTA MISMA función: ver el pin de cada uno, vendorizar el módulo nuevo en los dos, el gate de cada bot y la comprobación de que los dos usan el MISMO SHA |

### `agents/scripts/` (las herramientas)

| Documento | Para qué sirve |
|---|---|
| [`agents/scripts/README.md`](agents/scripts/README.md) | Qué van en los scripts (las herramientas) y cómo se ejecutan |

## Estructura

```
deno-utils/
  mod.mjs                     → reexporta todos los dominios (el punto de entrada por CDN)
  deno.json                   → tasks: check, test, test:node, test:all, escaneo, publicar
  ia-gratis/                  → lenguaje y voz gratis (Groq + OpenRouter :free + Whisper)
    mod.mjs                   → completarGratis, transcribirGratis
    llaves.mjs                → de dónde salen las llaves y qué rutas hay (candado :free)
    estado.mjs                → el enfriamiento de las llaves (memoria o fichero)
    cli.mjs                   → el CLI: probar | transcribir
  reintentos/                → reintentar(): espera creciente con azar y Retry-After
  ficheros/                  → escribirAtomico(): escribir sin dejar un fichero a medias
  telegram/                  → enviarTelegram(): enviar a la Bot API, troceado y con reintentos
  agentes/
    specs/                    → qué hace cada cosa
    runbooks/                 → cómo se hace, paso a paso
    scripts/                  → escaneo de secretos, vendorizar, pin
  pruebas/                    → pruebas sobre el QUÉ
```

## El pin que se está usando

| Módulo | SHA |
|---|---|
| `ia-gratis` | `58ed5eeb3592c92f2798fd8b5402163fd5c0a44b` |

> El SHA de un módulo es **el commit donde ese módulo cambió por última vez**: un commit posterior que solo
> toque otros módulos (o la documentación) deja el módulo byte a byte igual, así que el pin sigue valiendo.
> Cada consumidor anota **su** SHA (el que verificó) en su `vendor/deno-utils/vendor.json` y en su `AGENTS.md`.
> Ver el estado de cada consumidor en [`agents/specs/inventario-duplicados.md`](agents/specs/inventario-duplicados.md).

## Cómo se trabaja aquí

```bash
deno task publicar   # check + test:all + escaneo de secretos (lo que se corre antes de cada push)
```

Reglas del repo:

1. **Todo lo que se repite en varios repos sale de aquí** (una sola implementación).
2. **Nada de datos del sistema**: ni IPs, ni hosts, ni usuarios, ni rutas de secretos, ni nombres de llaves.
   Lo específico de cada nodo entra por su configuración local.
3. **El escaneo de secretos es obligatorio antes de cada push** (`deno task escaneo`).
4. **Los pins son por SHA**, nunca por rama: el SHA que se usa está en el `AGENTS.md` de cada consumidor.
5. **Las pruebas hablan del QUÉ**, no del cómo: si cambia la implementación, la prueba sigue valiendo.

<!-- INICIO-INDEX-DOCS -->

## Documentos (índice)

> Los `.md` de la espina documental del repo (raíz, `docs/`, `agents/`, `specs/`, `runbooks/`),
> con lo que sirve cada uno. Los huérfanos los comprueba el verificador de estructura.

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
| [agents/runbooks/actualizar-pin.md](agents/runbooks/actualizar-pin.md) | **Objetivo**: llevar el módulo `ia-gratis` (u otro) de `Jeff-Aporta/deno-utils` a la última versión verificada en el repo del consumidor, dejando registrado el SHA que se usa. |
| [agents/runbooks/publicar-version.md](agents/runbooks/publicar-version.md) | **Objetivo**: dejar una versión nueva de este repo (público) verificada, con su SHA publicado, para que los consumidores la puedan pinar. |
| [agents/runbooks/stt-consumidores.md](agents/runbooks/stt-consumidores.md) | **Objetivo**: que el bot de WhatsApp y el de Telegram **transcriban las notas de voz con la MISMA función** (`transcribirGratis` de este repo) y que ambos usen **el mismo SHA pinado**. Nada de una… |
| [agents/scripts/README.md](agents/scripts/README.md) | Los **scripts** son las herramientas: escaneos, verificadores y pins. Con `--ayuda`, salida JSON y códigos 0/1/2. |
| [agents/specs/README.md](agents/specs/README.md) | Las **specs** describen el QUÉ: el comportamiento observable, los contratos y los criterios de aceptación. Sobreviven a los refactors. |
| [agents/specs/ia-gratis.md](agents/specs/ia-gratis.md) | Una sola implementación de **lenguaje gratis** y **voz→texto gratis** que usen todos los sistemas del ecosistema (bots de Telegram, bot de WhatsApp, CRM, resúmenes, informes). Es la MISMA función e… |
| [agents/specs/inventario-duplicados.md](agents/specs/inventario-duplicados.md) | Uno por repo que tiene la utilidad duplicada. **Cada uno espera al encargo `agents-<repo>`** de su repo (para no fusionar cambios entre encargos): |

<!-- FIN-INDEX-DOCS -->
