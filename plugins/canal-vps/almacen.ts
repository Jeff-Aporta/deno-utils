/**
 * almacen.ts — los ficheros que se comparten entre bots: el almacén del consumidor (en la VPS, el disco) en vez de R2.
 *
 * El plugin no sabe de dónde sale el almacén: lo inyecta el consumidor (`cfg`/`services`). Así el transversal no
 * depende del sistema de ficheros y el servicio decide (en la VPS, una carpeta).
 */
import { firmarHmac, verificarHmac } from "@Jeff-Aporta/DER/src/03-plugins/00-common/crypto.ts";
import { PREFIJO_ARCHIVOS } from "./protocolo.ts";

/** La clave del fichero: `canal/<canal>/<aaaa-mm>/<id>-<nombre>` (la misma que usaba R2). */
export function claveDe(canal: string, id: string, nombre: string): string {
  const mes = new Date().toISOString().slice(0, 7);
  const limpio = nombre.replace(/[^\w.\-]+/g, "_").slice(-80) || "fichero";
  return `${PREFIJO_ARCHIVOS}${canal}/${mes}/${id}-${limpio}`;
}

/** La firma de una URL de descarga (base64url): lo que permite bajar sin token. */
export function firmarDescarga(secreto: string, id: string, exp: number): Promise<string> {
  return firmarHmac(secreto, `${id}|${exp}`);
}

/** ¿La firma de la descarga es la de ese fichero y ese instante? */
export function verificarDescarga(secreto: string, id: string, exp: number, firma: string): Promise<boolean> {
  return verificarHmac(secreto, `${id}|${exp}`, firma);
}

/** Los tipos del almacén (compatibilidad: en DER vivían en este fichero). */
export type { AlmacenFicheros, MetadatosFichero } from "./schemas.ts";
