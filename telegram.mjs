// telegram.mjs — la capa que habla con la Bot API de Telegram.
//
// QUÉ GARANTIZA
//   - Los mensajes largos se trocean (Telegram corta en 4096; aquí el tope es 3900 para dejar aire).
//   - Si un envío falla, se reintenta con espera creciente.
//   - El token y el chat NO se escriben en la respuesta ni en los logs: solo un identificador corto.
//   - El token y el chat los pone el consumidor (config local del nodo): este módulo no conoce ninguno.
//
// QUÉ DA (todo lo que un bot necesita de la Bot API, en un solo sitio)
//   - `sendTelegram`: un texto (troceado y con reintentos).
//   - `sendTelegramMessage`: un mensaje de cualquier tipo (texto, foto, documento, audio, voz,
//     video, animación, sticker o encuesta), con su fichero local subido en multipart.
//   - `editTelegramMessage`, `deleteTelegramMessage`, `callTelegramMethod`: el resto de la API.
//   - `splitTarget`: el destino puede traer el tema (hilo) detrás de `:`.
//
// LOS ERRORES
//   - `TelegramError` con su `code`: 5 (no hay credenciales o el canal no responde) y 6 (el
//     proveedor rechazó la petición). El consumidor lo traduce a su propio error de salida.
import { retry } from "./retry.mjs";

/** La base de la Bot API. */
export const API_BASE = "https://api.telegram.org";
/** El tope de cada trozo (Telegram corta en 4096). */
export const SPLIT_MAX = 3900;
/** El tiempo de espera de una petición (ms). */
export const TIMEOUT_MS = 30000;

