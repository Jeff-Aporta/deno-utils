# deno-utils — utilidades transversales del ecosistema, en un repo PÚBLICO

Módulos ESM puros (sin dependencias npm) que funcionan **en Deno y en Node ≥ 22**, pensados para consumirse
por CDN con el **SHA pinado** o para **vendorizarse** en el repo del consumidor y así mantenerlo al día.

Este repo es **público**: aquí solo hay código transversal y genérico (vale igual en el PC, en el VPS y en
cualquier nodo nuevo). **No hay llaves, ni IPs, ni hosts, ni rutas de secretos, ni nombres de llaves**: eso
lo pone el consumidor en su configuración local.

> **Idioma (convención del autor, 11-dic-2026):** los **ficheros, las carpetas y el código** (identificadores,
> exports, claves y tareas) están en **inglés**; los **comentarios y esta documentación** en **español**.
> Los nombres viejos siguen funcionando como alias `@deprecated` (ver [la tabla de alias](#la-tabla-de-alias)).

## Qué hay

| Dominio | Qué da | Módulo |
|---|---|---|
| `free-ai` | Lenguaje gratis (Groq + OpenRouter `:free`, rotando las llaves) y voz→texto (Whisper de Groq) | [`free-ai/mod.mjs`](free-ai/mod.mjs) |
| `retry` | Reintentar una operación que puede fallar (espera creciente, azar y `Retry-After`) | [`retry.mjs`](retry.mjs) |
| `atomic` | Escribir un fichero sin dejar nunca uno a medias (`.tmp` + renombrar) | [`atomic.mjs`](atomic.mjs) |
| `telegram` | El transporte de Telegram (la Bot API): enviar (troceado y con reintentos), editar, borrar y llamar a un método cualquiera | [`telegram.mjs`](telegram.mjs) |
| `plugins/canal` | El plugin **de referencia** del canal de bots (mensajes con historial de versiones, reacciones y adjuntos) sobre DER | [`plugins/canal/index.ts`](plugins/canal/index.ts) |
| `plugins/canal-vps` | El plugin **canónico** del canal de bots: el esquema y el protocolo del Worker `estudio-canal` (tablas `canal_*`) sobre DER | [`plugins/canal-vps/index.ts`](plugins/canal-vps/index.ts) |

El índice completo de los documentos está en [`AGENTS.md`](AGENTS.md).

## free-ai

El módulo del lenguaje gratis: **Groq primero** (con su rotación de llaves) y, detrás, la **cadena de los
diez modelos `:free` de OpenRouter** en el orden que fijó el autor. La lista vive en UNA sola fuente
(`DEFAULT_OPENROUTER_MODELS`, en [`free-ai/keys.mjs`](free-ai/keys.mjs)): los consumidores la leen de ahí
(vendorizada o por CDN) y **no la repiten**.

### La cadena de OpenRouter

| # | Modelo |
|---|---|
| 1 | `particle-ai/particle-1:free` |
| 2 | `prime-intellect/intellect-4:free` |
| 3 | `z-ai/glm-5.3:free` |
| 4 | `nvidia/nemotron-3-ultra-550b-a55b:free` |
| 5 | `google/gemma-4-31b-it:free` |
| 6 | `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` |
| 7 | `nvidia/nemotron-3.5-super-vl:free` |
| 8 | `google/gemma-4-26b-a4b-it:free` |
| 9 | `recursive/flint-v1.1:free` |
| 10 | `nvidia/nemotron-3.5-lightning:free` |

El **orden manda**: cada llamada recorre la cadena del primero al último y **se salta los que están en pausa**.
Con dos llaves, se prueba el modelo con la llave que toca y, si el fallo es de la **llave**, con la otra, antes de
pasar al siguiente modelo.

### El enfriamiento (por MODELO, compartido por las dos llaves)

| Qué pasó | Qué se enfría | Hasta cuándo |
|---|---|---|
| 404, 5xx, 429 del proveedor, tiempo agotado o respuesta **vacía** | el **modelo** | 5 min y cada fallo seguido lo **dobra** (5, 10, 20, 40 min…) hasta un tope de **6 h**. Una respuesta válida lo deja a **cero**. Si el `retry-after` es mayor, manda ese. |
| 401, 402, 403 o el **429 del límite diario** de la cuenta | la **llave** (NO castiga al modelo) | hasta el reinicio del día (medianoche UTC) |

Los dos pasos (el primer enfriamiento y el tope) son configurables (`modelFirstStepMs` y `modelMaxStepMs`).
El estado vive en un **fichero del nodo** con escritura **atómica** (temporal + renombrar), para que lo respeten
todos los procesos y sobreviva a un reinicio.

### La SONDA (una sola llamada)

Cuando vence la pausa de un modelo, **una sola llamada** lo prueba (las demás lo saltan hasta saber el resultado):
la sonda se reclama con un fichero exclusivo (`wx`), así que dos procesos a la vez hacen **una** petición.
Si **todos** los modelos están en pausa, no se martillea: se espera al que vence antes, se prueba **una** vez y,
si falla, el error dice **la hora del próximo intento**.

### Ver la cadena

```js
import { modelChain } from 'https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha40>/free-ai/mod.mjs';

modelChain({ state: { path: '/ruta/estado.json' } });
// [{ modelo, estado: 'disponible' | 'pausa', hasta, fallos, ultimoAcierto }, …]  (los diez, en orden)
```

El CLI lo enseña: `node free-ai/cli.mjs chain`.

### Los plugins de DER (una zona aparte)

Los módulos de arriba son ESM puros (Deno y Node ≥ 22, sin dependencias npm). La carpeta [`plugins/`](plugins/) es
otra cosa: son **plugins de DER** (el motor de entidades y controllers REST), escritos en TypeScript, que dependen de
DER con el **SHA pineado**. Se consumen por CDN con el SHA de este repo:

```ts
import { canalVpsPlugin } from "https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha40>/plugins/canal-vps/index.ts";
```

Lo que es de una máquina (el disco de los ficheros, el secreto del JWT, el hostname del túnel) lo pone el
**consumidor** en su configuración local: aquí no hay llaves, ni IPs, ni hosts, ni rutas del sistema
(`deno task scan` lo comprueba antes de cada push).

## La tabla de alias (lo viejo sigue vivo dos olas)

Los alias son **re-exports** marcados `@deprecated`: apuntan al nombre nuevo y **se retiran tras la Ola 5**
(migración de idioma, 11-dic-2026). Mientras dure el periodo de gracia, ningún consumidor se rompe.

| Lo viejo (alias) | Lo nuevo | Dónde |
|---|---|---|
| `free-ai/mod.mjs`, `free-ai/cli.mjs` | `free-ai/mod.mjs`, `free-ai/cli.mjs` | ruta (shim) |
| `retry.mjs` | `retry.mjs` | ruta (shim) |
| `atomic.mjs` | `atomic.mjs` | ruta (shim) |
| `telegram.mjs` | `telegram.mjs` | ruta (shim) |
| `plugins/canal-vps/protocol.ts` | `plugins/canal-vps/protocol.ts` | ruta (shim) |
| `completeFree`, `transcribeFree` | `completeFree`, `transcribeFree` | export |
| `esGratis`, `entornoActual`, `parseEnv`, `archivosDe`, `llaves`, `modelosDe`, `rutas`, `rutasStt` | `isFree`, `currentEnv`, `parseEnv`, `filesFrom`, `keys`, `modelsFor`, `routes`, `sttRoutes` | export |
| `estadoDe`, `estadoEnMemoria`, `estadoEnFichero`, `idLlave` | `stateFor`, `inMemoryState`, `fileState`, `keyId` | export |
| `reintentar`, `esperarHasta` | `retry`, `waitUntil` | export |
| `escribirAtomico`, `escribirJsonAtomico` | `writeAtomic`, `writeJsonAtomic` | export |
| `trocear`, `splitDestino`, `metodoDe`, `campoDe` | `splitText`, `splitTarget`, `methodFor`, `fieldFor` | export |
| `enviarTelegram`, `sendTelegramMessage`, `editTelegramMessage`, `deleteTelegramMessage`, `callTelegramMethod`, `mimeDe` | `sendTelegram`, `sendTelegramMessage`, `editTelegramMessage`, `deleteTelegramMessage`, `callTelegramMethod`, `mimeFor` | export |
| `NOMBRE_PLUGIN`, `TABLA_*`, `COLUMNAS_*`, `LIMITE_*`, `TTL_*`, `TIPO_MENSAJE`, `ENTIDADES_MCP`, `PROCEDIMIENTOS_MCP` | `PLUGIN_NAME`, `*_TABLE`, `*_COLUMNS`, `*_LIMIT`, `*_TTL_SEC`, `MESSAGE_TYPE`, `MCP_ENTITIES`, `MCP_PROCEDURES` | export |
| `CanalMensaje`, `CanalReaccion`, `CanalAdjunto`, `CanalHistorial`, `CanalPort` | `CanalMessage`, `CanalReaction`, `CanalAttachment`, `CanalHistory`, `CanalPort` | tipo |
| `Mensaje`, `Reaccion`, `PresenciaVista`, `AlmacenFicheros`, `CanalVpsPuerto` | `Message`, `Reaction`, `PresenceView`, `FileStore`, `CanalVpsPort` | tipo |
| `ZPublicarCanal`, `ZEditarCanal`, `ZListarCanal`, `ZReaccionarCanal`, `ZQuitarReaccion`, `ZRegistrarAdjunto` | `ZPublishCanal`, `ZEditCanal`, `ZListCanal`, `ZReactCanal`, `ZRemoveReaction`, `ZRegisterAttachment` | export |
| `servicio`, `versionProtocolo`, `vidaHoras`, `prefijoArchivos`, `canalGeneral`, `tiposMensaje`, `catalogoProtocolo` | `SERVICE`, `PROTOCOL_VERSION`, `LIFETIME_HOURS`, `FILES_PREFIX`, `DEFAULT_CHANNEL`, `MESSAGE_TYPES`, `protocolCatalog` | export |
| `claveDe`, `firmarDescarga`, `verificarDescarga` | `storeKey`, `signDownload`, `verifyDownload` | export |
| `SalaCanal` | `ChannelRoom` | export |
| `agents/scripts/vendorize.mjs` | `agents/scripts/vendorize.mjs` | script (shim) |
| `deno task scan` | `deno task scan` | tarea |
| `deno task publish` | `deno task publish` | tarea |

Además, las **funciones públicas leen las dos formas** de sus opciones (la nueva y la vieja) durante el periodo de
gracia: por ejemplo `retry` acepta `attempts` y `intentos`, `stateFor` acepta `path` y `ruta`, `sendTelegram` acepta
`text` y `texto`. Y `vendor.json` se escribe con las claves nuevas (`modules`, `files`, `updated`) **y** con las
viejas (`modulos`, `ficheros`, `actualizado`).

## El pin que se está usando ahora

El pin de un módulo es **el commit donde ese módulo cambió por última vez**: un commit posterior que solo toque
otros módulos o la documentación deja el módulo byte a byte igual, así que ese SHA sigue sirviendo. Por eso
dos consumidores pueden llevar SHAs distintos sin que el módulo sea distinto: cada consumidor anota **el suyo**
en su `vendor/deno-utils/vendor.json` y en su `AGENTS.md`.

| Consumidor | Módulos | SHA que lleva |
|---|---|---|
| Las herramientas del gestor (el envoltorio de las llaves) | `free-ai` | `2177876…` (la ola de idioma) |
| El bot de WhatsApp | `free-ai`, `retry` | `2177876…` (la ola de idioma) |
| El bot de Telegram | `free-ai` | `2177876…` (la ola de idioma) |
| El perfil del bot de chat (el bus de mensajería) | `telegram`, `free-ai`, `retry` | `2177876…` (la ola de idioma) |
| El servicio del canal (el del estudio) | `plugins/canal-vps` | `2177876…` (la ola de idioma) |
| Los kits (ISWC) | `atomic`, `retry` | `2177876…` (la ola de idioma) |
| El CRM y los mensajeros de Muéstralo | `free-ai` | `2177876…` (la ola de idioma) |

Los SHA viejos **siguen sirviendo** (por eso los aliases duran dos olas): `58ed5eeb…`, `6d23b28c…`,
`aded3a7f…`, `64756304…` y `b761c5b6…` son válidos hasta que se retire la Ola 5.

Para el resto de dominios, el SHA es del commit donde se publicaron.

## Consumo por CDN (SIEMPRE con el SHA pinado)

```js
// El SHA es del commit exacto que se verificó. Nunca una rama, nunca «main».
import { completeFree, transcribeFree } from 'https://cdn.jsdelivr.net/gh/Jeff-Aporta/deno-utils@<sha40>/free-ai/mod.mjs';

const r = await completeFree([{ role: 'user', content: 'Resume esto en JSON' }], { json: true });
const t = await transcribeFree(bytes, { name: 'nota.ogg' });  // el idioma se detecta solo
```

Alternativa equivalente: `https://raw.githubusercontent.com/Jeff-Aporta/deno-utils@<sha40>/free-ai/mod.mjs`.

El SHA que se está usando ahora está en [`AGENTS.md`](AGENTS.md) y en el README de cada consumidor.

## Vendorizar (copiar al repo del consumidor)

Para que el consumidor no dependa de la red en tiempo de ejecución y para que el pin quede auditado:

1. Copiar el módulo (o varios) a `vendor/deno-utils/` del repo del consumidor.
2. Escribir `vendor/deno-utils/vendor.json` con el repo, el SHA y los módulos vendorizados:

```json
{
  "repo": "Jeff-Aporta/deno-utils",
  "sha": "<sha40>",
  "modules": ["free-ai", "retry"],
  "updated": "<AAAA-MM-DD>",
  "files": ["free-ai/mod.mjs", "retry.mjs"]
}
```

3. Importar desde la copia local: `import { completeFree } from '../vendor/deno-utils/free-ai/mod.mjs';`

El script que hace los pasos 1 y 2 (y **mergea** el manifiesto, para que un consumidor use varios módulos) es
`agents/scripts/vendorize.mjs`:

```bash
node agents/scripts/vendorize.mjs <carpeta-consumidor> <sha40> free-ai,retry
```

También funciona con los nombres viejos (`ia-gratis`, `reintentos`): son alias de ruta y el script copia
**también** el módulo del que dependen, para que la copia sea utilizable tal cual.

El runbook para actualizar el pin está en [`agents/runbooks/actualizar-pin.md`](agents/runbooks/actualizar-pin.md).

## El contrato de las llaves (lo pone el consumidor)

El módulo **no conoce ninguna ruta ni ningún nombre de llave**. Las llaves llegan por:

| Dónde | Cómo |
|---|---|
| Entorno | `GROQ_API_KEY`, `GROQ_API_KEY_1..N`, `GROQ_API_KEYS` (lista separada por comas), `OPENROUTER_API_KEY`, `OPENROUTER_API_KEY_1..N`, `OPENROUTER_API_KEYS` |
| Ficheros | `files: ['/ruta/a/llaves.env', '/ruta/a/secrets.json']` en la llamada, o la variable de entorno `IA_GRATIS_ARCHIVOS` (separados por `;`) |
| Directo | `keys: { groq: [...], openrouter: [...] }` en la llamada |

Un fichero `.env` se parsea como `CLAVE=valor`. Un fichero JSON de secretos se recorre por el **nombre de la
propiedad**: cualquier camino que contenga `groq` aporta llaves de Groq y cualquier camino que contenga
`openrouter` aporta llaves de OpenRouter — **pero solo si el valor es de verdad una credencial**: la hoja se
llama como una llave (`apiKey`, `key`, `token`…) o el valor tiene el prefijo del proveedor (`gsk_…`, `sk-or-…`).
Así la URL base, los ids de modelo y las notas del JSON **no** se cuelan como llaves.

El **estado de enfriamiento** (qué llave está en cuarentena y hasta cuándo) se puede guardar en un fichero:
`state: { path: '/ruta/estado.json' }`. Por defecto vive solo en memoria.

## Reglas fijas del módulo

1. **OpenRouter solo con modelos `:free`**: si el id del modelo no termina en `:free`, no se llama. El candado
   está en el código y hay una prueba que lo comprueba.
2. **El orden de la cadena manda**: los diez modelos de OpenRouter se prueban del primero al último y se saltan
   los que están en pausa (ver [free-ai](#free-ai)).
3. **El enfriamiento es por MODELO** (5 min y cada fallo seguido lo dobla, hasta 6 h; un acierto lo pone a cero) y
   lo comparten las dos llaves. Solo los fallos de la **llave** (401/402/403 y el 429 del límite diario) enfrían
   la llave, y no castigan al modelo.
4. **Rotación**: round-robin entre las (llave, modelo) libres; una llave que da 401/402/403 o el 429 del límite
   diario entra en enfriamiento (hasta el reinicio del día) y se salta hasta que se enfría.
5. **La llave nunca se escribe** en la respuesta, en los logs ni en el estado: solo su identificador corto.

## Cómo se trabaja aquí

```bash
deno task check      # tipos
deno task test       # pruebas (Deno)
deno task test:plugins # pruebas de los plugins de DER (Deno)
deno task test:node  # pruebas (Node ≥ 22)
deno task test:all   # todo lo anterior
deno task scan       # la puerta: nada de secretos ni de datos del sistema
deno task publish    # check + test:all + scan (lo que se ejecuta antes de cada push)
```

El escaneo de secretos es **obligatorio antes de cada push**: este repo es público.

Las herramientas viven en [`agents/scripts/`](agents/scripts/README.md): `secret-scan.mjs`, `pin.mjs`
(fija o consulta el SHA de un módulo), `vendorize.mjs` y `migrate-channel.ts` (la migración de las tablas del canal,
con reversión). Los runbooks y las specs están en [`agents/runbooks/`](agents/runbooks/README.md) y
[`agents/specs/`](agents/specs/README.md).
