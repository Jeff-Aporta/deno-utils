// free-ai/mod.mjs — LENGUAJE Y VOZ GRATIS para cualquier nodo (PC, VPS o uno nuevo).
//
// QUÉ HACE
//   completeFree(messages, options)  → una completación de lenguaje (Groq + OpenRouter :free)
//   transcribeFree(bytes, options)   → la transcripción de un audio (Whisper de Groq)
//   routes(options) / keys(options)  → de dónde salen las llaves y con qué modelos se llama
//
// CÓMO SE USA EL MÓDULO (todo configurable, nada del sistema dentro)
//   - Las llaves salen del ENTORNO (GROQ_API_KEY, GROQ_API_KEY_1..N, GROQ_API_KEYS,
//     OPENROUTER_API_KEY, OPENROUTER_API_KEY_1..N) y de los FICHEROS que le pase el consumidor
//     (`files`, o la variable de entorno FREE_AI_FILES; `IA_GRATIS_ARCHIVOS` sigue como alias).
//   - El estado de enfriamiento vive en memoria o en un fichero (`state: { path }`).
//   - `fetch` se puede sustituir (para las pruebas) y `wait` también.
//
// REGLAS FIJAS
//   - OpenRouter: SOLO modelos `:free`. Si el id no termina en `:free`, no se llama (candado).
//   - Una llave que da 429/402/5xx entra en enfriamiento (retry-after o 20 s → 60 s → 5 min) y se salta.
//   - Nunca se escribe una llave en los logs ni en la respuesta: solo su identificador corto.
import {
  currentEnv,
  DEFAULT_GROQ_MODELS,
  DEFAULT_OPENROUTER_MODELS,
  DEFAULT_STT_MODELS,
  GROQ_CHAT_URL,
  GROQ_STT_URL,
  isFree,
  keys,
  modelsFor,
  OPENROUTER_CHAT_URL,
  parseEnv,
  routes,
  sttRoutes,
} from "./keys.mjs";
import { fileState, inMemoryState, keyId, stateFor } from "./state.mjs";

export { currentEnv, isFree, keys, modelsFor, parseEnv, routes, sttRoutes };
export { fileState, inMemoryState, keyId, stateFor };
export { DEFAULT_GROQ_MODELS, DEFAULT_OPENROUTER_MODELS, DEFAULT_STT_MODELS, GROQ_CHAT_URL, GROQ_STT_URL, OPENROUTER_CHAT_URL };

/** La espera por defecto. */
const defaultWait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Turno de rotación (solo se usa si el estado no trae el suyo; el estado manda). */
let turn = 0;

/** Las opciones de red y de estado, con sus valores por defecto. */
function context(options = {}) {
  const statePath = options.statePath ?? options.estadoRuta;
  const state = stateFor(options.state ?? options.estado ?? (statePath ? { path: statePath } : {}));
  return {
    fetch: options.fetch ?? globalThis.fetch,
    wait: options.wait ?? options.espera ?? defaultWait,
    state: state.next ? state : { ...state, next: () => turn++ },
    env: options.env ?? options.entorno ?? currentEnv(),
  };
}

/** Los mensajes a partir de un texto suelto (comodidad). */
export function asMessages(text, system = null) {
  const m = [];
  if (system) m.push({ role: "system", content: system });
  m.push({ role: "user", content: String(text ?? "") });
  return m;
}

