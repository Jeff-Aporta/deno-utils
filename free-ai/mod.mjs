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
import { fileState, inMemoryState, keyId, modelId, stateFor } from "./state.mjs";

export { currentEnv, isFree, keys, modelsFor, parseEnv, routes, sttRoutes };
export { fileState, inMemoryState, keyId, modelId, stateFor };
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

/** Quién es este proceso en las sondas (solo sirve para saber quién se quedó con la sonda). */
const PROBE_OWNER = `p${typeof process !== "undefined" ? process.pid ?? 0 : 0}-${Math.random().toString(36).slice(2, 8)}`;

/** El turno de rotación de las llaves DENTRO de un modelo (la «llave que toca»). */
let keyTurn = 0;

/**
 * Los grupos de rutas por modelo, en el orden en que aparecen: EL ORDEN MANDA.
 * Un modelo de OpenRouter que no sea `:free` se queda fuera (candado: nunca se paga).
 * @param {object[]} routes Las rutas (llave × modelo).
 * @returns {{prov: string, modelo: string, url: string, routes: object[]}[]}
 */
function groupRoutes(routes) {
  const groups = [];
  const seen = new Map();
  for (const route of routes) {
    if (route.prov === "openrouter" && !isFree(route.modelo)) continue; // candado: nunca se paga
    const id = `${route.prov}|${route.modelo}`;
    let group = seen.get(id);
    if (!group) {
      group = { prov: route.prov, modelo: route.modelo, url: route.url, routes: [] };
      seen.set(id, group);
      groups.push(group);
    }
    group.routes.push(route);
  }
  return groups;
}

/** Gira una lista para que empiece por el elemento que toca (la «llave que toca»). */
function rotate(list, turn) {
  if (!list.length) return [];
  const k = ((turn % list.length) + list.length) % list.length;
  return [...list.slice(k), ...list.slice(0, k)];
}

/** ¿Se puede probar este grupo ahora? (el modelo no está en pausa y hay alguna llave libre). */
function groupUsable(ctx, group) {
  if (ctx.state.modelUntil(modelId(group.prov, group.modelo)) > Date.now()) return false;
  return group.routes.some((r) => ctx.state.isFree(keyId(r)));
}

/** El `retry-after` de la respuesta (en ms; 0 si no viene). */
function retryAfterOf(r) {
  const value = Number(r?.headers?.get?.("retry-after"));
  return Number.isFinite(value) && value > 0 ? value * 1000 : 0;
}

/** El cuerpo de la respuesta, sin que un error de lectura rompa la cadena. */
async function safeJson(r) {
  try {
    return await r.json();
  } catch {
    return {};
  }
}

/** El mensaje de error de la respuesta (si lo hay). */
function errorMessage(data) {
  const error = data?.error;
  if (!error) return "";
  if (typeof error === "string") return error;
  return String(error.message ?? error.code ?? "");
}

/** ¿Es el límite DIARIO de la cuenta (fallo de la llave) o un 429 del proveedor (fallo del modelo)? */
function isDailyLimit(message) {
  return /daily|per[- _]?day|d[ií]as|diario|l[ií]mite diario|credit limit|l[ií]mite de cr[eé]dito/i.test(String(message ?? ""));
}

/** El reinicio del día de la cuenta (medianoche UTC): la llave se enfría hasta ahí. */
function nextDailyReset() {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
}

/** Cuánto se enfría una llave que falló (hasta su reinicio; si el `retry-after` es mayor, manda ese). */
function keyCooldownMs(retryAfterMs, options = {}) {
  const reset = Number(options.keyResetAt ?? nextDailyReset());
  const until = Math.max(reset, Date.now() + (Number(retryAfterMs) || 0));
  return Math.max(1000, until - Date.now());
}

/**
 * Una llamada al proveedor: dice si respondió, y si no, de QUIÉN es el fallo (el modelo o la llave).
 * @returns {Promise<{kind: string, detail: string, retryAfterMs?: number, result?: object}>}
 */