/** Error del módulo de Telegram (con el código que el consumidor usa para salir). */
export class TelegramError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "TelegramError";
    this.code = code;
    /** @deprecated Renombrado a `code` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
    this.codigo = code;
  }
}

/** Trocea un texto en trozos que Telegram acepta (sin partir palabras si se puede). */
export function splitText(text, max = SPLIT_MAX) {
  const t = String(text ?? "");
  if (t.length <= max) return [t];
  const chunks = [];
  let rest = t;
  while (rest.length > max) {
    let cut = rest.lastIndexOf(" ", max);
    if (cut < max / 2) cut = max;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\s+/, "");
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** El destino de Telegram puede traer el tema (hilo) detrás de `:`. */
export function splitTarget(target, thread = null) {
  const raw = String(target ?? "");
  const parts = raw.split(":");
  const chatId = parts[0];
  const topic = thread ?? (parts.length > 1 ? parts[1] : null);
  return [chatId, topic];
}

/** El método de la Bot API para cada tipo de contenido. */
export function methodFor(type) {
  switch (type) {
    case "imagen":
      return "sendPhoto";
    case "documento":
    case "archivo":
      return "sendDocument";
    case "audio":
      return "sendAudio";
    case "voz":
      return "sendVoice";
    case "video":
      return "sendVideo";
    case "animacion":
      return "sendAnimation";
    case "sticker":
      return "sendSticker";
    case "encuesta":
      return "sendPoll";
    default:
      return "sendMessage";
  }
}

/** El campo del cuerpo donde va el fichero, según el método. */
export function fieldFor(type) {
  switch (type) {
    case "imagen":
      return "photo";
    case "documento":
    case "archivo":
      return "document";
    case "audio":
      return "audio";
    case "voz":
      return "voice";
    case "video":
      return "video";
    case "animacion":
      return "animation";
    case "sticker":
      return "sticker";
    default:
      return "document";
  }
}

/**
 * Envía un mensaje a un chat de Telegram.
 * @param {object} options
 * @param {string} options.token   El token del bot (lo pone el consumidor).
 * @param {string|number} options.chatId  El chat de destino.
 * @param {string} [options.text]   El mensaje (`texto`, alias).
 * @param {string} [options.apiBase]  La base de la API (por defecto, la de Telegram).
 * @param {number} [options.splitMax]  Tope de cada trozo (`trocearMax`, alias).
 * @param {number} [options.attempts=3]  Reintentos por trozo (`intentos`, alias).
 * @param {Function} [options.fetch]  El fetch (para las pruebas).
 * @param {string} [options.texto] Alias de `text` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.trocearMax] Alias de `splitMax` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.intentos] Alias de `attempts` (deprecated; se retira tras la Ola 5).
 * @returns {Promise<{ok: boolean, chunks: number, errors: string[], trozos: number, errores: string[]}>}
 */
export async function sendTelegram(options = {}) {
  const {
    token,
    chatId,
    apiBase = API_BASE,
    fetch: fetchFn = globalThis.fetch,
  } = options;
  const text = options.text ?? options.texto;
  const splitMax = options.splitMax ?? options.trocearMax ?? SPLIT_MAX;
  const attempts = options.attempts ?? options.intentos ?? 3;
  if (!token) throw new Error("sendTelegram: falta el token del bot");
  if (chatId === undefined || chatId === null || chatId === "") throw new Error("sendTelegram: falta el chat de destino");
  const chunks = splitText(text, splitMax);
  const errors = [];
  for (const chunk of chunks) {
    try {
      await retry(async () => {
        const r = await fetchFn(`${apiBase}/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, text: chunk }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j?.ok === false) {
          const e = new Error(j?.description ?? `Telegram respondió ${r.status}`);
          e.respuesta = r;
          throw e;
        }
        return j;
      }, {
        attempts,
        wait: async (ms) => {
          await new Promise((ok) => setTimeout(ok, ms));
        },
      });
    } catch (e) {
      errors.push(e.message);
    }
  }
  // `trozos` y `errores` son las claves viejas: siguen dos olas (el plan de idioma del 11-dic-2026).
  return { ok: errors.length === 0, chunks: chunks.length, errors, trozos: chunks.length, errores: errors };
}

/**
 * Envía un mensaje de CUALQUIER tipo (el transporte completo) y devuelve lo que dice el proveedor.
 *
 * Un texto largo sale troceado (con reintentos). Los demás tipos salen en una sola llamada (con el
 * fichero local subido en multipart). El `extra` son campos sueltos del método de Telegram
 * (`reply_markup`, `reply_to_message_id`, `parse_mode`, las opciones de una encuesta…): se aplican
 * DESPUÉS de los campos estándar, pero NUNCA pueden cambiar el destino (`chat_id`).
 *
 * @param {object} options
 * @param {string} options.token   El token del bot (lo pone el consumidor).
 * @param {string|number} options.chatId  El chat de destino.
 * @param {string} [options.text]  El texto (o el pie de foto del fichero) (`texto`, alias).
 * @param {string} [options.type='texto']  El tipo de contenido (`tipo`, alias).
 * @param {string} [options.file]  La ruta del fichero local (o un `file_id`/URL de Telegram) (`archivo`, alias).
 * @param {string|number} [options.thread]  El tema del chat (`message_thread_id`) (`hilo`, alias).
 * @param {object} [options.extra]  Campos sueltos del método de Telegram.
 * @param {string} [options.apiBase]  La base de la API.
 * @param {number} [options.attempts=3]  Reintentos por envío (`intentos`, alias).
 * @param {Function} [options.fetch]  El fetch (para las pruebas).
 * @param {Function} [options.wait]  La espera entre reintentos (para las pruebas) (`espera`, alias).
 * @param {string} [options.texto] Alias de `text` (deprecated; se retira tras la Ola 5).
 * @param {string} [options.tipo] Alias de `type` (deprecated; se retira tras la Ola 5).
 * @param {string} [options.archivo] Alias de `file` (deprecated; se retira tras la Ola 5).
 * @param {string|number} [options.hilo] Alias de `thread` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.intentos] Alias de `attempts` (deprecated; se retira tras la Ola 5).
 * @param {Function} [options.espera] Alias de `wait` (deprecated; se retira tras la Ola 5).
 * @returns {Promise<{external_id: string|null, result: object|null, id_externo: string|null, resultado: object|null}>}
 */
export async function sendTelegramMessage(options = {}) {
  const {
    token,
    chatId,
    extra = null,
    apiBase = API_BASE,
    fetch: fetchFn = globalThis.fetch,
  } = options;
  const text = options.text ?? options.texto ?? "";
  const type = options.type ?? options.tipo ?? "texto";
  const file = options.file ?? options.archivo ?? null;
  const thread = options.thread ?? options.hilo ?? null;
  const attempts = options.attempts ?? options.intentos ?? 3;
  const wait = options.wait ?? options.espera ?? realWait;
  if (!token) throw new TelegramError(5, "falta el token del bot de Telegram");
  if (chatId === undefined || chatId === null || chatId === "") throw new TelegramError(5, "falta el chat de destino");
  const method = methodFor(type);
  const body = bodyFrom({ chatId, text, type, file, thread, extra, method });

  // El texto largo sale troceado (y con reintentos): Telegram corta en 4096.
  if (method === "sendMessage") {
    const chunks = splitText(text);
    const ids = [];
    let first = null;
    for (const chunk of chunks) {
      const r = await call({
        token,
        method,
        body: { ...body, text: chunk },
        apiBase,
        fetchFn,
        attempts,
        wait,
      });
      if (first === null) first = r.result;
      if (r.id !== null) ids.push(String(r.id));
    }
    return {
      external_id: ids.length ? ids[0] : null,
      result: first ?? null,
      id_externo: ids.length ? ids[0] : null,
      resultado: first ?? null,
    };
  }

  const local = file ? await isLocalFile(file) : false;
  const r = await call({
    token,
    method,
    body,
    apiBase,
    fetchFn,
    attempts,
    wait,
    campoArchivo: local ? fieldFor(type) : null,
    archivo: file,
  });
  return {
    external_id: r.id === null ? null : String(r.id),
    result: r.result ?? null,
    id_externo: r.id === null ? null : String(r.id),
    resultado: r.result ?? null,
  };
}

/**
 * EDITA un mensaje ya enviado (el botón que cambia, el mensaje de error que se corrige…).
 * `extra.metodo` decide el método (`editMessageText` por defecto; `editMessageReplyMarkup`…).
 * @param {string} [options.texto] Alias de `text` (deprecated; se retira tras la Ola 5).
 * @param {string|number} [options.mensaje_id] Alias de `messageId` (deprecated; se retira tras la Ola 5).
 * @param {string} [options.metodo] Alias de `method` (deprecated; se retira tras la Ola 5).
 * @param {object} [options.cuerpo] Alias de `body` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.intentos] Alias de `attempts` (deprecated; se retira tras la Ola 5).
 * @param {Function} [options.espera] Alias de `wait` (deprecated; se retira tras la Ola 5).
 */
export async function editTelegramMessage(options = {}) {
  const {
    token,
    chatId,
    extra = null,
    apiBase = API_BASE,
    fetch: fetchFn = globalThis.fetch,
  } = options;
  const messageId = options.messageId ?? options.mensaje_id;
  const text = options.text ?? options.texto ?? "";
  const attempts = options.attempts ?? options.intentos ?? 3;
  const wait = options.wait ?? options.espera ?? realWait;
  if (!token) throw new TelegramError(5, "falta el token del bot de Telegram");
  if (!messageId) throw new TelegramError(2, "falta el id del mensaje a editar");
  const body = { chat_id: chatId, message_id: Number(messageId) };
  if (text) body.text = text;
  applyExtra(body, extra);
  const method = String(extra?.metodo ?? "editMessageText");
  const r = await call({ token, method, body, apiBase, fetchFn, attempts, wait });
  return {
    external_id: r.id === null ? null : String(r.id),
    result: r.result ?? null,
    id_externo: r.id === null ? null : String(r.id),
    resultado: r.result ?? null,
  };
}

/** BORRA un mensaje (la retención de 8 h, un mensaje que ya no vale).
 * @param {string|number} [options.mensaje_id] Alias de `messageId` (deprecated; se retira tras la Ola 5).
 * @param {string} [options.metodo] Alias de `method` (deprecated; se retira tras la Ola 5).
 * @param {object} [options.cuerpo] Alias de `body` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.intentos] Alias de `attempts` (deprecated; se retira tras la Ola 5).
 * @param {Function} [options.espera] Alias de `wait` (deprecated; se retira tras la Ola 5).
 */
export async function deleteTelegramMessage(options = {}) {
  const {
    token,
    chatId,
    apiBase = API_BASE,
    fetch: fetchFn = globalThis.fetch,
  } = options;
  const messageId = options.messageId ?? options.mensaje_id;
  const attempts = options.attempts ?? options.intentos ?? 3;
  const wait = options.wait ?? options.espera ?? realWait;
  if (!token) throw new TelegramError(5, "falta el token del bot de Telegram");
  if (!messageId) throw new TelegramError(2, "falta el id del mensaje a borrar");
  const body = { chat_id: chatId, message_id: Number(messageId) };
  const r = await call({ token, method: "deleteMessage", body, apiBase, fetchFn, attempts, wait });
  return {
    external_id: r.id === null ? null : String(r.id),
    result: r.result ?? null,
    id_externo: r.id === null ? null : String(r.id),
    resultado: r.result ?? null,
  };
}

/**
 * Llama a un método de la Bot API que NO es un envío (`getMe`, `getChat`, `answerCallbackQuery`…).
 * Devuelve lo que dice el proveedor (`result`).
 * @param {string} [options.metodo] Alias de `method` (deprecated; se retira tras la Ola 5).
 * @param {object} [options.cuerpo] Alias de `body` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.intentos] Alias de `attempts` (deprecated; se retira tras la Ola 5).
 * @param {Function} [options.espera] Alias de `wait` (deprecated; se retira tras la Ola 5).
 */
export async function callTelegramMethod(options = {}) {
  const {
    token,
    apiBase = API_BASE,
    fetch: fetchFn = globalThis.fetch,
  } = options;
  const method = options.method ?? options.metodo;
  const body = options.body ?? options.cuerpo ?? {};
  const attempts = options.attempts ?? options.intentos ?? 3;
  const wait = options.wait ?? options.espera ?? realWait;
  if (!token) throw new TelegramError(5, "falta el token del bot de Telegram");
  if (!method) throw new TelegramError(2, "falta el método de Telegram");
  const r = await call({ token, method, body: body ?? {}, apiBase, fetchFn, attempts, wait, label: method });
  return { result: r.result ?? null, resultado: r.result ?? null };
}

/** El cuerpo de la petición (los campos estándar del tipo de contenido). */
function bodyFrom({ chatId, text, type, file, thread, extra, method }) {
  const body = { chat_id: chatId };
  if (method === "sendMessage") body.text = text ?? "";
  if (method === "sendPoll") body.question = text ?? "";
  const field = method === "sendMessage" ? null : fieldFor(type);
  if (field) {
    if (file) body[field] = file;
    if (text && method !== "sendPoll") body.caption = text;
  }
  if (thread) body.message_thread_id = Number(thread);
  applyExtra(body, extra);
  return body;
}

/** Los campos sueltos (`extra`), SIN dejar que cambien el destino. */
function applyExtra(body, extra) {
  if (!extra || typeof extra !== "object") return;
  for (const [k, v] of Object.entries(extra)) {
    if (k === "chat_id") continue; // el destino lo decide quien llama, no el emisor
    body[k] = v;
  }
}

/**
 * Llama a un método de la Bot API (con reintentos) y devuelve el `message_id` (o `null`).
 * Con `campoArchivo`, sube el fichero local (multipart): Telegram no acepta una ruta local.
 */
async function call({
  token,
  method,
  body,
  apiBase,
  fetchFn,
  intentos,
  espera,
  campoArchivo = null,
  archivo = null,
  label = null,
}) {
  try {
    const data = await retry(async () => {
      let response;
      try {
        if (campoArchivo && archivo) {
          const fd = new FormData();
          for (const [k, v] of Object.entries(body)) {
            if (k === campoArchivo) continue;
            fd.set(k, typeof v === "object" && v !== null ? JSON.stringify(v) : String(v));
          }
          // El fichero va CON SU NOMBRE: Telegram muestra el nombre que viene en la parte del multipart.
          // Sin el (un Blob suelto), el cliente ve "blob" en vez de "factura.pdf".
          const blob = await blobFrom(archivo);
          const name = nameFrom(archivo);
          fd.set(campoArchivo, new File([blob], name, { type: blob.type || mimeFor(archivo) }), name);
          fd.set("filename", name);
          response = await fetchFn(`${apiBase}/bot${token}/${method}`, {
            method: "POST",
            body: fd,
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
        } else {
          response = await fetchFn(`${apiBase}/bot${token}/${method}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body ?? {}),
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
        }
      } catch (e) {
        const failure = new TelegramError(5, `el canal tg no respondió: ${e?.message ?? e}`);
        throw failure;
      }
      const text = await response.text();
      let data = {};
      try {
        data = JSON.parse(text || "{}");
      } catch {
        data = {};
      }
      if (!response.ok || data.ok === false) {
        const desc = data.description ?? text.slice(0, 200) ?? `HTTP ${response.status}`;
        const failure = new TelegramError(6, `Telegram rechazó ${label ?? "el envío"}: ${desc}`);
        failure.respuesta = response;
        throw failure;
      }
      return data;
    }, { intentos, espera });
    const id = data?.result?.message_id ?? null;
    return { id, result: data?.result ?? null };
  } catch (e) {
    throw cleanToken(e, token);
  }
}

