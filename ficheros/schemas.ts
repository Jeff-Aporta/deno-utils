/**
 * Tipos del módulo `ficheros` (escribir un fichero sin dejar nunca uno a medias).
 *
 * QUÉ VIVE AQUÍ: el CONTRATO PÚBLICO del módulo — las opciones de la escritura atómica.
 *
 * DÓNDE VIVE CADA COSA: los tipos y los Zod están AQUÍ; la lógica vive en `atomico.mjs`, que IMPORTA estos tipos
 * (nunca los redefine).
 */
import { z } from "zod";

/** Las codificaciones que acepta la escritura de Node (las de `BufferEncoding`). */
export const CODIFICACIONES = [
  "ascii",
  "utf8",
  "utf-8",
  "utf16le",
  "utf-16le",
  "ucs2",
  "ucs-2",
  "base64",
  "latin1",
  "binary",
  "hex",
] as const;

/** Las opciones de la escritura atómica. */
export const ZOpcionesAtomico = z.object({
  codificacion: z.enum(CODIFICACIONES).optional(),
  crearCarpeta: z.boolean().optional(),
});

/** Las opciones de la escritura atómica (el contrato). */
export type OpcionesAtomico = z.infer<typeof ZOpcionesAtomico>;

/** Lo que se puede escribir en un fichero (un texto o sus bytes). */
export type ContenidoFichero = string | Uint8Array;
