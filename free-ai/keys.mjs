// free-ai/keys.mjs — de dónde salen las llaves y qué rutas (proveedor + modelo) se pueden usar.
//
// REGLA DE ESTE REPO (es PÚBLICO): aquí no hay secretos, ni rutas del sistema, ni nombres de llaves.
// El CONSUMIDOR decide: le pasa las llaves, o le dice qué ficheros leer. El módulo solo lee lo que le dan.
//
// Contrato de entorno (nombres estándar del proveedor, no secretos):
//   GROQ_API_KEY, GROQ_API_KEY_1..N, GROQ_API_KEYS (lista separada por comas)
//   OPENROUTER_API_KEY, OPENROUTER_API_KEY_1..N, OPENROUTER_API_KEYS
//
// Ficheros (rutas que decide el consumidor, nunca fijas aquí):
//   archivos → ficheros .env (KEY=VALUE) o JSON de secretos; se detectan solos.
//   En un JSON de secretos, una propiedad cuyo CAMINO contenga «groq» aporta llaves de Groq
//   y una cuyo camino contenga «openrouter» aporta llaves de OpenRouter, PERO solo si el valor
//   parece de verdad una credencial: la hoja se llama como una llave (apiKey, key, token…) o el
//   valor tiene forma de token. Así no se cuelan la URL base, los ids de modelo ni las notas.
import { readFileSync } from "node:fs";

/** Endpoint de chat completions de Groq (OpenAI-compatible). */
export const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
/** Endpoint de chat completions de OpenRouter (OpenAI-compatible). */
export const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
/** Endpoint de transcripción de Groq (Whisper). */
export const GROQ_STT_URL = "https://api.groq.com/openai/v1/audio/transcriptions";

/** Modelos de Groq por defecto (se pueden cambiar con `GRATIS_MODELOS_GROQ`). */
export const DEFAULT_GROQ_MODELS = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"];
/**
 * Modelos de OpenRouter por defecto: SOLO los que terminan en `:free` (nunca se gasta saldo).
 *
 * LA FUENTE ÚNICA (orden del autor, 24-dic-2026): estos DIEZ modelos, EN ESTE ORDEN. Cada llamada los
 * recorre desde el primero y salta los que están en pausa; el que responde es el primero que queda.
 * Ningún consumidor vuelve a traer su propia lista: la toma de aquí.
 */
export const DEFAULT_OPENROUTER_MODELS = [
  "particle-ai/particle-1:free",
  "prime-intellect/intellect-4:free",
  "z-ai/glm-5.3:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "google/gemma-4-31b-it:free",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-26b-a4b-it:free",
  "recursive/flint-v1.1:free",
  "nvidia/nemotron-3.5-lightning:free",
];
/** Modelos de STT por defecto (Whisper de Groq). */
export const DEFAULT_STT_MODELS = ["whisper-large-v3-turbo", "whisper-large-v3"];

/** El candado: un modelo de OpenRouter solo es válido si su id termina en `:free`. */
export const isFree = (modelo) => typeof modelo === "string" && modelo.trim().endsWith(":free");

/** El entorno del proceso (Node y Deno), tolerante a que falten permisos. */
export function currentEnv() {
  try {
    if (typeof process !== "undefined" && process && process.env) return process.env;
  } catch { /* sin permiso de entorno */ }
  try {
    if (typeof Deno !== "undefined" && Deno?.env?.toObject) return Deno.env.toObject();
  } catch { /* sin permiso de entorno */ }
  return {};
}

