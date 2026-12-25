/**
 * store.ts — los ficheros que se comparten entre bots: el almacén del consumidor (en la VPS, el disco) en vez de R2.
 *
 * El plugin no sabe de dónde sale el almacén: lo inyecta el consumidor (`cfg`/`services`). Así el transversal no
 * depende del sistema de ficheros y el servicio decide (en la VPS, una carpeta).
 */
import { firmarHmac, verificarHmac } from "@Jeff-Aporta/DER/src/03-plugins/common/crypto.ts";
import { FILES_PREFIX } from "./protocol.ts";

/** La clave del fichero: `canal/<canal>/<aaaa-mm>/<id>-<nombre>` (la misma que usaba R2). */
export function storeKey(canal: string, id: string, nombre: string): string {
  const month = new Date().toISOString().slice(0, 7);
  const clean = nombre.replace(/[^\w.\-]+/g, "_").slice(-80) || "fichero";
  return `${FILES_PREFIX}${canal}/${month}/${id}-${clean}`;
}

/** La firma de una URL de descarga (base64url): lo que permite bajar sin token. */
export function signDownload(secreto: string, id: string, exp: number): Promise<string> {
  return firmarHmac(secreto, `${id}|${exp}`);
}

/** ¿La firma de la descarga es la de ese fichero y ese instante? */
export function verifyDownload(secreto: string, id: string, exp: number, firma: string): Promise<boolean> {
  return verificarHmac(secreto, `${id}|${exp}`, firma);
}

/** Los tipos del almacén (compatibilidad: en DER vivían en este fichero). */
export type { FileMetadata, FileStore } from "./schemas.ts";

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `storeKey` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const claveDe = storeKey;
/** @deprecated Renombrado a `signDownload` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const firmarDescarga = signDownload;
/** @deprecated Renombrado a `verifyDownload` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const verificarDescarga = verifyDownload;
