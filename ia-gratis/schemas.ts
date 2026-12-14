/**
 * Tipos del módulo `ia-gratis` (lenguaje y voz gratis: Groq + OpenRouter `:free`).
 *
 * QUÉ VIVE AQUÍ: el CONTRATO PÚBLICO del módulo — las llaves, las rutas (proveedor + modelo), el estado de
 * enfriamiento, los mensajes, las opciones de `completarGratis` y de `transcribirGratis` y la forma de la respuesta
 * del proveedor.
 *
 * DÓNDE VIVE CADA COSA: los tipos y los Zod están AQUÍ; la lógica vive en `llaves.mjs`, `estado.mjs` y `mod.mjs`,
 * que IMPORTAN estos tipos (nunca los redefinen).
 *
 * POR QUÉ NO HAY ZOD EN EL RUNTIME: este módulo se publica SIN dependencias npm (se consume por CDN y se
 * vendoriza en Node ≥ 22, donde no hay import map). Por eso los datos del proveedor se estrechan con guardas
 * propias (`esRespuestaProveedor`) y los tipos salen de aquí.
 */
import { z } from "zod";

// ===================================================================================== llaves y rutas

/** Los proveedores que usa el módulo. */
export const PROVEEDORES = ["groq", "openrouter"] as const;

/** Un proveedor del módulo. */
export type Proveedor = (typeof PROVEEDORES)[number];

/** Las llaves disponibles (Groq y OpenRouter), sin duplicados. */
export const ZLlaves = z.object({
  groq: z.array(z.string()),
  openrouter: z.array(z.string()),
});

/** Las llaves disponibles (el contrato). */
export type Llaves = z.infer<typeof ZLlaves>;

/** Una ruta de llamada: el proveedor, su URL, la llave y el modelo. */
export const ZRuta = z.object({
  prov: z.enum(PROVEEDORES),
  url: z.string(),
  key: z.string(),
  modelo: z.string(),
});

/** Una ruta de llamada (el contrato). */
export type Ruta = z.infer<typeof ZRuta>;

/** Las llaves que el consumidor pasa (tienen prioridad sobre las del entorno). */
export const ZLlavesExplicitas = z.object({
  groq: z.array(z.string()).optional(),
  openrouter: z.array(z.string()).optional(),
});

/** Las llaves que el consumidor pasa (el contrato). */
export type LlavesExplicitas = z.infer<typeof ZLlavesExplicitas>;

/** El entorno del proceso (Node y Deno): los valores son `undefined` si la variable no está. */
export type Entorno = Record<string, string | undefined>;

// ===================================================================================== estado del enfriamiento

/** El estado de una llave en enfriamiento: hasta cuándo y el paso del escalón. */
export const ZEstadoLlave = z.object({
  hasta: z.number(),
  paso: z.number(),
});

/** El estado de una llave en enfriamiento (el contrato). */
export type EstadoLlave = z.infer<typeof ZEstadoLlave>;

/** Lo mínimo que hace falta para identificar una llave (su proveedor y su llave, nunca la llave entera). */
export interface LlaveIdentificada {
  prov: string;
  key?: string | null;
}

/** El estado de las llaves (en memoria o en un fichero): el que le pasa el consumidor. */
export interface EstadoLlaves {
  /** Todas las llaves en enfriamiento (por id). */
  leer: () => Record<string, EstadoLlave>;
  /** Sustituye el estado completo. */
  guardar: (nuevo: Record<string, EstadoLlave> | null | undefined) => void;
  /** Hasta cuándo está en enfriamiento una llave (0 si no lo está). */
  hasta: (id: string) => number;
  /** El escalón de enfriamiento de una llave (0 si no lo está). */
  paso: (id: string) => number;
  /** El siguiente número de rotación (reparte la carga entre las llaves libres). */
  siguiente: () => number;
  /** Enfría una llave y devuelve el paso aplicado (en ms). */
  enfriar: (id: string, ms?: number) => number;
  /** Saca una llave del enfriamiento. */
  sana: (id: string) => void;
  /** ¿Está la llave libre (no en enfriamiento)? */
  libre: (id: string) => boolean;
}

// ===================================================================================== mensajes y respuestas

