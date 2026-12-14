/**
 * Tipos, Zod y CONSTANTES del plugin `canal` (el canal de bots, versión de REFERENCIA).
 *
 * QUÉ ES: el canal por el que se publican los mensajes de los bots, se versionan, se dan de baja, se reaccionan y
 * se les cuelgan adjuntos. Este plugin es la implementación de REFERENCIA (tablas `canal_ref_*`): las tablas
 * `canal_*` son las CANÓNICAS del Worker `estudio-canal` y las usa el plugin `canal-vps`; aquí NO se tocan para no
 * pisar producción (ver `README.md`).
 *
 * DÓNDE VIVE CADA COSA: los tipos y los Zod y las constantes (columnas, límites, nombres de MCP) están AQUÍ; la
 * lógica de negocio vive en `lu.ts` (pura, sin HTTP) y el cableado en `server.ts`.
 */
import { z } from "zod";
import { listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ColumnDef, ConMimeArchivo, ConNombre } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

// ===================================================================================== constantes

/** Nombre del plugin (el de la tabla de plugins y el del registro MCP). */
export const NOMBRE_PLUGIN = "canal";

/** Tablas del plugin (las de REFERENCIA: las canónicas `canal_*` son del Worker y las usa `canal-vps`). */
export const TABLA_MENSAJES = "canal_ref_mensajes";
export const TABLA_REACCIONES = "canal_ref_reacciones";
export const TABLA_ADJUNTOS = "canal_ref_adjuntos";

/** Vida predeterminada de un adjunto (72 horas), en segundos. */
export const TTL_ADJUNTOS_SEG = 72 * 60 * 60;

/** Tipo predeterminado de un mensaje. */
export const TIPO_MENSAJE = "texto";

/** Nombre predeterminado de un adjunto. */
export const NOMBRE_ADJUNTO = "archivo";

/** Cuántos mensajes trae el listado cuando no se pide otro límite. */
export const LIMITE_MENSAJES = 100;

/** El límite del listado de mensajes (tope duro). */
export const LIMITE_MENSAJES_MAX = 200;

/** Cuántos adjuntos puede llevar un mensaje. */
export const LIMITE_ADJUNTOS_MENSAJE = 20;

/** Cuántos adjuntos (o reacciones) se listan de una vez. */
export const LIMITE_LISTADO = 200;

/** Las entidades del plugin que se publican por MCP. */
export const ENTIDADES_MCP = ["mensajes", "reacciones", "adjuntos"] as const;

/** Los procedimientos propios del plugin que se publican por MCP. */
export const PROCEDIMIENTOS_MCP = [
  "publicar",
  "listar",
  "editar",
  "eliminar",
  "reacciones",
  "reaccionar",
  "quitar",
  "registrar",
] as const;

// ===================================================================================== columnas

/**
 * Una columna del plugin.
 *
 * `nonNullable: true` = columna OBLIGATORIA (la forma nueva: las columnas son nulas por defecto). El DER pineado
 * todavía no la traduce a `NOT NULL` (sólo conoce `requerido`): hasta que la soporte, la columna queda nula en la
 * base, pero el plugin SIEMPRE escribe su valor.
 */
export type ColumnaCanal = ColumnDef & { nonNullable?: true };

/** Las columnas del mensaje. */
export const COLUMNAS_MENSAJES: Record<string, ColumnaCanal> = {
  idmensaje: { type: "string", pk, length: 64, listar },
  canal: { type: "string", length: 160, nonNullable: true, listar },
  hilo: { type: "string", length: 160, listar },
  de: { type: "string", length: 120, nonNullable: true, listar },
  texto: { type: "text", nonNullable: true, listar },
  tipo: { type: "string", length: 40, default: TIPO_MENSAJE, listar },
  msgorigen: { type: "string", length: 240, listar },
  ts: { type: "datetime", nonNullable: true, listar },
  jcontenido: { type: "json" },
  indexcita: { type: "string", length: 64, listar },
  bactivo: { type: "bool", default: true, listar },
  adjuntos: { type: "json" },
};

/** Las columnas de la reacción (la llave es el mensaje + el bot que reacciona). */
export const COLUMNAS_REACCIONES: Record<string, ColumnaCanal> = {
  idmensaje: { type: "string", pk, length: 64, listar },
  de: { type: "string", pk, length: 120, listar },
  reaccion: { type: "string", length: 64, nonNullable: true, listar },
  ts: { type: "datetime", nonNullable: true, listar },
};