async function callRoute(ctx, route, options, bodyFor) {
  const kid = keyId(route);
  const detail = (text) => `${kid} ${route.modelo}: ${text}`;
  try {
    const r = await ctx.fetch(route.url, {
      method: "POST",
      headers: { authorization: "Bearer " + route.key, "content-type": "application/json" },
      body: JSON.stringify(bodyFor(route)),
      signal: AbortSignal.timeout(options.timeoutMs ?? options.timeout ?? 90000),
    });
    const status = Number(r?.status ?? 0);
    const retryAfterMs = retryAfterOf(r);
    const data = await safeJson(r);
    const message = errorMessage(data);
    if (status === 401 || status === 402 || status === 403) {
      // Fallo de la LLAVE: no castiga al modelo.
      return { kind: "key", detail: detail(`${status}`), retryAfterMs };
    }
    if (status === 429) {
      const kind = isDailyLimit(message) ? "key" : "model";
      return { kind, detail: detail(`429 ${message}`.trim()), retryAfterMs };
    }
    if (status === 404 || status >= 500 || status < 200 || status >= 300) {
      // 404, 5xx y otros: fallo del MODELO.
      return { kind: "model", detail: detail(`${status} ${message}`.trim()), retryAfterMs };
    }
    if (data?.error) {
      const kind = isDailyLimit(message) ? "key" : "model";
      return { kind, detail: detail(message), retryAfterMs };
    }
    const text = data?.choices?.[0]?.message?.content ?? "";
    if (!String(text).trim()) return { kind: "model", detail: detail("respuesta vacía"), retryAfterMs };
    const meta = { _modelo: `${route.prov}/${route.modelo}`, _llave: "…" + String(route.key).slice(-4) };
    if (options.json === false) return { result: { texto: text, ...meta } };
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return { kind: "skip", detail: detail("sin JSON") };
    try {
      return { result: { ...JSON.parse(match[0]), ...meta } };
    } catch {
      return { kind: "skip", detail: detail("JSON roto") };
    }
  } catch (e) {
    // Tiempo agotado o red caída: cuenta como fallo del MODELO.
    return { kind: "model", detail: detail(e?.message ?? String(e)) };
  }
}

/**
 * Prueba un grupo (un modelo con sus llaves): la «llave que toca» y, si el fallo es de la llave, la otra.
 * @returns {Promise<{result?: object, detail: string, called: number}>}
 */
async function callGroup(ctx, group, options, bodyFor) {
  const mid = modelId(group.prov, group.modelo);
  const ordered = rotate(group.routes, keyTurn++);
  let detail = "";
  let called = 0;
  for (const route of ordered) {
    const kid = keyId(route);
    if (!ctx.state.isFree(kid)) continue; // la llave está en pausa
    const outcome = await callRoute(ctx, route, options, bodyFor);
    called += 1;
    if (outcome.result) {
      ctx.state.healModel(mid);
      ctx.state.heal(kid);
      return { result: outcome.result, detail, called };
    }
    detail = outcome.detail || detail;
    if (outcome.kind === "key") {
      // Fallo de la LLAVE: se enfría hasta su reinicio y se prueba con la otra llave del mismo modelo.
      ctx.state.cool(kid, keyCooldownMs(outcome.retryAfterMs, options));
      continue;
    }
    if (outcome.kind === "model") {
      // Fallo del MODELO: entra en pausa (5 min y cada fallo seguido lo dobla, hasta 6 h).
      ctx.state.coolModel(mid, outcome.retryAfterMs);
      return { detail, called };
    }
    // "skip": el modelo respondió pero no sirve: no es un fallo suyo, se sigue con el siguiente.
    return { detail, called };
  }
  return { detail: detail || `${group.modelo}: no hay llave libre`, called };
}

/**
 * Prueba un grupo respetando la SONDA: cuando la pausa de un modelo venció, solo UNA llamada lo prueba
 * (las demás lo saltan hasta saber el resultado).
 */
async function tryGroup(ctx, group, options, bodyFor) {
  const mid = modelId(group.prov, group.modelo);
  if (ctx.state.modelUntil(mid) > Date.now()) return { detail: "", called: 0 }; // en pausa: 0 peticiones
  let owner = null;
  if (ctx.state.modelFailures(mid) > 0) {
    owner = PROBE_OWNER;
    if (!ctx.state.claimProbe(mid, owner, options.probeTtlMs)) return { detail: "", called: 0 };
  }
  try {
    return await callGroup(ctx, group, options, bodyFor);
  } finally {
    if (owner) ctx.state.releaseProbe(mid, owner);
  }
}

/**
 * Una pasada por la cadena de OpenRouter: DEL PRIMERO AL ÚLTIMO, saltando los que están en pausa.
 * @returns {Promise<{result?: object, last: string, called: number}>}
 */
async function passChain(ctx, groups, options, bodyFor) {
  let last = "";
  let called = 0;
  for (const group of groups) {
    const outcome = await tryGroup(ctx, group, options, bodyFor);
    called += outcome.called;
    if (outcome.result) return { result: outcome.result, last, called };
    last = outcome.detail || last;
  }
  return { called, last };
}

