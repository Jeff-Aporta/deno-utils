// reintentos/reintentar.mjs — reintentar una operación que puede fallar y volver a funcionar.
//
// QUÉ GARANTIZA
//   - Espera creciente entre intentos (con un poco de azar para que varios clientes no
//     machaquen el mismo servicio a la vez).
//   - Si la respuesta trae `Retry-After`, ese tiempo es el que manda.
//   - El último error se propaga: si todos los intentos fallan, se lanza el último.
//
// QUÉ NO HACE
//   - No decide QUÉ se reintenta (eso es regla de cada producto) ni guarda estado entre llamadas.
//
// Los tipos del contrato están en `schemas.ts` (aquí sólo se importan).
// @ts-check
/** @import { ErrorConRespuesta, OpcionesEsperarHasta, OpcionesReintentar, RespuestaConRetryAfter } from "./schemas.ts" */

/**
 * La espera por defecto.
 * @param {number} ms
 * @returns {Promise<void>}
 */
const esperaPorDefecto = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * ¿Es un error (o un valor cualquiera) que lleva una respuesta?
 * @param {unknown} valor
 * @returns {valor is ErrorConRespuesta}
 */
function esErrorConRespuesta(valor) {
  return typeof valor === "object" && valor !== null;
}

/**
 * La respuesta que lleva el error (si la lleva).
 * @param {unknown} error
 * @returns {RespuestaConRetryAfter | null}
 */
function respuestaDe(error) {
  if (!esErrorConRespuesta(error)) return null;
  return error.respuesta ?? error.response ?? null;
}

/**
 * El `Retry-After` de una respuesta (segundos o fecha HTTP), en milisegundos.
 * @param {RespuestaConRetryAfter | null | undefined} respuesta
 * @returns {number | null}
 */
export function retryAfterMs(respuesta) {
  const bruto = respuesta?.headers?.get?.("retry-after");
  if (!bruto) return null;
  const segundos = Number(bruto);
  if (Number.isFinite(segundos)) return Math.max(0, segundos * 1000);
  const fecha = Date.parse(bruto);
  if (Number.isFinite(fecha)) return Math.max(0, fecha - Date.now());
  return null;
}

/**
 * Ejecuta `accion` hasta que funcione o se acaben los intentos.
 * @template T
 * @param {(intento: number) => T | Promise<T>} accion  Qué hacer en cada intento (puede ser async).
 * @param {OpcionesReintentar} [opciones]  Los tiempos, el azar y el `Retry-After`.
 * @returns {Promise<T>} Lo que devuelva `accion`.
 */
export async function reintentar(accion, opciones = {}) {
  const {
    intentos = 3,
    esperaInicial = 500,
    factor = 2,
    esperaMaxima = 30000,
    azar = 0.2,
    respetarRetryAfter = true,
    espera = esperaPorDefecto,
    onError = null,
  } = opciones;
  /** @type {unknown} */
  let ultimoError = null;
  for (let i = 0; i < Math.max(1, intentos); i++) {
    try {
      // El `await` va en una línea aparte: hace falta para que el rechazo lo coja el `catch`.
      const resultado = await accion(i);
      return resultado;
    } catch (e) {
      ultimoError = e;
      if (onError) {
        try {
          onError(i, e);
        } catch {
          // el aviso no rompe el reintento
        }
      }
      if (i >= Math.max(1, intentos) - 1) break;
      let ms = Math.min(esperaMaxima, esperaInicial * factor ** i);
      if (azar > 0) ms = Math.round(ms * (1 + (Math.random() * 2 - 1) * azar));
      if (respetarRetryAfter) {
        const ra = retryAfterMs(respuestaDe(e));
        if (ra !== null) ms = Math.min(esperaMaxima, ra);
      }
      await espera(Math.max(0, ms));
    }
  }
  throw ultimoError;
}

/**
 * Espera a que `condicion()` sea cierta (la condición puede ser async). Espera corta entre rondas.
 * @template T
 * @param {(intento: number) => T | Promise<T>} condicion  Qué se comprueba en cada ronda.
 * @param {OpcionesEsperarHasta} [opciones]  Cuántas rondas y cuánto se espera entre ellas.
 * @returns {Promise<T | null>} Lo que devuelva la condición (`null` si se agotaron las rondas).
 */
export async function esperarHasta(condicion, opciones = {}) {
  const { intentos = 30, espera: ms = 1000, esperaFn = esperaPorDefecto } = opciones;
  for (let i = 0; i < Math.max(1, intentos); i++) {
    const r = await condicion(i);
    if (r) return r;
    await esperaFn(ms);
  }
  return null;
}
