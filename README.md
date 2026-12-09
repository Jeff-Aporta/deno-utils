# deno-utils — utilidades transversales del ecosistema, en un repo PÚBLICO

Módulos ESM puros (sin dependencias npm) que funcionan **en Deno y en Node ≥ 22**, pensados para consumirse
por CDN con el **SHA pinado** o para **vendorizarse** en el repo del consumidor y así mantenerlo al día.

Este repo es **público**: aquí solo hay código transversal y genérico (vale igual en el PC, en el VPS y en
cualquier nodo nuevo). **No hay llaves, ni IPs, ni hosts, ni rutas de secretos, ni nombres de llaves**: eso
lo pone el consumidor en su configuración local.

## Qué hay

| Dominio | Qué da | Módulo |
|---|---|---|
| `ia-gratis` | Lenguaje gratis (Groq + OpenRouter `:free`, rotando las llaves) y voz→texto (Whisper de Groq) | [`ia-gratis/mod.mjs`](ia-gratis/mod.mjs) |
| `reintentos` | Reintentar una operación que puede fallar (espera creciente, azar y `Retry-After`) | [`reintentos/reintentar.mjs`](reintentos/reintentar.mjs) |
| `ficheros` | Escribir un fichero sin dejar nunca uno a medias (`.tmp` + renombrar) | [`ficheros/atomico.mjs`](ficheros/atomico.mjs) |
| `telegram` | El transporte de Telegram (la Bot API): enviar (troceado y con reintentos), editar, borrar y llamar a un método cualquiera | [`telegram/enviar.mjs`](telegram/enviar.mjs) |
| `plugins/canal` | El plugin **de referencia** del canal de bots (mensajes con historial de versiones, reacciones y adjuntos) sobre DER | [`plugins/canal/index.ts`](plugins/canal/index.ts) |
| `plugins/canal-vps` | El plugin **canónico** del canal de bots: el esquema y el protocolo del Worker `estudio-canal` (tablas `canal_*`) sobre DER | [`plugins/canal-vps/index.ts`](plugins/canal-vps/index.ts) |

El índice completo de los documentos está en [`AGENTS.md`](AGENTS.md).

### Los plugins de DER (una zona aparte)

Los módulos de arriba son ESM puros (Deno y Node ≥ 22, sin dependencias npm). La carpeta [`plugins/`](plugins/) es
otra cosa: son **plugins de DER** (el motor de entidades y controllers REST), escritos en TypeScript, que dependen de
DER con el **SHA pineado**. Se consumen por CDN con el SHA de este repo:

```ts
import { canalVpsPlugin } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha40>/plugins/canal-vps/index.ts";
```

Lo que es de una máquina (el disco de los ficheros, el secreto del JWT, el hostname del túnel) lo pone el
**consumidor** en su configuración local: aquí no hay llaves, ni IPs, ni hosts, ni rutas del sistema
(`deno task escaneo` lo comprueba antes de cada push).

## El pin que se está usando ahora

**`58ed5eeb3592c92f2798fd8b5402163fd5c0a44b`** — el commit verificado del módulo `ia-gratis` (la última vez que
el módulo cambió).

El pin de un módulo es **el commit donde ese módulo cambió por última vez**: un commit posterior que solo toque
otros módulos o la documentación deja `ia-gratis/` byte a byte igual, así que ese SHA sigue sirviendo. Por eso
dos consumidores pueden llevar SHAs distintos sin que el módulo sea distinto: cada consumidor anota **el suyo**
en su `vendor/deno-utils/vendor.json` y en su `AGENTS.md`.

| Consumidor | Módulos | SHA que lleva |
|---|---|---|
| Las herramientas del gestor (el envoltorio de las llaves) | `ia-gratis` | `58ed5eeb…` |
| El bot de WhatsApp | `ia-gratis`, `reintentos` | `324c833…` (módulo sin cambios desde entonces) |
| El bot de Telegram | `ia-gratis` | lo pone su encargo (mismo módulo, mismo contrato) |
| El perfil del bot de chat (el bus de mensajería) | `telegram`, `ia-gratis`, `reintentos` | `aded3a7f…` (el commit donde `telegram/` cambió por última vez) |
| El servicio del canal (el del estudio) | `plugins/canal-vps` | `b761c5b…` (el commit donde `plugins/canal-vps/` cambió por última vez; `plugins/canal/` cambió en `7139037…`) |

Para el resto de dominios, el SHA es el del commit donde se publicaron.

## Consumo por CDN (SIEMPRE con el SHA pinado)

```js
// El SHA es el del commit exacto que se verificó. Nunca una rama, nunca «main».
import { completarGratis, transcribirGratis } from 'https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha40>/ia-gratis/mod.mjs';

const r = await completarGratis([{ role: 'user', content: 'Resume esto en JSON' }], { json: true });
const t = await transcribirGratis(bytes, { nombre: 'nota.ogg' });  // el idioma se detecta solo
```

