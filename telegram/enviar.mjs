// telegram/enviar.mjs — la capa que habla con la Bot API de Telegram.
//
// QUÉ GARANTIZA
//   - Los mensajes largos se trocean (Telegram corta en 4096; aquí el tope es 3900 para dejar aire).
//   - Si un envío falla, se reintenta con espera creciente.
//   - El token y el chat NO se escriben en la respuesta ni en los logs: solo un identificador corto.
//   - El token y el chat los pone el consumidor (config local del nodo): este módulo no conoce ninguno.
//
// QUÉ DA (todo lo que un bot necesita de la Bot API, en un solo sitio)
//   - `enviarTelegram`: un texto (troceado y con reintentos).
//   - `enviarMensajeTelegram`: un mensaje de cualquier tipo (texto, foto, documento, audio, voz,
//     video, animación, sticker o encuesta), con su fichero local subido en multipart.
//   - `editarMensajeTelegram`, `borrarMensajeTelegram`, `llamarMetodoTelegram`: el resto de la API.
//   - `splitDestino`: el destino puede traer el tema (hilo) detrás de `:`.
//
// LOS ERRORES
//   - `ErrorTelegram` con su `codigo`: 5 (no hay credenciales o el canal no responde) y 6 (el
//     proveedor rechazó la petición). El consumidor lo traduce a su propio error de salida.
import { reintentar } from '../reintentos/reintentar.mjs';

/** La base de la Bot API. */
export const API_BASE = 'https://api.telegram.org';
/** El tope de cada trozo (Telegram corta en 4096). */
export const TROCEAR_MAX = 3900;
/** El tiempo de espera de una petición (ms). */
export const TIMEOUT_MS = 30000;

/** Error del módulo de Telegram (con el código que el consumidor usa para salir). */
export class ErrorTelegram extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.name = 'ErrorTelegram';
    this.codigo = codigo;
  }
}

/** Trocea un texto en trozos que Telegram acepta (sin partir palabras si se puede). */
export function trocear(texto, max = TROCEAR_MAX) {
  const t = String(texto ?? '');
  if (t.length <= max) return [t];
  const trozos = [];
  let resto = t;
  while (resto.length > max) {
    let corte = resto.lastIndexOf(' ', max);
    if (corte < max / 2) corte = max;
    trozos.push(resto.slice(0, corte));
    resto = resto.slice(corte).replace(/^\s+/, '');
  }
  if (resto) trozos.push(resto);
  return trozos;
}

/** El destino de Telegram puede traer el tema (hilo) detrás de `:`. */
export function splitDestino(destino, hilo = null) {
  const bruto = String(destino ?? '');
  const partes = bruto.split(':');
  const chatId = partes[0];
  const tema = hilo ?? (partes.length > 1 ? partes[1] : null);
  return [chatId, tema];
}

/** El método de la Bot API para cada tipo de contenido. */
export function metodoDe(tipo) {
  switch (tipo) {
    case 'imagen':
      return 'sendPhoto';
    case 'documento':
    case 'archivo':
      return 'sendDocument';
    case 'audio':
      return 'sendAudio';
    case 'voz':
      return 'sendVoice';
    case 'video':
      return 'sendVideo';
    case 'animacion':
      return 'sendAnimation';
    case 'sticker':
      return 'sendSticker';
    case 'encuesta':
      return 'sendPoll';
    default:
      return 'sendMessage';
  }
}

/** El campo del cuerpo donde va el fichero, según el método. */
export function campoDe(tipo) {
  switch (tipo) {
    case 'imagen':
      return 'photo';
    case 'documento':
    case 'archivo':
      return 'document';
    case 'audio':
      return 'audio';
    case 'voz':
      return 'voice';
    case 'video':
      return 'video';
    case 'animacion':
      return 'animation';
    case 'sticker':
      return 'sticker';
    default:
      return 'document';
  }
}

/**
 * Envía un mensaje a un chat de Telegram.
 * @param {object} opciones
 * @param {string} opciones.token   El token del bot (lo pone el consumidor).
 * @param {string|number} opciones.chatId  El chat de destino.
 * @param {string} opciones.texto   El mensaje.
 * @param {string} [opciones.apiBase]  La base de la API (por defecto, la de Telegram).
 * @param {number} [opciones.trocearMax]  Tope de cada trozo.
 * @param {number} [opciones.intentos=3]  Reintentos por trozo.
 * @param {Function} [opciones.fetch]  El fetch (para las pruebas).
 * @returns {Promise<{ok: boolean, trozos: number, errores: string[]}>}
 */
