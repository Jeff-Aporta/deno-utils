// telegram/enviar.mjs — enviar mensajes a un chat de Telegram (Bot API).
//
// QUÉ GARANTIZA
//   - Los mensajes largos se trocean (Telegram corta en 4096; aquí el tope es 3900 para dejar aire).
//   - Si un envío falla, se reintenta con espera creciente.
//   - El token y el chat NO se escriben en la respuesta ni en los logs: solo un identificador corto.
//
// El token y el chat los pone el consumidor (config local del nodo): este módulo no conoce ninguno.
import { reintentar } from '../reintentos/reintentar.mjs';

/** La base de la Bot API. */
export const API_BASE = 'https://api.telegram.org';
/** El tope de cada trozo (Telegram corta en 4096). */
export const TROCEAR_MAX = 3900;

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
          signal: AbortSignal.timeout(30000),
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
