// atomic.mjs — escribir un fichero sin dejar nunca uno a medias.
//
// QUÉ GARANTIZA
//   - El contenido se escribe primero en un fichero temporal y luego se renombra encima del
//     destino: quien lea el destino ve la versión anterior o la nueva, nunca un texto cortado.
//   - Si algo falla al escribir, el temporal se borra y el destino queda como estaba.
//
// Sirve para lo mismo en Deno y en Node (ambos aceptan `node:fs`).
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

/**
 * Escribe un fichero de forma atómica (temporal + renombrar).
 * @param {string} path  El fichero de destino.
 * @param {string|Buffer|Uint8Array} content  Lo que se escribe.
 * @param {object} [options]
 * @param {string} [options.codificacion='utf8']
 * @param {boolean} [options.crearCarpeta=true] Crear la carpeta del destino si no existe.
 * @returns {string} La ruta escrita.
 */
export function writeAtomic(path, content, options = {}) {
  const { codificacion = "utf8", crearCarpeta = true } = options;
  const dir = dirname(path);
  if (crearCarpeta && !existsSync(dir)) mkdirSync(dir, { recursive: true });
  const temp = join(dir, `.${basename(path)}.${process?.pid ?? "tmp"}.tmp`);
  try {
    writeFileSync(temp, content, codificacion);
    renameSync(temp, path);
  } catch (e) {
    try {
      rmSync(temp, { force: true });
    } catch { /* nada que limpiar */ }
    throw e;
  }
  return path;
}

/**
 * Escribe un JSON de forma atómica (y con salto de línea al final).
 * @param {string} path
 * @param {*} data  Lo que se serializa.
 * @param {object} [options] Las de `writeAtomic`.
 */
export function writeJsonAtomic(path, data, options = {}) {
  return writeAtomic(path, JSON.stringify(data, null, 2) + "\n", options);
}

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `writeAtomic` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const escribirAtomico = writeAtomic;
/** @deprecated Renombrado a `writeJsonAtomic` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const escribirJsonAtomico = writeJsonAtomic;