/**
 * Una completación gratis. `json: true` exige un objeto y lo devuelve con sus campos
 * (más `_modelo` y `_llave` para saber quién respondió).
 * @param {Array<{role: string, content: string}>} messages
 * @param {object} [options]
 * @param {boolean} [options.json=true] Que la respuesta sea un objeto JSON.
 * @param {number} [options.maxTokens=3000]
 * @param {number} [options.temperature=0.2] La temperatura (`temperatura`, alias).
 * @param {number} [options.attempts] Cuántos intentos como máximo (por defecto, 2 por ruta) (`intentos`, alias).
 * @param {object[]} [options.routes] Rutas ya calculadas (para las pruebas) (`rutas`, alias).
 * @param {{groq?: string[], openrouter?: string[]}} [options.keys] Llaves explícitas (tienen prioridad) (`llaves`, alias).
 * @param {string[]} [options.files] Ficheros de llaves que decide el consumidor (.env o JSON de secretos) (`archivos`, alias).
 * @param {string[]} [options.groqModels] Los modelos de Groq a probar (`modelosGroq`, alias).
 * @param {string[]} [options.openrouterModels] Los modelos de OpenRouter (SOLO los `:free`) (`modelosOpenRouter`, alias).
 * @param {typeof fetch} [options.fetch] El fetch (para las pruebas).
 * @param {(ms: number) => Promise<void>} [options.wait] La espera (para las pruebas) (`espera`, alias).
 * @param {object} [options.state] El estado del enfriamiento ({path} en un fichero, o en memoria) (`estado`, alias).
 * @param {number} [options.timeoutMs] Milisegundos del tiempo límite de la petición (`timeout`, alias).
 * @param {number} [options.waitMs] Qué se espera si todas las llaves están en enfriamiento (`esperaMs`, alias).
 * @param {object} [options.env] Variables de entorno (`entorno`, alias).
 * @param {string[]} [options.sttModels] Los modelos de STT a probar (`modelosStt`, alias).
 *
 * Durante el periodo de gracia (migración de idioma, 11-dic-2026) se aceptan también los nombres viejos:
 * `temperatura`, `intentos`, `rutas`, `llaves`, `archivos`, `modelosGroq`, `modelosOpenRouter`, `espera`,
 * `estado` y `timeout`.
 * @param {number} [options.temperatura] Alias de `temperature` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.intentos] Alias de `attempts` (deprecated; se retira tras la Ola 5).
 * @param {object[]} [options.rutas] Alias de `routes` (deprecated; se retira tras la Ola 5).
 * @param {{groq?: string[], openrouter?: string[]}} [options.llaves] Alias de `keys` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.archivos] Alias de `files` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosGroq] Alias de `groqModels` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosOpenRouter] Alias de `openrouterModels` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosStt] Alias de `sttModels` (deprecated; se retira tras la Ola 5).
 * @param {Function} [options.espera] Alias de `wait` (deprecated; se retira tras la Ola 5).
 * @param {object} [options.estado] Alias de `state` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.timeout] Alias de `timeoutMs` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.esperaMs] Alias de `waitMs` (deprecated; se retira tras la Ola 5).
 * @param {object} [options.entorno] Alias de `env` (deprecated; se retira tras la Ola 5).
 * @returns {Promise<object>} El objeto pedido (o `{ texto }` si `json: false`).
 */
export async function completeFree(messages, options = {}) {
  const json = options.json ?? true;
  const maxTokens = options.maxTokens ?? 3000;
  const temperatura = options.temperature ?? options.temperatura ?? 0.2;
  const ctx = context(options);
  const all = options.routes ?? options.rutas ?? routes({
    env: ctx.env,
    keys: options.keys ?? options.llaves,
    files: options.files ?? options.archivos,
    groqModels: options.groqModels ?? options.modelosGroq,
    openrouterModels: options.openrouterModels ?? options.modelosOpenRouter,
  });
  if (!all.length) throw new Error("sin llaves gratis: define GROQ_API_KEY/OPENROUTER_API_KEY o pásalas en `llaves`");
  const limit = options.attempts ?? options.intentos ?? all.length * 2;
  let last = "";
  for (let i = 0; i < limit; i++) {
    const free = all.filter((p) => ctx.state.isFree(keyId(p)));
    if (!free.length) {
      const min = Math.min(...all.map((p) => ctx.state.until(keyId(p))));
      await ctx.wait(Math.max(1000, Math.min(60000, min - Date.now())));
      continue;
    }
    const p = free[ctx.state.next() % free.length];
    if (p.prov === "openrouter" && !isFree(p.modelo)) continue; // candado: nunca se paga
    try {
      const body = { model: p.modelo, messages, temperature: temperatura, max_tokens: maxTokens };
      if (json && p.prov === "groq") body.response_format = { type: "json_object" };
      if (p.prov === "groq" && /gpt-oss/.test(p.modelo)) body.reasoning_effort = "low";
      if (p.prov === "openrouter") body.reasoning = { effort: "low", exclude: true };
      const r = await ctx.fetch(p.url, {
        method: "POST",
        headers: { authorization: "Bearer " + p.key, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(options.timeoutMs ?? options.timeout ?? 90000),
      });
      if (r.status === 429 || r.status === 402 || r.status >= 500) {
        const ra = Number(r.headers?.get?.("retry-after"));
        ctx.state.cool(keyId(p), ra ? ra * 1000 : undefined);
        last = `${keyId(p)} ${r.status}`;
        continue;
      }
      const j = await r.json();
      if (j?.error) {
        last = `${keyId(p)} ${p.modelo}: ${j.error.message ?? j.error}`;
        if (/rate|quota|limit/i.test(last)) ctx.state.cool(keyId(p));
        continue;
      }
      const text = j?.choices?.[0]?.message?.content ?? "";
      ctx.state.heal(keyId(p));
      const meta = { _modelo: `${p.prov}/${p.modelo}`, _llave: "…" + String(p.key).slice(-4) };
      if (!json) return { texto: text, ...meta };
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) {
        last = `${keyId(p)} ${p.modelo}: sin JSON`;
        continue;
      }
      try {
        return { ...JSON.parse(m[0]), ...meta };
      } catch {
        last = `${keyId(p)} ${p.modelo}: JSON roto`;
      }
    } catch (e) {
      last = `${keyId(p)}: ${e.message}`;
    }
  }
  throw new Error("ningún modelo gratis respondió: " + last);
}