export async function enviarTelegram(opciones = {}) {
  const {
    token, chatId, texto, apiBase = API_BASE, trocearMax = TROCEAR_MAX,
    intentos = 3, fetch: fetchFn = globalThis.fetch,
  } = opciones;
  if (!token) throw new Error('enviarTelegram: falta el token del bot');
  if (chatId === undefined || chatId === null || chatId === '') throw new Error('enviarTelegram: falta el chat de destino');
  const trozos = trocear(texto, trocearMax);
  const errores = [];
  for (const trozo of trozos) {
    try {
      await reintentar(async () => {
        const r = await fetchFn(`${apiBase}/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text: trozo }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j?.ok === false) {
          const e = new Error(j?.description ?? `Telegram respondió ${r.status}`);
          e.respuesta = r;
          throw e;
        }
        return j;
      }, { intentos, espera: async (ms) => { await new Promise((ok) => setTimeout(ok, ms)); } });
    } catch (e) {
      errores.push(e.message);
    }
  }
  return { ok: errores.length === 0, trozos: trozos.length, errores };
}

/**
 * Envía un mensaje de CUALQUIER tipo (el transporte completo) y devuelve lo que dice el proveedor.
 *
 * Un texto largo sale troceado (con reintentos). Los demás tipos salen en una sola llamada (con el
 * fichero local subido en multipart). El `extra` son campos sueltos del método de Telegram
 * (`reply_markup`, `reply_to_message_id`, `parse_mode`, las opciones de una encuesta…): se aplican
 * DESPUÉS de los campos estándar, pero NUNCA pueden cambiar el destino (`chat_id`).
 *
 * @param {object} opciones
 * @param {string} opciones.token   El token del bot (lo pone el consumidor).
 * @param {string|number} opciones.chatId  El chat de destino.
 * @param {string} [opciones.texto]  El texto (o el pie de foto del fichero).
 * @param {string} [opciones.tipo='texto']  El tipo de contenido.
 * @param {string} [opciones.archivo]  La ruta del fichero local (o un `file_id`/URL de Telegram).
 * @param {string|number} [opciones.hilo]  El tema del chat (`message_thread_id`).
 * @param {object} [opciones.extra]  Campos sueltos del método de Telegram.
 * @param {string} [opciones.apiBase]  La base de la API.
 * @param {number} [opciones.intentos=3]  Reintentos por envío.
 * @param {Function} [opciones.fetch]  El fetch (para las pruebas).
 * @param {Function} [opciones.espera]  La espera entre reintentos (para las pruebas).
 * @returns {Promise<{id_externo: string|null, resultado: object|null}>}
 */
export async function enviarMensajeTelegram(opciones = {}) {
  const {
    token, chatId, texto = '', tipo = 'texto', archivo = null, hilo = null, extra = null,
    apiBase = API_BASE, intentos = 3, fetch: fetchFn = globalThis.fetch, espera = esperaReal,
  } = opciones;
  if (!token) throw new ErrorTelegram(5, 'falta el token del bot de Telegram');
  if (chatId === undefined || chatId === null || chatId === '') throw new ErrorTelegram(5, 'falta el chat de destino');
  const metodo = metodoDe(tipo);
  const cuerpo = cuerpoDe({ chatId, texto, tipo, archivo, hilo, extra, metodo });

  // El texto largo sale troceado (y con reintentos): Telegram corta en 4096.
  if (metodo === 'sendMessage') {
    const trozos = trocear(texto);
    const ids = [];
    let primero = null;
    for (const trozo of trozos) {
      const r = await llama({
        token, metodo, cuerpo: { ...cuerpo, text: trozo }, apiBase, fetchFn, intentos, espera,
      });
      if (primero === null) primero = r.resultado;
      if (r.id !== null) ids.push(String(r.id));
    }
    return { id_externo: ids.length ? ids[0] : null, resultado: primero ?? null };
  }

  const local = archivo ? await esFicheroLocal(archivo) : false;
  const r = await llama({
    token, metodo, cuerpo, apiBase, fetchFn, intentos, espera,
    campoArchivo: local ? campoDe(tipo) : null, archivo,
  });
  return { id_externo: r.id === null ? null : String(r.id), resultado: r.resultado ?? null };
}

/**
 * EDITA un mensaje ya enviado (el botón que cambia, el mensaje de error que se corrige…).
 * `extra.metodo` decide el método (`editMessageText` por defecto; `editMessageReplyMarkup`…).
 */
export async function editarMensajeTelegram(opciones = {}) {
  const {
    token, chatId, mensaje_id, texto = '', extra = null, apiBase = API_BASE, intentos = 3,
    fetch: fetchFn = globalThis.fetch, espera = esperaReal,
  } = opciones;
  if (!token) throw new ErrorTelegram(5, 'falta el token del bot de Telegram');
  if (!mensaje_id) throw new ErrorTelegram(2, 'falta el id del mensaje a editar');
  const cuerpo = { chat_id: chatId, message_id: Number(mensaje_id) };
  if (texto) cuerpo.text = texto;
  aplicaExtra(cuerpo, extra);
  const metodo = String(extra?.metodo ?? 'editMessageText');
  const r = await llama({ token, metodo, cuerpo, apiBase, fetchFn, intentos, espera });
  return { id_externo: r.id === null ? null : String(r.id), resultado: r.resultado ?? null };
}

/** BORRA un mensaje (la retención de 8 h, un mensaje que ya no vale). */
export async function borrarMensajeTelegram(opciones = {}) {
  const {
    token, chatId, mensaje_id, apiBase = API_BASE, intentos = 3, fetch: fetchFn = globalThis.fetch,
    espera = esperaReal,
  } = opciones;
  if (!token) throw new ErrorTelegram(5, 'falta el token del bot de Telegram');
  if (!mensaje_id) throw new ErrorTelegram(2, 'falta el id del mensaje a borrar');
  const cuerpo = { chat_id: chatId, message_id: Number(mensaje_id) };
  const r = await llama({ token, metodo: 'deleteMessage', cuerpo, apiBase, fetchFn, intentos, espera });
  return { id_externo: r.id === null ? null : String(r.id), resultado: r.resultado ?? null };
}

/**
 * Llama a un método de la Bot API que NO es un envío (`getMe`, `getChat`, `answerCallbackQuery`…).
 * Devuelve lo que dice el proveedor (`resultado`).
 */
export async function llamarMetodoTelegram(opciones = {}) {
  const {
    token, metodo, cuerpo = {}, apiBase = API_BASE, intentos = 3, fetch: fetchFn = globalThis.fetch,
    espera = esperaReal,
  } = opciones;
  if (!token) throw new ErrorTelegram(5, 'falta el token del bot de Telegram');
  if (!metodo) throw new ErrorTelegram(2, 'falta el método de Telegram');
  const r = await llama({ token, metodo, cuerpo: cuerpo ?? {}, apiBase, fetchFn, intentos, espera, etiqueta: metodo });
  return { resultado: r.resultado ?? null };
}

/** El cuerpo de la petición (los campos estándar del tipo de contenido). */
function cuerpoDe({ chatId, texto, tipo, archivo, hilo, extra, metodo }) {
  const cuerpo = { chat_id: chatId };
  if (metodo === 'sendMessage') cuerpo.text = texto ?? '';
  if (metodo === 'sendPoll') cuerpo.question = texto ?? '';
  const campo = metodo === 'sendMessage' ? null : campoDe(tipo);
  if (campo) {
    if (archivo) cuerpo[campo] = archivo;
    if (texto && metodo !== 'sendPoll') cuerpo.caption = texto;
  }
  if (hilo) cuerpo.message_thread_id = Number(hilo);
  aplicaExtra(cuerpo, extra);
  return cuerpo;
}

/** Los campos sueltos (`extra`), SIN dejar que cambien el destino. */
function aplicaExtra(cuerpo, extra) {
  if (!extra || typeof extra !== 'object') return;
  for (const [k, v] of Object.entries(extra)) {
    if (k === 'chat_id') continue; // el destino lo decide quien llama, no el emisor
    cuerpo[k] = v;
  }
}

/**
 * Llama a un método de la Bot API (con reintentos) y devuelve el `message_id` (o `null`).
 * Con `campoArchivo`, sube el fichero local (multipart): Telegram no acepta una ruta local.
 */
async function llama({
  token, metodo, cuerpo, apiBase, fetchFn, intentos, espera,
  campoArchivo = null, archivo = null, etiqueta = null,
}) {
  try {
    const datos = await reintentar(async () => {
      let respuesta;
      try {
        if (campoArchivo && archivo) {
          const fd = new FormData();
          for (const [k, v] of Object.entries(cuerpo)) {
            if (k === campoArchivo) continue;
            fd.set(k, typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v));
          }
          // El fichero va CON SU NOMBRE: Telegram muestra el nombre que viene en la parte del multipart.
          // Sin el (un Blob suelto), el cliente ve "blob" en vez de "factura.pdf".
          const blob = await blobDe(archivo);
          const nombre = nombreDe(archivo);
          fd.set(campoArchivo, new File([blob], nombre, { type: blob.type || mimeDe(archivo) }), nombre);
          fd.set('filename', nombre);
          respuesta = await fetchFn(`${apiBase}/bot${token}/${metodo}`, {
            method: 'POST', body: fd, signal: AbortSignal.timeout(TIMEOUT_MS),
          });
        } else {
          respuesta = await fetchFn(`${apiBase}/bot${token}/${metodo}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(cuerpo ?? {}),
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
        }
      } catch (e) {
        const fallo = new ErrorTelegram(5, `el canal tg no respondió: ${e?.message ?? e}`);
        throw fallo;
      }
      const texto = await respuesta.text();
      let datos = {};
      try {
        datos = JSON.parse(texto || '{}');
      } catch {
        datos = {};
      }
      if (!respuesta.ok || datos.ok === false) {
        const desc = datos.description ?? texto.slice(0, 200) ?? `HTTP ${respuesta.status}`;
        const fallo = new ErrorTelegram(6, `Telegram rechazó ${etiqueta ?? 'el envío'}: ${desc}`);
        fallo.respuesta = respuesta;
        throw fallo;
      }
      return datos;
    }, { intentos, espera });
    const id = datos?.result?.message_id ?? null;
    return { id, resultado: datos?.result ?? null };
  } catch (e) {
    throw limpiaToken(e, token);
  }
}