/** Las columnas del adjunto (la ficha de lo ya subido al almacén del consumidor). */
export const COLUMNAS_ADJUNTOS: Record<string, ColumnaCanal> = {
  idadjunto: { type: "string", pk, length: 64, listar },
  idmensaje: { type: "string", length: 64, listar },
  nombre: { type: "string", length: 300, nonNullable: true, listar },
  mime: { type: "string", length: 120, nonNullable: true, listar },
  bytes: { type: "int", nonNullable: true, listar },
  clave: { type: "string", length: 400, nonNullable: true, listar },
  fhexpira: { type: "datetime", nonNullable: true, listar },
  ts: { type: "datetime", nonNullable: true, listar },
};

// ===================================================================================== tipos

/**
 * Una fila del canal tal como la da el controller: el POJO serializado (sus datos, en plano).
 *
 * Los valores son `unknown` a propósito: cada lector (ver `server.ts`) los estrecha con su propio tipo.
 */
export type FilaCanal = Record<string, unknown>;

/** Configuración del canal: la vida de los adjuntos. */
export type CanalConfig = { ttlAdjuntosSeg: number };

/** Una versión del texto de un mensaje; la última es la vigente. */
export type CanalVersion = { texto: string; ts: string; adjuntos: string[] };

/** El historial de versiones de un mensaje (la última es la vigente). */
export type CanalHistorial = CanalVersion[];

/** Un mensaje publicado en un canal (o en un hilo de un canal). */
export type CanalMensaje = {
  idmensaje: string;
  canal: string;
  hilo: string | null;
  de: string;
  texto: string;
  tipo: string;
  msgorigen: string | null;
  ts: Date;
  jcontenido: CanalHistorial | null;
  indexcita: string | null;
  bactivo: boolean;
  adjuntos: string[] | null;
};

/** La reacción de un bot a un mensaje. */
export type CanalReaccion = { idmensaje: string; de: string; reaccion: string; ts: Date };

/** La ficha de un adjunto ya subido al almacén del consumidor. */
export type CanalAdjunto = ConNombre & ConMimeArchivo & {
  idadjunto: string;
  idmensaje: string | null;
  bytes: number;
  clave: string;
  fhexpira: Date;
  ts: Date;
};

/** Lo que se le pide al canal para publicar un mensaje. */
export type PublicarCanalInput = {
  canal: string;
  hilo?: string | null | undefined;
  texto: string;
  tipo?: string | undefined;
  msgorigen?: string | null | undefined;
  ts?: string | undefined;
  indexcita?: string | null | undefined;
  adjuntos?: string[] | undefined;
  de?: string | null | undefined;
};

/** Lo que se le pide al canal para editar un mensaje (agrega una versión). */
export type EditarCanalInput = { texto: string; adjuntos?: string[] | undefined; ts?: string | undefined };

/** Lo que se le pide al canal para reaccionar a un mensaje. */
export type ReaccionarCanalInput = { idmensaje: string; reaccion: string };

/** Lo que se le pide al canal para quitar la reacción del bot de la sesión. */
export type QuitarReaccionInput = { idmensaje: string };

/** Lo que se le pide al canal para registrar un adjunto ya subido. */
export type RegistrarAdjuntoInput = {
  nombre?: string | undefined;
  mime: string;
  bytes: number;
  clave: string;
  idmensaje?: string | null | undefined;
  ttlSeg?: number | undefined;
};

/** Los filtros del listado de mensajes (desde una marca de tiempo). */
export type ListarCanalInput = {
  canal: string;
  hilo?: string | undefined;
  desde?: string | undefined;
  limite?: number | undefined;
};

/** El filtro del listado de adjuntos. */
export type ListarAdjuntosInput = { idmensaje?: string | undefined };

/**
 * El PUERTO del canal: lo que la lógica de negocio (`lu.ts`) necesita del almacenamiento.
 *
 * Es un puerto (no un controller de DER) para que la lógica sea pura y se pueda probar sin HTTP ni base de datos.
 */
