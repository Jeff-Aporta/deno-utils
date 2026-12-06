# Inventario de utilidades duplicadas entre repos

> Barrido del 3-dic-2026 (autor del encargo). Para cada utilidad: **dónde está** (repos) y **qué se hace**
> con ella. Lo genérico y transversal sale a este repo (`deno-utils`); lo de UI se queda en `iswc-base`;
> lo de datos/API se queda en `DER`; lo específico de un nodo se queda en su repo con config local.

## Decisión por tipo (resumen)

| Utilidad | Dónde está (repos) | Decisión |
|---|---|---|
| **Lenguaje y STT gratis** (Groq + OpenRouter `:free`, rotación, enfriamiento, Whisper) | `dsh-agentes`, `dsh-minimax` (espejo), `crm` (`api-crm/src/ia.ts`, `api-crm/src/transcribir.ts`), `muestralo-full/base/muestralo-crm` (copia literal del de crm), `iswc-base` (sondeo de proveedores) | **Destilada a `deno-utils/ia-gratis`** (hecho). `dsh-agentes` ya la consume vendorizada y pineada. `crm` ya la consume **vendorizada y pineada** (pin `58ed5ee`, 4-dic-2026; lo de DeepSeek de pago se queda en su repo) |
| **Lectura de `.env` / secretos** | `whatsapp-bot` (`src/config.ts:48` y `src/dsh.ts:44`, duplicado dentro del repo), `dsh-agentes` (`herramientas/llaves-gratis.mjs:25`, `herramientas/avisos.mjs:23`), `dsh-minimax` (copia), `crm` (`api-crm/src/entorno.ts:9`), `muestralo-full/base/muestralo-crm/api-crm/src/entorno.ts` (copia literal), `estudio-videos` (`tools/env-desde-secrets.mjs`) | **El parser genérico ya está en `deno-utils/ia-gratis` (`parsearEnv`)**. Lo que es *config del nodo* (qué fichero, qué clave) **NO sale de aquí**: se queda en cada repo. Encargos `dedup-*` para el parser |
| **Reintentos y backoff** (exponencial, azar, `Retry-After`) | `whatsapp-bot` (`src/graph.ts:36`), `iswc-base` (`src/vendor-distributions/client/testing/stagehand.ts:184`), `crm` (`api-crm/src/ia.ts:404`), `muestralo-full/base/muestralo-crm/api-crm/src/ia.ts:404` (copia literal), `muestralo-full/base/muestralo-cli/src/js/core/ws.ts:141`, `der` (`src/03-plugins/sis-websocket/client.ts:77`), `dsh-perfiles` (`reservas.mjs:39`) | **Genérico → `deno-utils/reintentos`** (hecho): `reintentar()` con espera creciente, azar y `Retry-After`. Lo que decide *qué* se reintenta (reglas de negocio) se queda en cada repo |
| **Escritura atómica** (`.tmp` + renombrar) | `dsh-agentes` (`gestor.mjs:55`, `vivo.mjs:30`, `lote.mjs:151`, `avisos.mjs:47`), `dsh-minimax` (espejo), `dsh-perfiles`, `dsh-homogenize` (`plugin/lib/wip.js:38`), `iswc-base` (`src/vendor-distributions/shared/testing/test-cooldown.ts:94`), `estudio-videos` (`tools/adjunto-biblioteca.mjs:26`), `avatar` (copia del de iswc-base) | **Genérico → `deno-utils/ficheros`** (hecho): `escribirAtomico()`. Encargos `dedup-*` |
| **Envío a Telegram** (Bot API) | `dsh-agentes` (`herramientas/avisos.mjs:74`), `dsh-minimax` (copia), `dsh-telegram` y `dsh-chat-assistant` (`mensaje/transportes/tg.mjs:27`, **byte a byte idénticos**), `dsh-perfiles` (`telegram-tareas.mjs`), `dsh-homogenize` (`repos/dsh-chat-assistant/mensaje/transportes/tg.mjs`), `estudio-videos` (`telegram/mandar-quiz.mjs`, `telegram/mandar-a-tema.mjs`) | **Genérico → `deno-utils/telegram`** (hecho): `enviarTelegram()` (troceado, reintentos) y, desde el 3-dic-2026, el **transporte completo** (`enviarMensajeTelegram`, `editarMensajeTelegram`, `borrarMensajeTelegram`, `llamarMetodoTelegram`): una sola implementación para todos. Lo específico del bot (plantillas, temas, quizzes) se queda en su repo |
| **Clientes HTTP reutilizables** (fetch con cabeceras/token) | `muestralo-full/base/muestralo-cli/src/js/core/api.ts:189`, `muestralo-v2/src/js/core/api.ts:189` (copia literal), `crm/api-crm/src/wompi-cliente.ts:76` | **NO entra aquí**: son clientes de producto (con su token y su API). Se quedan donde están |
| **Fechas y formatos** (`Intl.DateTimeFormat`, `Intl.RelativeTimeFormat`, `es-CO`) | `iswc-base` (`format-date.ts`, `relative-time.ts`, `localize.ts:122`), `crm` (`pagos-vista.ts:71`), `muestralo-v2` (`dominio/formato.ts:50`), `cocontable` (front `ui.ts:32` y api `base.ts:82`), `avatar` (`formato.ts:154`), `whatsapp-bot` (`formato.ts`, `raices.ts:152`) | **NO entra aquí**: es capa de UI → vive en `iswc-base` (`format-date`, `relative-time`, `format-number`). Los duplicados intra-repo de `crm`/`cocontable`/`whatsapp-bot` se unifican **contra `iswc-base`**, no contra este repo |
| **Dinero y números** (`Intl.NumberFormat('es-CO')`) | `iswc-base` (`format-number.ts`), `crm` (3 copias: `pagos-vista.ts:66`, `apps-pedidos.ts:213`, `pagos-asistente.ts:145`), `cocontable`, `avatar`, `whatsapp-bot` (`formato.ts:10` y `raices.ts:152`) | **NO entra aquí**: es UI → `iswc-base` |
| **Rotación de llaves de IA** (elegir la de más cupo) | `dsh-agentes` (`nemotron-llaves.mjs`, `cuota.mjs`), `dsh-perfiles` (`relevo.mjs`, `claves.mjs`) | **NO entra aquí**: es del mundo MiniMax/cuota, no de la IA gratis. Se queda en `dsh-agentes`/`dsh-perfiles` |
| **SSH / shell remoto** | `dsh-agentes` (`comun.mjs:119`), `dsh-minimax` (espejo), `dsh-perfiles` (`ssh.mjs`) | **NO entra aquí**: es del gestor de agentes, no transversal a los productos |
| **Clientes Groq/OpenRouter/Whisper ya existentes** | `crm/api-crm/src/ia.ts:122` y `transcribir.ts:220`, `muestralo-full/base/muestralo-crm/api-crm/src/*` (copia literal), `iswc-base` (`src/ai/motores/stt.ts:7`, `proveedores-llm.ts:102`), `der` (`src/03-plugins/common/llm.ts:29`) | **La parte gratis y OpenAI-compatible va a `deno-utils/ia-gratis`** (hecho). `iswc-base` mantiene su STT local (whisper-tiny en el navegador, no es Groq). `der` mantiene su controller genérico (delega en el consumidor). `crm` y `muestralo-full` adoptan `deno-utils` con un encargo `dedup-*` |