/** La espera real entre reintentos (los tests pasan la suya). */
function esperaReal(ms) {
  return new Promise((ok) => setTimeout(ok, ms));
}

/** El error que sale nunca lleva el token dentro (ni en el mensaje ni en la URL). */
function limpiaToken(error, token) {
  if (!error) return new ErrorTelegram(6, 'Telegram rechazó el envío');
  if (!token) return error;
  const mensaje = String(error.message ?? error).split(token).join('***');
  if (mensaje === String(error.message ?? error)) return error;
  const limpio = new ErrorTelegram(error.codigo ?? 6, mensaje);
  limpio.respuesta = error.respuesta ?? null;
  return limpio;
}

/** ¿Es una ruta a un fichero local? (si no, es una URL o un `file_id`). */
async function esFicheroLocal(archivo) {
  try {
    const { existsSync, statSync } = await import('node:fs');
    return typeof archivo === 'string' && archivo.length > 0 && existsSync(archivo) && statSync(archivo).isFile();
  } catch {
    return false;
  }
}

/** El fichero local como `Blob` (con su tipo MIME deducido del nombre). */
async function blobDe(archivo) {
  const tipo = mimeDe(archivo);
  const fs = await import('node:fs');
  try {
    return await fs.openAsBlob(archivo, { type: tipo });
  } catch {
    return new Blob([fs.readFileSync(archivo)], { type: tipo });
  }
}

/** El nombre del fichero (el que ve Telegram). */
function nombreDe(archivo) {
  const partes = String(archivo).split(/[\\/]/);
  return partes[partes.length - 1] || 'archivo';
}

/** El tipo MIME de un fichero por su extensión (los de Telegram). */
export function mimeDe(archivo) {
  const nombre = String(archivo);
  const punto = nombre.lastIndexOf('.');
  const ext = punto > 0 ? nombre.slice(punto + 1).toLowerCase() : '';
  const tipos = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/opus',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    pdf: 'application/pdf',
    txt: 'text/plain',
    md: 'text/markdown',
    json: 'application/json',
    zip: 'application/zip',
  };
  return tipos[ext] ?? 'application/octet-stream';
}