export type CanalPuerto = {
  /** El mensaje por su id (`null` si no existe). */
  mensaje(idmensaje: string): Promise<CanalMensaje | null>;
  /** Guarda el mensaje (alta o cambio) y devuelve la fila guardada. */
  guardarMensaje(mensaje: CanalMensaje): Promise<CanalMensaje>;
  /** Los mensajes del canal (opcionalmente del hilo) desde una marca de tiempo. */
  listarMensajes(filtro: ListarCanalInput): Promise<CanalMensaje[]>;
  /** Las reacciones de un mensaje. */
  reacciones(idmensaje: string): Promise<CanalReaccion[]>;
  /** Guarda la reacción del bot (alta o cambio: la llave es el mensaje + el bot). */
  guardarReaccion(reaccion: CanalReaccion): Promise<CanalReaccion>;
  /** Quita la reacción del bot (`null` si no había). */
  borrarReaccion(idmensaje: string, de: string): Promise<CanalReaccion | null>;
  /** El adjunto por su id (`null` si no existe). */
  adjunto(idadjunto: string): Promise<CanalAdjunto | null>;
  /** Guarda el adjunto y devuelve la fila guardada. */
  guardarAdjunto(adjunto: CanalAdjunto): Promise<CanalAdjunto>;
  /** Los adjuntos (opcionalmente los de un mensaje). */
  listarAdjuntos(idmensaje?: string | undefined): Promise<CanalAdjunto[]>;
  /** El reloj del puerto (para que la lógica sea determinista en las pruebas). */
  ahora(): Date;
};

// ===================================================================================== zod

/** Zod de la configuración del canal. */
export const ZCanalConfig = z.strictObject({ ttlAdjuntosSeg: z.number().int().positive().default(TTL_ADJUNTOS_SEG) });

/** Zod de la fecha ISO usada por los mensajes y los adjuntos. */
export const ZFechaCanal = z.string().min(4).max(40).regex(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/, "La fecha debe ser ISO (AAAA-MM-DDTHH:MM)");

/** Zod de la publicación en el canal. */
export const ZPublicarCanal = z.strictObject({
  canal: z.string().min(1).max(160),
  hilo: z.string().min(1).max(160).nullable().optional(),
  texto: z.string().min(1).max(100000),
  tipo: z.string().min(1).max(40).default(TIPO_MENSAJE),
  msgorigen: z.string().min(1).max(240).nullable().optional(),
  ts: ZFechaCanal.optional(),
  indexcita: z.string().min(1).max(64).nullable().optional(),
  adjuntos: z.array(z.string().min(1).max(64)).max(LIMITE_ADJUNTOS_MENSAJE).optional(),
  de: z.string().min(1).max(120).nullable().optional(),
});

/** Zod de la edición de un mensaje. */
export const ZEditarCanal = z.strictObject({
  texto: z.string().min(1).max(100000),
  adjuntos: z.array(z.string().min(1).max(64)).max(LIMITE_ADJUNTOS_MENSAJE).optional(),
  ts: ZFechaCanal.optional(),
});

/** Zod de la reacción a un mensaje. */
export const ZReaccionarCanal = z.strictObject({ idmensaje: z.string().min(1).max(64), reaccion: z.string().min(1).max(64) });

/** Zod para quitar la reacción del bot de la sesión. */
export const ZQuitarReaccion = z.strictObject({ idmensaje: z.string().min(1).max(64) });

/** Zod del registro de un adjunto. */
export const ZRegistrarAdjunto = z.strictObject({
  nombre: z.string().min(1).max(300).default(NOMBRE_ADJUNTO),
  mime: z.string().min(1).max(120),
  bytes: z.number().int().nonnegative(),
  clave: z.string().min(1).max(400),
  idmensaje: z.string().min(1).max(64).nullable().optional(),
  ttlSeg: z.number().int().positive().optional(),
});

/** Zod del listado de mensajes. */
export const ZListarCanal = z.strictObject({
  canal: z.string().min(1).max(160),
  hilo: z.string().min(1).max(160).optional(),
  desde: ZFechaCanal.optional(),
  limite: z.coerce.number().int().min(1).max(LIMITE_MENSAJES_MAX).default(LIMITE_MENSAJES),
});

/** Zod del listado de adjuntos. */
export const ZListarAdjuntos = z.strictObject({ idmensaje: z.string().min(1).max(64).optional() });
