// retry.mjs — reintentar una operación que puede fallar y volver a funcionar.
//
// QUÉ GARANTIZA
//   - Espera creciente entre intentos (con un poco de azar para que varios clientes no
//     machaquen el mismo servicio a la vez).
//   - Si la respuesta trae `Retry-After`, ese tiempo es el que manda.
//   - El último error se propaga: si todos los intentos fallan, se lanza el último.
//
// QUÉ NO HACE
//   - No decide QUÉ se reintenta (eso es regla de cada producto) ni guarda estado entre llamadas.

/** La espera por defecto. */
const defaultWait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** El `Retry-After` de una respuesta (segundos o fecha HTTP), en milisegundos. */
export function retryAfterMs(response) {
  const raw = response?.headers?.get?.("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(raw);
  if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  return null;
}

/**
 * Ejecuta `action` hasta que funcione o se acaben los intentos.
 * @param {Function} action  Qué hacer en cada intento (puede ser async).
 * @param {object} [options]
 * @param {number} [options.attempts=3] Cuántos intentos en total (`intentos`, alias).
 * @param {number} [options.initialWait=500] Espera antes del segundo intento (ms) (`esperaInicial`, alias).
 * @param {number} [options.factor=2] Cuánto crece la espera cada vez.
 * @param {number} [options.maxWait=30000] Tope de la espera (ms) (`esperaMaxima`, alias).
 * @param {number} [options.jitter=0.2] Fracción de la espera que se aleja al azar (0 = sin azar) (`azar`, alias).
 * @param {boolean} [options.respectRetryAfter=true] Si la respuesta trae Retry-After, ese manda (`respetarRetryAfter`, alias).
 * @param {Function} [options.wait] La espera (para las pruebas) (`espera`, alias).
 * @param {Function} [options.onError] Aviso por intento fallido (intento, error).
 * @param {number} [options.intentos] Alias de `attempts` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.esperaInicial] Alias de `initialWait` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.esperaMaxima] Alias de `maxWait` (deprecated; se retira tras la Ola 5).
 * @param {number} [options.azar] Alias de `jitter` (deprecated; se retira tras la Ola 5).
 * @param {boolean} [options.respetarRetryAfter] Alias de `respectRetryAfter` (deprecated; se retira tras la Ola 5).
 * @param {Function} [options.espera] Alias de `wait` (deprecated; se retira tras la Ola 5).
 * @returns {Promise<*>} Lo que devuelva `action`.
 */
export async function retry(action, options = {}) {
  const {
    attempts = options.intentos ?? 3,
    initialWait = options.esperaInicial ?? 500,
    factor = 2,
    maxWait = options.esperaMaxima ?? 30000,
    jitter = options.azar ?? 0.2,
    respectRetryAfter = options.respetarRetryAfter ?? true,
    wait = options.espera ?? defaultWait,
    onError = null,
  } = options;
  let lastError = null;
  for (let i = 0; i < Math.max(1, attempts); i++) {
    try {
      return await action(i);
    } catch (e) {
      lastError = e;
      if (onError) {
        try {
          onError(i, e);
        } catch { /* el aviso no rompe el reintento */ }
      }
      if (i >= Math.max(1, attempts) - 1) break;
      let ms = Math.min(maxWait, initialWait * factor ** i);
      if (jitter > 0) ms = Math.round(ms * (1 + (Math.random() * 2 - 1) * jitter));
      if (respectRetryAfter) {
        const ra = retryAfterMs(e?.respuesta ?? e?.response ?? null);
        if (ra !== null) ms = Math.min(maxWait, ra);
      }
      await wait(Math.max(0, ms));
    }
  }
  throw lastError;
}

/**
 * Espera a que `condition()` sea cierta (la condición puede ser async). Espera corta entre rondas.
 * @param {Function} condition  Qué se comprueba en cada ronda.
 * @param {object} [options]
 * @param {number} [options.attempts=30] Cuántas rondas (`intentos`, alias).
 * @param {number} [options.wait=1000] Espera entre rondas (ms) (`espera`, alias).
 * @param {Function} [options.waitFn] La espera (para las pruebas) (`esperaFn`, alias).
 * @param {number} [options.intentos] Alias de `attempts` (deprecated; se retira tras la Ola 5).
 * @param {Function} [options.espera] Alias de `wait` (deprecated; se retira tras la Ola 5).
 * @param {Function} [options.esperaFn] Alias de `waitFn` (deprecated; se retira tras la Ola 5).
 * @returns {Promise<*>} Lo que devuelva la condición.
 */
export async function waitUntil(condition, options = {}) {
  const attempts = options.attempts ?? options.intentos ?? 30;
  const ms = options.wait ?? options.espera ?? 1000;
  const waitFn = options.waitFn ?? options.esperaFn ?? defaultWait;
  for (let i = 0; i < Math.max(1, attempts); i++) {
    const r = await condition(i);
    if (r) return r;
    await waitFn(ms);
  }
  return null;
}

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `retry` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const reintentar = retry;
/** @deprecated Renombrado a `waitUntil` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const esperarHasta = waitUntil;