/** La espera real entre reintentos (los tests pasan la suya). */
function realWait(ms) {
  return new Promise((ok) => setTimeout(ok, ms));
}

/** El error que sale nunca lleva el token dentro (ni en el mensaje ni en la URL). */
function cleanToken(error, token) {
  if (!error) return new TelegramError(6, "Telegram rechazó el envío");
  if (!token) return error;
  const message = String(error.message ?? error).split(token).join("***");
  if (message === String(error.message ?? error)) return error;
  const clean = new TelegramError(error.code ?? 6, message);
  clean.respuesta = error.respuesta ?? null;
  return clean;
}

/** ¿Es una ruta a un fichero local? (si no, es una URL o un `file_id`). */
async function isLocalFile(file) {
  try {
    const { existsSync, statSync } = await import("node:fs");
    return typeof file === "string" && file.length > 0 && existsSync(file) && statSync(file).isFile();
  } catch {
    return false;
  }
}

/** El fichero local como `Blob` (con su tipo MIME deducido del nombre). */
async function blobFrom(file) {
  const type = mimeFor(file);
  const fs = await import("node:fs");
  try {
    return await fs.openAsBlob(file, { type });
  } catch {
    return new Blob([fs.readFileSync(file)], { type });
  }
}

/** El nombre del fichero (el que ve Telegram). */
function nameFrom(file) {
  const parts = String(file).split(/[\\/]/);
  return parts[parts.length - 1] || "archivo";
}