/**
 * La transcripción de un audio con Whisper de Groq (rotando las llaves).
 *
 * LANZA si no puede transcribir (no hay llaves, no hay red, no hay cuota): quien llama decide.
 *
 * @param {Uint8Array|ArrayBuffer|Blob} bytes El audio.
 * @param {object} [options]
 * @param {string} [options.name='audio.ogg'] Nombre del fichero (Groq mira la extensión) (`nombre`, alias).
 * @param {string} [options.language] El idioma del audio (VACÍO = que Whisper lo detecte solo) (`idioma`, alias).
 * @param {string} [options.type='audio/ogg'] Tipo MIME (`tipo`, alias).
 * @param {{groq?: string[], openrouter?: string[]}} [options.keys] Llaves explícitas (tienen prioridad) (`llaves`, alias).
 * @param {string[]} [options.files] Ficheros de llaves que decide el consumidor (.env o JSON de secretos) (`archivos`, alias).
 * @param {object} [options.state] El estado del enfriamiento ({path} en un fichero, o en memoria) (`estado`, alias).
 * @param {typeof fetch} [options.fetch] El fetch (para las pruebas).
 * @param {(ms: number) => Promise<void>} [options.wait] La espera (para las pruebas) (`espera`, alias).
 * @param {number} [options.attempts] Cuántos intentos como máximo (`intentos`, alias).
 * @param {number} [options.timeoutMs] Milisegundos del tiempo límite de la petición (`timeout`, alias).
 * @param {number} [options.waitMs] Qué se espera si todas las llaves están en enfriamiento (`esperaMs`, alias).
 * @param {string[]} [options.sttModels] Los modelos de STT a probar (por defecto, los de Whisper) (`modelosStt`, alias).
 * @param {object} [options.env] Variables de entorno (`entorno`, alias).
 *
 * Durante el periodo de gracia (migración de idioma, 11-dic-2026) se aceptan también los nombres viejos:
 * `nombre`, `idioma`, `tipo`, `llaves`, `archivos`, `estado`, `espera`, `intentos`, `timeout`, `esperaMs` y
 * `modelosStt`.
 * @param {string} [options.nombre] Alias de `name` (deprecated; se retira tras la Ola 5).
 * @param {string} [options.idioma] Alias de `language` (deprecated; se retira tras la Ola 5).
 * @param {string} [options.tipo] Alias de `type` (deprecated; se retira tras la Ola 5).
 * @param {{groq?: string[], openrouter?: string[]}} [options.llaves] Alias de `keys` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.archivos] Alias de `files` (deprecated; se retira tras la Ola 5).
 * @param {object} [options.estado] Alias de `state` (deprecated; se retira tras la Ola 5).
 * @param {Function} [options.espera] Alias de `wait` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.intentos] Alias de `attempts` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.timeout] Alias de `timeoutMs` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.esperaMs] Alias de `waitMs` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosStt] Alias de `sttModels` (deprecated; se retira tras la Ola 5).
 * @param {object} [options.entorno] Alias de `env` (deprecated; se retira tras la Ola 5).
 * @returns {Promise<{texto: string, _modelo: string, _llave: string}>}
 */