/** Una lista de valores separada por comas (limpia, sin vacíos). */
function fromList(bruto) {
  return String(bruto ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

/** Los nombres de variable que aportan llaves de un proveedor (patrón común del proveedor). */
const RE_VAR = (prefijo) => new RegExp(`^${prefijo}_API_KEY(_\\d+)?$`);
const RE_VAR_LIST = (prefijo) => new RegExp(`^${prefijo}_API_KEYS$`);

/** Una hoja cuyo nombre habla de una credencial (apiKey, key, token, clave…). */
const RE_CREDENTIAL_NAME = /key|clave|llave|token/i;
/** Cómo empieza una llave de cada proveedor (lo público de cada API). */
const KEY_PREFIXES = { groq: /^gsk_/i, openrouter: /^sk-or-/i };

/**
 * ¿Este valor de un JSON de secretos es una llave de verdad?
 * Un JSON de secretos mezcla llaves con URLs, ids de modelo, notas y usuarios: si se cogía todo
 * lo que estaba bajo «openrouter», salían 17 «llaves» que no eran llaves (401 y cabeceras rotas).
 * Solo pasa si la hoja se llama como una credencial o si el valor tiene el prefijo del proveedor.
 * El valor tiene que ser ASCII imprimible (una llave va en una cabecera: sin espacios ni acentos).
 */
export function looksLikeCredential(sheetName, value, provider) {
  const v = String(value ?? "").trim();
  if (!v || !/^[\x21-\x7E]+$/.test(v)) return false;
  if (v.includes("://")) return false; // una URL no es una llave
  if (RE_CREDENTIAL_NAME.test(String(sheetName ?? ""))) return true;
  return KEY_PREFIXES[provider]?.test(v) ?? false;
}

/** Recorre un JSON y separa las cadenas que hay en caminos con «groq» / «openrouter». */
function collectFromJson(node, path, acc) {
  if (Array.isArray(node)) {
    for (const v of node) collectFromJson(v, path, acc);
    return;
  }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) collectFromJson(v, path ? `${path}.${k}` : k, acc);
    return;
  }
  if (typeof node !== "string" || !node.trim()) return;
  const c = path.toLowerCase();
  const provider = c.includes("groq") ? "groq" : c.includes("openrouter") ? "openrouter" : "";
  if (!provider) return;
  const sheet = path.split(".").pop() ?? "";
  if (looksLikeCredential(sheet, node, provider)) acc[provider].add(node.trim());
}

/** Parsea un fichero .env (KEY=VALUE, admite comillas y comentarios). */
export function parseEnv(text) {
  const out = {};
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length > 1) ||
      (value.startsWith("'") && value.endsWith("'") && value.length > 1)
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }
    out[m[1]] = value;
  }
  return out;
}

/** Lectura de texto best-effort (Node y Deno: ambos aceptan `node:fs`). */
function readText(path) {
  return readFileSync(path, "utf8");
}

/** Los ficheros que el consumidor pasa: se detectan solos (.env o JSON de secretos).
 * @param {string[]} [options.files] Ficheros a leer (`archivos`, alias).
 * @param {object} [options.env] Variables de entorno (`entorno`, alias).
 * @param {string[]} [options.archivos] Alias de `files` (deprecated; se retira tras la Ola 5).
 * @param {object} [options.entorno] Alias de `env` (deprecated; se retira tras la Ola 5).
 */