/** El tipo MIME de un fichero por su extensión (los de Telegram). */
export function mimeFor(file) {
  const name = String(file);
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  const types = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    mp4: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
    mp3: "audio/mpeg",
    ogg: "audio/ogg",
    oga: "audio/ogg",
    opus: "audio/opus",
    m4a: "audio/mp4",
    wav: "audio/wav",
    pdf: "application/pdf",
    txt: "text/plain",
    md: "text/markdown",
    json: "application/json",
    zip: "application/zip",
  };
  return types[ext] ?? "application/octet-stream";
}

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `SPLIT_MAX` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TROCEAR_MAX = SPLIT_MAX;
/** @deprecated Renombrado a `TelegramError` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ErrorTelegram = TelegramError;
/** @deprecated Renombrado a `splitText` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const trocear = splitText;
/** @deprecated Renombrado a `splitTarget` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const splitDestino = splitTarget;
/** @deprecated Renombrado a `methodFor` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const metodoDe = methodFor;
/** @deprecated Renombrado a `fieldFor` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const campoDe = fieldFor;
/** @deprecated Renombrado a `sendTelegram` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const enviarTelegram = sendTelegram;
/** @deprecated Renombrado a `sendTelegramMessage` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const enviarMensajeTelegram = sendTelegramMessage;
/** @deprecated Renombrado a `editTelegramMessage` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const editarMensajeTelegram = editTelegramMessage;
/** @deprecated Renombrado a `deleteTelegramMessage` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const borrarMensajeTelegram = deleteTelegramMessage;
/** @deprecated Renombrado a `callTelegramMethod` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const llamarMetodoTelegram = callTelegramMethod;
/** @deprecated Renombrado a `mimeFor` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const mimeDe = mimeFor;
