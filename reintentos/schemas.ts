/**
 * Tipos del módulo `reintentos` (reintentar una operación que puede fallar y volver a funcionar).
 *
 * QUÉ VIVE AQUÍ: el CONTRATO PÚBLICO del módulo — las opciones de `reintentar` y de `esperarHasta`, la forma de una
 * respuesta de la que se lee el `Retry-After` y el error que puede traer esa respuesta.
 *
 * DÓNDE VIVE CADA COSA: los tipos y los Zod están AQUÍ; la lógica vive en `reintentar.mjs`, que IMPORTA estos
 * tipos (nunca los redefine). Los tipos salen de Zod (`z.infer`), salvo las piezas que son firmas de función
 * (una función no se describe con un esquema).
 */
import { z } from "zod";

/** Una respuesta (o algo con cabeceras) de la que se lee el `Retry-After`. */
export interface RespuestaConRetryAfter {
  headers?: { get?: (nombre: string) => string | null } | null;
}

/** Un error que lleva la respuesta que lo provocó (el `Retry-After` se lee de ahí). */
export type ErrorConRespuesta = Error & {
  respuesta?: RespuestaConRetryAfter | null;
  response?: RespuestaConRetryAfter | null;
};

/** La espera entre intentos (la real o la que pasan las pruebas). */
export type EsperaFn = (ms: number) => Promise<void> | void;

/** El aviso por intento fallido (el intento y el error). */
export type AvisoErrorFn = (intento: number, error: unknown) => void;

/** Las opciones de `reintentar`. */
export const ZOpcionesReintentar = z.object({
  intentos: z.number().int().positive().optional(),
  esperaInicial: z.number().nonnegative().optional(),
  factor: z.number().positive().optional(),
  esperaMaxima: z.number().nonnegative().optional(),
  azar: z.number().min(0).max(1).optional(),
  respetarRetryAfter: z.boolean().optional(),
  espera: z.custom<EsperaFn>((v) => typeof v === "function").optional(),
  onError: z.custom<AvisoErrorFn>((v) => typeof v === "function").optional(),
});

/** Las opciones de `reintentar` (el contrato). */
export type OpcionesReintentar = z.infer<typeof ZOpcionesReintentar>;

/** Las opciones de `esperarHasta`. */
export const ZOpcionesEsperarHasta = z.object({
  intentos: z.number().int().positive().optional(),
  espera: z.number().nonnegative().optional(),
  esperaFn: z.custom<EsperaFn>((v) => typeof v === "function").optional(),
});

/** Las opciones de `esperarHasta` (el contrato). */
export type OpcionesEsperarHasta = z.infer<typeof ZOpcionesEsperarHasta>;