/** El modelo que vence antes (y cuándo), si todos están en pausa. */
function nextPause(ctx, groups) {
  let soonest = null;
  for (const group of groups) {
    const until = ctx.state.modelUntil(modelId(group.prov, group.modelo));
    if (until <= Date.now()) continue;
    if (!soonest || until < soonest.until) soonest = { until, ms: until - Date.now(), modelo: group.modelo };
  }
  return soonest;
}

/** La hora (HH:MM) de una fecha. */
function horaDe(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** El error claro cuando todos los modelos están en pausa: dice cuándo se vuelve a intentar. */
function pauseMessage(pause) {
  if (!pause) return "ningún modelo gratis respondió: todos los modelos de OpenRouter están en pausa";
  return `todos los modelos de OpenRouter están en pausa; el próximo intento es a las ${horaDe(pause.until)} (${pause.modelo})`;
}

/**
 * La CADENA de los modelos de OpenRouter: cada uno con su estado (disponible o en pausa), su próximo
 * intento y su último acierto. Es lo que enseña el panel del 4399.
 * @param {object} [options] `{ state }` o `{ statePath }`, y `models` para otra lista.
 * @returns {{modelo: string, estado: string, hasta: number, fallos: number, ultimoAcierto: number}[]}
 */
export function modelChain(options = {}) {
  const ctx = context(options);
  const models = options.models ?? options.openrouterModels ?? options.modelosOpenRouter ?? DEFAULT_OPENROUTER_MODELS;
  return models.map((modelo) => {
    const mid = modelId("openrouter", modelo);
    const hasta = ctx.state.modelUntil(mid);
    return {
      modelo,
      estado: hasta > Date.now() ? "pausa" : "disponible",
      hasta,
      fallos: ctx.state.modelFailures(mid),
      ultimoAcierto: ctx.state.modelLastSuccess(mid),
    };
  });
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
  const callOptions = { ...options, json };
  const groups = groupRoutes(all);
  const groqGroups = groups.filter((g) => g.prov !== "openrouter");
  const openRouterGroups = groups.filter((g) => g.prov === "openrouter");
  const bodyFor = (route) => {
    const body = { model: route.modelo, messages, temperature: temperatura, max_tokens: maxTokens };
    if (json && route.prov === "groq") body.response_format = { type: "json_object" };
    if (route.prov === "groq" && /gpt-oss/.test(route.modelo)) body.reasoning_effort = "low";
    if (route.prov === "openrouter") body.reasoning = { effort: "low", exclude: true };
    return body;
  };
  let last = "";
  let attempts = 0;
  let idle = 0;
  while (attempts < limit) {
    // 1) GROQ (y los demás proveedores): como siempre, por rotación entre los que están libres.
    if (groqGroups.length) {
      const free = groqGroups.filter((g) => groupUsable(ctx, g));
      if (free.length) {
        const group = free[ctx.state.next() % free.length];
        const outcome = await tryGroup(ctx, group, callOptions, bodyFor);
        attempts += outcome.called;
        if (outcome.result) return outcome.result;
        last = outcome.detail || last;
        idle = 0;
        continue;
      }
    }
    // 2) LA CADENA DE OPENROUTER: EL ORDEN MANDA (del primero al último), saltando los que están en pausa.
    if (openRouterGroups.length) {
      const outcome = await passChain(ctx, openRouterGroups, callOptions, bodyFor);
      attempts += outcome.called;
      if (outcome.result) return outcome.result;
      last = outcome.last || last;
      if (outcome.called) {
        idle = 0;
        continue;
      }
      // Ninguna llamada: todos están en pausa (o probándose en otro proceso). No se martillea:
      // se espera solo al que vence antes y se prueba UNA vez.
      const pause = nextPause(ctx, openRouterGroups);
      const waitMs = options.maxWaitMs ?? options.esperaMaxMs ?? 60000;
      if (pause && pause.ms > 0 && pause.ms <= waitMs) {
        await ctx.wait(pause.ms);
        idle += 1;
        if (idle < 2) continue;
      }
      throw new Error(pauseMessage(pause));
    }
    // 3) Solo Groq y todo está en enfriamiento: se espera un poco y se vuelve a intentarlo.
    const min = Math.min(...all.map((p) => ctx.state.until(keyId(p))));
    await ctx.wait(Math.max(1000, Math.min(60000, min - Date.now())));
    idle += 1;
    if (idle >= 2) break;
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
