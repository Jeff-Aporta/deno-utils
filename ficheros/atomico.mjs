// ficheros/atomico.mjs — escribir un fichero sin dejar nunca uno a medias.
//
// QUÉ GARANTIZA
//   - El contenido se escribe primero en un fichero temporal y luego se renombra encima del
//     destino: quien lea el destino ve la versión anterior o la nueva, nunca un texto cortado.
//   - Si algo falla al escribir, el temporal se borra y el destino queda como estaba.
//
// Sirve para lo mismo en Deno y en Node (ambos aceptan `node:fs`).
import { writeFileSync, renameSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';

/**
 * Escribe un fichero de forma atómica (temporal + renombrar).
 * @param {string} ruta  El fichero de destino.
 * @param {string|Buffer|Uint8Array} contenido  Lo que se escribe.
 * @param {object} [opciones]
 * @param {string} [opciones.codificacion='utf8']
 * @param {boolean} [opciones.crearCarpeta=true] Crear la carpeta del destino si no existe.
 * @returns {string} La ruta escrita.
 */
export function escribirAtomico(ruta, contenido, opciones = {}) {
  const { codificacion = 'utf8', crearCarpeta = true } = opciones;
  const dir = dirname(ruta);
  if (crearCarpeta && !existsSync(dir)) mkdirSync(dir, { recursive: true });
  const temporal = join(dir, `.${basename(ruta)}.${process?.pid ?? 'tmp'}.tmp`);
  try {
    writeFileSync(temporal, contenido, codificacion);
    renameSync(temporal, ruta);
  } catch (e) {
    try { rmSync(temporal, { force: true }); } catch { /* nada que limpiar */ }
    throw e;
  }
  return ruta;
}

/**
 * Escribe un JSON de forma atómica (y con salto de línea al final).
 * @param {string} ruta
 * @param {*} datos  Lo que se serializa.
 * @param {object} [opciones] Las de `escribirAtomico`.
 */
export function escribirJsonAtomico(ruta, datos, opciones = {}) {
  return escribirAtomico(ruta, JSON.stringify(datos, null, 2) + '\n', opciones);
}