export function filesFrom(options = {}, env = currentEnv()) {
  // La variable nueva manda; la vieja sigue (alias de dos olas) porque los consumidores la ponen.
  const fromVariable = String(env.FREE_AI_FILES ?? env.IA_GRATIS_ARCHIVOS ?? "")
    .split(/[;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
  return [...new Set([...(options.files ?? options.archivos ?? []), ...fromVariable])];
}

/**
 * Las llaves disponibles, sin duplicados.
 * @param {object} [options]
 * @param {object} [options.env]    Variables de entorno (por defecto, las del proceso) (`entorno`, alias).
 * @param {string[]} [options.files] Ficheros a leer (.env o JSON de secretos; se detectan solos) (`archivos`, alias).
 * @param {{groq?: string[], openrouter?: string[]}} [options.keys] Llaves explícitas (tienen prioridad) (`llaves`, alias).
 * @param {string[]} [options.groqModels] Los modelos de Groq (`modelosGroq`, alias).
 * @param {string[]} [options.openrouterModels] Los modelos de OpenRouter (`modelosOpenRouter`, alias).
 * @param {string[]} [options.sttModels] Los modelos de STT (`modelosStt`, alias).
 * @param {object} [options.entorno] Alias de `env` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.archivos] Alias de `files` (deprecated; se retira tras la Ola 5).
 * @param {{groq?: string[], openrouter?: string[]}} [options.llaves] Alias de `keys` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosGroq] Alias de `groqModels` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosOpenRouter] Alias de `openrouterModels` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosStt] Alias de `sttModels` (deprecated; se retira tras la Ola 5).
 * @returns {{groq: string[], openrouter: string[]}}
 */
export function keys(options = {}) {
  const acc = { groq: new Set(), openrouter: new Set() };
  const given = options.keys ?? options.llaves;
  for (const x of given?.groq ?? []) acc.groq.add(x);
  for (const x of given?.openrouter ?? []) acc.openrouter.add(x);

  const env = { ...(options.env ?? options.entorno ?? currentEnv()) };
  for (const file of filesFrom(options, env)) {
    let text = "";
    try {
      text = readText(file);
    } catch {
      continue;
    }
    // Un JSON de secretos se reconoce por empezar por «{»: se recorre buscando groq/openrouter.
    if (text.trim().startsWith("{")) {
      try {
        collectFromJson(JSON.parse(text), "", acc);
      } catch { /* no es JSON válido */ }
      continue;
    }
    Object.assign(env, parseEnv(text));
  }
  for (const [k, v] of Object.entries(env)) {
    if (!v) continue;
    if (RE_VAR("GROQ").test(k)) acc.groq.add(String(v).trim());
    else if (RE_VAR_LIST("GROQ").test(k)) { for (const x of fromList(v)) acc.groq.add(x); }
    else if (RE_VAR("OPENROUTER").test(k)) acc.openrouter.add(String(v).trim());
    else if (RE_VAR_LIST("OPENROUTER").test(k)) { for (const x of fromList(v)) acc.openrouter.add(x); }
  }
  return { groq: [...acc.groq].filter(Boolean), openrouter: [...acc.openrouter].filter(Boolean) };
}

/**
 * Los modelos a usar, según el entorno y el candado `:free` de OpenRouter.
 * @param {object} [env] Variables de entorno.
 * @param {object} [options] `{ modelosGroq, modelosOpenRouter, modelosStt }` para fijarlos.
 * @param {object} [options.env] Variables de entorno (`entorno`, alias).
 * @param {string[]} [options.groqModels] Los modelos de Groq (`modelosGroq`, alias).
 * @param {string[]} [options.openrouterModels] Los modelos de OpenRouter (`modelosOpenRouter`, alias).
 * @param {string[]} [options.sttModels] Los modelos de STT (`modelosStt`, alias).
 * @param {object} [options.entorno] Alias de `env` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosGroq] Alias de `groqModels` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosOpenRouter] Alias de `openrouterModels` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosStt] Alias de `sttModels` (deprecated; se retira tras la Ola 5).
 */
export function modelsFor(env = currentEnv(), options = {}) {
  const list = (bruto) => String(bruto ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const groq = options.groqModels ?? options.modelosGroq ?? list(env.GRATIS_MODELOS_GROQ);
  const openrouter = options.openrouterModels ?? options.modelosOpenRouter ?? list(env.GRATIS_MODELOS_OR);
  const stt = options.sttModels ?? options.modelosStt ?? list(env.GRATIS_MODELOS_STT);
  return {
    groq: groq.length ? groq : [...DEFAULT_GROQ_MODELS],
    openrouter: (openrouter.length ? openrouter : [...DEFAULT_OPENROUTER_MODELS]).filter(isFree),
    stt: stt.length ? stt : [...DEFAULT_STT_MODELS],
  };
}

/**
 * Todas las combinaciones (llave, modelo) disponibles, intercaladas por llave para repartir la carga.
 * OpenRouter solo entra con modelos `:free` (candado, también comprobado en la llamada).
 * @param {object} [options] las mismas de `keys()`.
 * @param {object} [options.env] Variables de entorno (`entorno`, alias).
 * @param {string[]} [options.files] Ficheros de llaves (`archivos`, alias).
 * @param {{groq?: string[], openrouter?: string[]}} [options.keys] Llaves explícitas (`llaves`, alias).
 * @param {string[]} [options.groqModels] Los modelos de Groq (`modelosGroq`, alias).
 * @param {string[]} [options.openrouterModels] Los modelos de OpenRouter (`modelosOpenRouter`, alias).
 * @param {string[]} [options.sttModels] Los modelos de STT (`modelosStt`, alias).
 * @param {object} [options.entorno] Alias de `env` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.archivos] Alias de `files` (deprecated; se retira tras la Ola 5).
 * @param {{groq?: string[], openrouter?: string[]}} [options.llaves] Alias de `keys` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosGroq] Alias de `groqModels` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosOpenRouter] Alias de `openrouterModels` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosStt] Alias de `sttModels` (deprecated; se retira tras la Ola 5).
 */
export function routes(options = {}) {
  const { groq, openrouter } = keys(options);
  const m = modelsFor(options.env ?? options.entorno ?? currentEnv(), options);
  const out = [];
  const maxModels = Math.max(m.groq.length, m.openrouter.length);
  for (let i = 0; i < maxModels; i++) {
    for (const k of groq) if (m.groq[i]) out.push({ prov: "groq", url: GROQ_CHAT_URL, key: k, modelo: m.groq[i] });
    for (const k of openrouter) {
      if (m.openrouter[i]) out.push({ prov: "openrouter", url: OPENROUTER_CHAT_URL, key: k, modelo: m.openrouter[i] });
    }
  }
  return out;
}

/** Las rutas de STT (Groq Whisper): cada modelo con cada llave de Groq.
 * @param {object} [options.env] Variables de entorno (`entorno`, alias).
 * @param {string[]} [options.files] Ficheros de llaves (`archivos`, alias).
 * @param {{groq?: string[], openrouter?: string[]}} [options.keys] Llaves explícitas (`llaves`, alias).
 * @param {string[]} [options.groqModels] Los modelos de Groq (`modelosGroq`, alias).
 * @param {string[]} [options.openrouterModels] Los modelos de OpenRouter (`modelosOpenRouter`, alias).
 * @param {string[]} [options.sttModels] Los modelos de STT (`modelosStt`, alias).
 * @param {object} [options.entorno] Alias de `env` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.archivos] Alias de `files` (deprecated; se retira tras la Ola 5).
 * @param {{groq?: string[], openrouter?: string[]}} [options.llaves] Alias de `keys` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosGroq] Alias de `groqModels` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosOpenRouter] Alias de `openrouterModels` (deprecated; se retira tras la Ola 5).
 * @param {string[]} [options.modelosStt] Alias de `sttModels` (deprecated; se retira tras la Ola 5).
 */
export function sttRoutes(options = {}) {
  const { groq } = keys(options);
  const m = modelsFor(options.env ?? options.entorno ?? currentEnv(), options);
  return m.stt.flatMap((modelo) => groq.map((key) => ({ prov: "groq", key, modelo, url: GROQ_STT_URL })));
}

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `GROQ_CHAT_URL` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const URL_GROQ_CHAT = GROQ_CHAT_URL;
/** @deprecated Renombrado a `OPENROUTER_CHAT_URL` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const URL_OPENROUTER_CHAT = OPENROUTER_CHAT_URL;
/** @deprecated Renombrado a `GROQ_STT_URL` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const URL_GROQ_STT = GROQ_STT_URL;
/** @deprecated Renombrado a `DEFAULT_GROQ_MODELS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const MODELOS_GROQ_POR_DEFECTO = DEFAULT_GROQ_MODELS;
/** @deprecated Renombrado a `DEFAULT_OPENROUTER_MODELS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const MODELOS_OPENROUTER_POR_DEFECTO = DEFAULT_OPENROUTER_MODELS;
/** @deprecated Renombrado a `DEFAULT_STT_MODELS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const MODELOS_STT_POR_DEFECTO = DEFAULT_STT_MODELS;
/** @deprecated Renombrado a `isFree` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const esGratis = isFree;
/** @deprecated Renombrado a `currentEnv` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const entornoActual = currentEnv;
/** @deprecated Renombrado a `looksLikeCredential` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const pareceCredencial = looksLikeCredential;
/** @deprecated Renombrado a `parseEnv` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const parsearEnv = parseEnv;
/** @deprecated Renombrado a `filesFrom` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const archivosDe = filesFrom;
/** @deprecated Renombrado a `keys` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const llaves = keys;
/** @deprecated Renombrado a `modelsFor` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const modelosDe = modelsFor;
/** @deprecated Renombrado a `routes` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const rutas = routes;
/** @deprecated Renombrado a `sttRoutes` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const rutasStt = sttRoutes;