## Lo que hay en este repo ahora

| Módulo | Qué da |
|---|---|
| `ia-gratis/` | `completarGratis`, `transcribirGratis`, lectura de llaves (`.env` y JSON de secretos), estado de enfriamiento, candado `:free`, CLI `probar`/`transcribir` |
| `reintentos/` | `reintentar()`: espera creciente con azar y `Retry-After` |
| `ficheros/` | `escribirAtomico()`: escribe en `.tmp` y renombra (nunca deja el fichero a medias) |
| `telegram/` | `enviarTelegram()`: envío a la Bot API, troceado y con reintentos |

## Encargos encolados (cambio de los consumidores)

Uno por repo que tiene la utilidad duplicada. **Cada uno espera al encargo `agents-<repo>`** de su repo (para
no fusionar cambios entre encargos):

| Encargo | Repo | Qué cambia |
|---|---|---|
| `dedup-crm` | `projs/crm` | el cliente Groq/OpenRouter y el STT pasan a `deno-utils/ia-gratis` (lo de DeepSeek de pago se queda) | **hecho** (4-dic-2026): el CRM vendoriza `ia-gratis` con el pin `58ed5ee` (`api-crm/vendor/deno-utils/vendor.json`); `completarGratis` y `transcribirGratis` sustituyen a la copia propia; DeepSeek y el motor de Qwen STT se quedan en el CRM |
| `dedup-whatsapp-bot` | `transversales/whatsapp-bot` | el parser de `.env` (duplicado dentro del repo) y el reintento con `Retry-After` pasan a `deno-utils` | **hecho** (3-dic-2026): vendoriza `ia-gratis` y `reintentos` con el pin `324c833`; el STT ya venía del módulo compartido |
| `dedup-dsh-telegram` | `D:/VPS/transversales/dsh-telegram` | el transporte de Telegram (idéntico al de chat-assistant) pasa a `deno-utils` | **hecho** (3-dic-2026): `dsh-telegram` y `dsh-chat-assistant` son **el MISMO repo** (en GitHub, `dsh-telegram` redirige a `dsh-chat-assistant`: el mismo `id`), así que el transporte lo quita `dedup-dsh-chat-assistant` y **no hay copia que borrar dos veces** |
| `dedup-dsh-chat-assistant` | `D:/VPS/transversales/dsh-full/agentes/dsh-chat-assistant` | el transporte de Telegram y la transcripción de voz pasan a `deno-utils` | **hecho** (3-dic-2026): borra su copia del transporte (`mensaje/transportes/tg.mjs`) y usa el módulo compartido vendorizado y pineado (`telegram`, `ia-gratis`, `reintentos` @ `aded3a7`); la transcripción de voz ya venía de la función compartida |
| `dedup-iswc-base` | `transversales/iswc-base` | el backoff con `Retry-After` y la escritura atómica pasan a `deno-utils` (las fechas y los números se quedan en iswc-base) | espera a `agents-iswc-base` |