export async function transcribeFree(bytes, options = {}) {
  // El idioma es OPCIONAL: si no se dice, Whisper lo detecta solo (una nota de voz en inglés,
  // traducida como si fuera español, salía mal).
  const nombre = options.name ?? options.nombre ?? "audio.ogg";
  const idioma = options.language ?? options.idioma ?? "";
  const tipo = options.type ?? options.tipo ?? "audio/ogg";
  const ctx = context(options);
  const all = options.routes ?? options.rutas ?? sttRoutes({
    env: ctx.env,
    keys: options.keys ?? options.llaves,
    files: options.files ?? options.archivos,
    sttModels: options.sttModels ?? options.modelosStt,
  });
  if (!all.length) throw new Error("sin llaves de Groq para STT: define GROQ_API_KEY o pásalas en `llaves`");
  let last = "";
  for (let i = 0; i < (options.attempts ?? options.intentos ?? all.length * 2); i++) {
    const free = all.filter((p) => ctx.state.isFree(keyId(p)));
    if (!free.length) {
      await ctx.wait(options.waitMs ?? options.esperaMs ?? 5000);
      continue;
    }
    const p = free[ctx.state.next() % free.length];
    const fd = new FormData();
    fd.append("file", new Blob([bytes], { type: tipo }), nombre);
    fd.append("model", p.modelo);
    if (idioma) fd.append("language", idioma);
    fd.append("response_format", "json");
    try {
      const r = await ctx.fetch(p.url, {
        method: "POST",
        headers: { authorization: "Bearer " + p.key },
        body: fd,
        signal: AbortSignal.timeout(options.timeoutMs ?? options.timeout ?? 120000),
      });
      if (r.status === 429 || r.status === 402 || r.status >= 500) {
        const ra = Number(r.headers?.get?.("retry-after"));
        ctx.state.cool(keyId(p), ra ? ra * 1000 : undefined);
        last = `${keyId(p)} ${r.status}`;
        continue;
      }
      const j = await r.json();
      if (j?.error) {
        last = `${keyId(p)}: ${j.error.message ?? j.error}`;
        continue;
      }
      ctx.state.heal(keyId(p));
      return { texto: String(j?.text ?? "").trim(), _modelo: `groq/${p.modelo}`, _llave: "…" + String(p.key).slice(-4) };
    } catch (e) {
      last = `${keyId(p)}: ${e.message}`;
    }
  }
  throw new Error("STT gratis falló: " + last);
}

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `completeFree` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const completarGratis = completeFree;
/** @deprecated Renombrado a `transcribeFree` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const transcribirGratis = transcribeFree;
/** @deprecated Renombrado a `asMessages` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const comoMensajes = asMessages;
/** @deprecated Renombrado a `keys` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const llaves = keys;
/** @deprecated Renombrado a `routes` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const rutas = routes;
/** @deprecated Renombrado a `sttRoutes` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const rutasStt = sttRoutes;
/** @deprecated Renombrado a `modelsFor` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const modelosDe = modelsFor;
/** @deprecated Renombrado a `isFree` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const esGratis = isFree;
/** @deprecated Renombrado a `currentEnv` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const entornoActual = currentEnv;
/** @deprecated Renombrado a `parseEnv` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const parsearEnv = parseEnv;
/** @deprecated Renombrado a `stateFor` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const estadoDe = stateFor;
/** @deprecated Renombrado a `inMemoryState` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const estadoEnMemoria = inMemoryState;
/** @deprecated Renombrado a `fileState` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const estadoEnFichero = fileState;
/** @deprecated Renombrado a `keyId` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const idLlave = keyId;
/** @deprecated Renombrado a `DEFAULT_GROQ_MODELS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const MODELOS_GROQ_POR_DEFECTO = DEFAULT_GROQ_MODELS;
/** @deprecated Renombrado a `DEFAULT_OPENROUTER_MODELS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const MODELOS_OPENROUTER_POR_DEFECTO = DEFAULT_OPENROUTER_MODELS;
/** @deprecated Renombrado a `DEFAULT_STT_MODELS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const MODELOS_STT_POR_DEFECTO = DEFAULT_STT_MODELS;
/** @deprecated Renombrado a `GROQ_CHAT_URL` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const URL_GROQ_CHAT = GROQ_CHAT_URL;
/** @deprecated Renombrado a `OPENROUTER_CHAT_URL` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const URL_OPENROUTER_CHAT = OPENROUTER_CHAT_URL;
/** @deprecated Renombrado a `GROQ_STT_URL` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const URL_GROQ_STT = GROQ_STT_URL;