Alternativa equivalente: `https://raw.githubusercontent.com/Jeff-Aporta/deno-utils@<sha40>/ia-gratis/mod.mjs`.

El SHA que se está usando ahora está en [`AGENTS.md`](AGENTS.md) y en el README de cada consumidor.

## Vendorizar (copiar al repo del consumidor)

Para que el consumidor no dependa de la red en tiempo de ejecución y para que el pin quede auditado:

1. Copiar el módulo (o varios) a `vendor/deno-utils/` del repo del consumidor.
2. Escribir `vendor/deno-utils/vendor.json` con el repo, el SHA y los módulos vendorizados:

```json
{
  "repo": "Jeff-Aporta/deno-utils",
  "sha": "<sha40>",
  "modulos": ["ia-gratis", "reintentos"],
  "actualizado": "<AAAA-MM-DD>",
  "ficheros": ["ia-gratis/mod.mjs", "reintentos/reintentar.mjs"]
}
```

3. Importar desde la copia local: `import { completarGratis } from '../vendor/deno-utils/ia-gratis/mod.mjs';`

El script que hace los pasos 1 y 2 (y **mergea** el manifiesto, para que un consumidor use varios módulos) es
`agents/scripts/vendorizar.mjs`:

```bash
node agents/scripts/vendorizar.mjs <carpeta-consumidor> <sha40> ia-gratis,reintentos
```

El runbook para actualizar el pin está en [`agents/runbooks/actualizar-pin.md`](agents/runbooks/actualizar-pin.md).

## El contrato de las llaves (lo pone el consumidor)

El módulo **no conoce ninguna ruta ni ningún nombre de llave**. Las llaves llegan por:

| Dónde | Cómo |
|---|---|
| Entorno | `GROQ_API_KEY`, `GROQ_API_KEY_1..N`, `GROQ_API_KEYS` (lista separada por comas), `OPENROUTER_API_KEY`, `OPENROUTER_API_KEY_1..N`, `OPENROUTER_API_KEYS` |
| Ficheros | `archivos: ['/ruta/a/llaves.env', '/ruta/a/secrets.json']` en la llamada, o la variable de entorno `IA_GRATIS_ARCHIVOS` (separados por `;`) |
| Directo | `llaves: { groq: [...], openrouter: [...] }` en la llamada |

Un fichero `.env` se parsea como `CLAVE=valor`. Un fichero JSON de secretos se recorre por el **nombre de la
propiedad**: cualquier camino que contenga `groq` aporta llaves de Groq y cualquier camino que contenga
`openrouter` aporta llaves de OpenRouter — **pero solo si el valor es de verdad una credencial**: la hoja se
llama como una llave (`apiKey`, `key`, `token`…) o el valor tiene el prefijo del proveedor (`gsk_…`, `sk-or-…`).
Así la URL base, los ids de modelo y las notas del JSON **no** se cuelan como llaves.

El **estado de enfriamiento** (qué llave está en cuarentena y hasta cuándo) se puede guardar en un fichero:
`estado: { ruta: '/ruta/estado.json' }`. Por defecto vive solo en memoria.

## Reglas fijas del módulo

1. **OpenRouter solo con modelos `:free`**: si el id del modelo no termina en `:free`, no se llama. El candado
   está en el código y hay una prueba que lo comprueba.
2. **Rotación**: round-robin entre las (llave, modelo) libres; una llave que da 429/402/5xx entra en
   enfriamiento (`retry-after`, o 20 s → 60 s → 5 min) y se salta hasta que se enfría.
3. **La llave nunca se escribe** en la respuesta, en los logs ni en el estado: solo su identificador corto.

## Cómo se trabaja aquí

```bash
deno task check      # tipos
deno task test       # pruebas (Deno)
deno task test:plugins # pruebas de los plugins de DER (Deno)
deno task test:node  # pruebas (Node ≥ 22)
deno task test:all   # todo lo anterior
deno task escaneo    # la puerta: nada de secretos ni de datos del sistema
deno task publicar   # check + test:all + escaneo (lo que se ejecuta antes de cada push)
```

El escaneo de secretos es **obligatorio antes de cada push**: este repo es público.

Las herramientas viven en [`agents/scripts/`](agents/scripts/README.md): `escaneo-secretos.mjs`, `pin.mjs`
(fija o consulta el SHA de un módulo), `vendorizar.mjs` y `migrar-canal.ts` (la migración de las tablas del canal,
con reversión). Los runbooks y las specs están en [`agents/runbooks/`](agents/runbooks/README.md) y
[`agents/specs/`](agents/specs/README.md).
