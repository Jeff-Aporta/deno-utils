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

### `agents/specs/` (qué hace cada cosa)

| Documento | Para qué sirve |
|---|---|
| [`agents/specs/ia-gratis.md`](agents/specs/ia-gratis.md) | El módulo `ia-gratis`: qué garantiza (rotación, enfriamiento, candado `:free`), su contrato de entrada/salida y sus pruebas |
| [`agents/specs/inventario-duplicados.md`](agents/specs/inventario-duplicados.md) | Barrido de utilidades duplicadas entre repos: dónde está cada una y qué se hace con ella |

### `agents/runbooks/` (cómo se hace, paso a paso)

| Documento | Para qué sirve |
|---|---|
| [`agents/runbooks/actualizar-pin.md`](agents/runbooks/actualizar-pin.md) | Subir el pin de deno-utils en un repo consumidor (vendorizar, probar, commit, push, VPS) |
| [`agents/runbooks/publicar-version.md`](agents/runbooks/publicar-version.md) | Publicar una versión nueva: puerta de calidad, push, SHA en los sitios donde se lee y aviso a los consumidores |
| [`agents/runbooks/stt-consumidores.md`](agents/runbooks/stt-consumidores.md) | Los dos bots que transcriben notas de voz (WhatsApp y Telegram) con ESTA MISMA función: ver el pin de cada uno, vendorizar el módulo nuevo en los dos, el gate de cada bot y la comprobación de que los dos usan el MISMO SHA |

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
| `ia-gratis` | `b71baabb4a94c58456f9bb35a871783b05ad5fba` |

> `ia-gratis/` **no ha cambiado** desde ese SHA: cualquier commit posterior lleva el mismo módulo byte a byte.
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