Además, los dos bots de STT (`stt-whatsapp` y `stt-telegram`) consumen `ia-gratis` por pin SHA: los dos usan la
**misma** función `transcribirGratis` del módulo público.

### El STT de los dos bots (estado)

| Bot | Qué usa | Estado |
|---|---|---|
| WhatsApp | `vendor/deno-utils/ia-gratis/mod.mjs` → `transcribirGratis` (el módulo público, pin `58ed5ee`) | **hecho**: el bot descarga el medio, transcribe, guarda la transcripción en el historial y contesta con lo que oyó (con runbook y ronda de ensayos propios) |
| Telegram | `vendor/deno-utils/ia-gratis/mod.mjs` → `transcribirGratis` (el mismo módulo) | **hecho** (3-dic-2026): el bot de Telegram (`muestralo-tg`) vendoriza `ia-gratis` y transcribe con `transcribirGratis` (la misma función que el de WhatsApp) |

Los dos bots llevan el **mismo pin** (`58ed5ee`, el commit donde `ia-gratis` cambió por última vez), así que son
literalmente la misma función: el runbook `stt-consumidores` dice cómo igualarlos si uno se mueve.

## Reglas para no volver a duplicar

1. Si la utilidad la usan **dos repos o más** y es **genérica** (ni UI, ni datos, ni de un producto): sale a
   `deno-utils` y se consume **vendorizada y pineada por SHA** (o por CDN con el SHA en la URL).
2. Si es de **UI**: `iswc-base`.
3. Si es de **datos o API de un producto**: se queda en el repo del producto (o en `DER` si la comparten
   varias apps de datos).
4. Si es **de un nodo** (su config, sus rutas, sus llaves): se queda en su repo, leyendo de su config local.
5. **Un repo público no lleva datos del sistema**: ni IPs, ni hosts, ni rutas de secretos, ni nombres de
   llaves. Eso entra por la config local de cada nodo. El escaneo de secretos lo comprueba antes de cada push.
6. **Antes de duplicar trabajo, mira el `id` del repo en GitHub**: si un encargo nombra un repo que parece
   la copia de otro, se compara el `id` (`gh api repos/<dueño>/<repo> --jq .id`). Si los dos dan el **mismo
   `id`**, es **el mismo repo renombrado** (GitHub redirige el nombre viejo): hay **una sola** implementación
   y el trabajo puede estar ya hecho en `main`. Se trae `main`, se verifica y **no se vuelve a escribir lo
   mismo** (ni a abrir un encargo que ya está cerrado).