/** Un mensaje del chat (el que se manda al proveedor). */
export const ZMensaje = z.object({
  role: z.string(),
  content: z.string(),
});

/** Un mensaje del chat (el contrato). */
export type Mensaje = z.infer<typeof ZMensaje>;

/** La respuesta del proveedor (chat o transcripción): sus campos pueden faltar o venir vacíos. */
export interface RespuestaProveedor {
  choices?: { message?: { content?: string } }[];
  error?: { message?: string } | string;
  text?: string;
}

/** La respuesta con la que el módulo se despide: el texto y quién lo respondió. */
export const ZResultadoTexto = z.object({
  texto: z.string(),
  _modelo: z.string(),
  _llave: z.string(),
});

/** La respuesta con la que el módulo se despide (el contrato). */
export type ResultadoTexto = z.infer<typeof ZResultadoTexto>;

// ===================================================================================== opciones

/** El `fetch` (el de verdad o el que pasan las pruebas). */
export type FetchFn = typeof fetch;

/** La espera (la real o la que pasan las pruebas). */
export type EsperaFn = (ms: number) => Promise<void> | void;

/** El `fetch`, como esquema (se valida que sea una función). */
const ZFetch = z.custom<FetchFn>((v) => typeof v === "function");

/** La espera, como esquema (se valida que sea una función). */
const ZEspera = z.custom<EsperaFn>((v) => typeof v === "function");

/** El estado de las llaves, como esquema (se valida que sea un objeto). */
const ZEstadoLlaves = z.custom<EstadoLlaves>((v) => typeof v === "object" && v !== null);

/** Las opciones de `llaves()`: de dónde salen las llaves. */
export const ZOpcionesLlaves = z.object({
  entorno: z.record(z.string(), z.string().optional()).optional(),
  archivos: z.array(z.string()).optional(),
  llaves: ZLlavesExplicitas.optional(),
});

/** Las opciones de `llaves()` (el contrato). */
export type OpcionesLlaves = z.infer<typeof ZOpcionesLlaves>;

/** Las opciones de `modelosDe()`: los modelos a probar (fijados por el consumidor). */
export const ZOpcionesModelos = z.object({
  modelosGroq: z.array(z.string()).optional(),
  modelosOpenRouter: z.array(z.string()).optional(),
  modelosStt: z.array(z.string()).optional(),
});

/** Las opciones de `modelosDe()` (el contrato). */
export type OpcionesModelos = z.infer<typeof ZOpcionesModelos>;

/** Las opciones de `completarGratis()`. */
export const ZOpcionesCompletar = z.object({
  json: z.boolean().optional(),
  maxTokens: z.number().int().positive().optional(),
  temperatura: z.number().optional(),
  intentos: z.number().int().positive().optional(),
  rutas: z.array(ZRuta).optional(),
  llaves: ZLlavesExplicitas.optional(),
  archivos: z.array(z.string()).optional(),
  modelosGroq: z.array(z.string()).optional(),
  modelosOpenrouter: z.array(z.string()).optional(),
  fetch: ZFetch.optional(),
  espera: ZEspera.optional(),
  estado: ZEstadoLlaves.optional(),
  estadoRuta: z.string().optional(),
  timeout: z.number().int().positive().optional(),
});

/** Las opciones de `completarGratis()` (el contrato). */
export type OpcionesCompletar = z.infer<typeof ZOpcionesCompletar>;

/** Las opciones de `transcribirGratis()`. */
export const ZOpcionesTranscribir = z.object({
  nombre: z.string().optional(),
  idioma: z.string().optional(),
  tipo: z.string().optional(),
  intentos: z.number().int().positive().optional(),
  timeout: z.number().int().positive().optional(),
  esperaMs: z.number().int().nonnegative().optional(),
  llaves: ZLlavesExplicitas.optional(),
  archivos: z.array(z.string()).optional(),
  modelosStt: z.array(z.string()).optional(),
  rutas: z.array(ZRuta).optional(),
  fetch: ZFetch.optional(),
  espera: ZEspera.optional(),
  estado: ZEstadoLlaves.optional(),
  estadoRuta: z.string().optional(),
});

/** Las opciones de `transcribirGratis()` (el contrato). */
export type OpcionesTranscribir = z.infer<typeof ZOpcionesTranscribir>;
