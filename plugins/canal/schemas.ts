/**
 * Tipos, Zod y CONSTANTES del plugin `canal` (el canal de bots, versión de REFERENCIA).
 *
 * QUÉ ES: el canal por el que se publican los mensajes de los bots, se versionan, se dan de baja, se reaccionan y
 * se les cuelgan adjuntos. Este plugin es la implementación de REFERENCIA (tablas `canal_ref_*`): las tablas
 * `canal_*` son las CANÓNICAS del Worker `estudio-canal` y las usa el plugin `canal-vps`; aquí NO se tocan para no
 * pisar producción (ver `README.md`).
 *
 * DÓNDE VIVE CADA COSA: los tipos y los Zod y las constantes (columnas, límites, nombres de MCP) están AQUÍ; la
 * lógica de negocio vive en `logic.ts` (pura, sin HTTP) y el cableado en `server.ts`.
 */
import { z } from "zod";
import { listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ColumnDef, ConMimeArchivo, ConNombre } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

// ===================================================================================== constantes

/** Nombre del plugin (el de la tabla de plugins y el del registro MCP). */
export const PLUGIN_NAME = "canal";

/** Tablas del plugin (las de REFERENCIA: las canónicas `canal_*` son del Worker y las usa `canal-vps`). */
export const MESSAGES_TABLE = "canal_ref_mensajes";
export const REACTIONS_TABLE = "canal_ref_reacciones";
export const ATTACHMENTS_TABLE = "canal_ref_adjuntos";

/** Vida predeterminada de un adjunto (72 horas), en segundos. */
export const ATTACHMENTS_TTL_SEC = 72 * 60 * 60;

/** Tipo predeterminado de un mensaje. */
export const MESSAGE_TYPE = "texto";

/** Nombre predeterminado de un adjunto. */
export const ATTACHMENT_NAME = "archivo";

/** Cuántos mensajes trae el listado cuando no se pide otro límite. */
export const MESSAGES_LIMIT = 100;

/** El límite del listado de mensajes (tope duro). */
export const MESSAGES_MAX_LIMIT = 200;

/** Cuántos adjuntos puede llevar un mensaje. */
export const MESSAGE_ATTACHMENTS_LIMIT = 20;

/** Cuántos adjuntos (o reacciones) se listan de una vez. */
export const LIST_LIMIT = 200;

/** Las entidades del plugin que se publican por MCP. */
export const MCP_ENTITIES = ["mensajes", "reacciones", "adjuntos"] as const;

/** Los procedimientos propios del plugin que se publican por MCP. */
export const MCP_PROCEDURES = [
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
export type CanalColumn = ColumnDef & { nonNullable?: true };

/** Las columnas del mensaje. */
export const MESSAGE_COLUMNS: Record<string, CanalColumn> = {
  idmensaje: { type: "string", pk, length: 64, listar },
  canal: { type: "string", length: 160, nonNullable: true, listar },
  hilo: { type: "string", length: 160, listar },
  de: { type: "string", length: 120, nonNullable: true, listar },
  texto: { type: "text", nonNullable: true, listar },
  tipo: { type: "string", length: 40, default: MESSAGE_TYPE, listar },
  msgorigen: { type: "string", length: 240, listar },
  ts: { type: "datetime", nonNullable: true, listar },
  jcontenido: { type: "json" },
  indexcita: { type: "string", length: 64, listar },
  bactivo: { type: "bool", default: true, listar },
  adjuntos: { type: "json" },
};

/** Las columnas de la reacción (la llave es el mensaje + el bot que reacciona). */
export const REACTION_COLUMNS: Record<string, CanalColumn> = {
  idmensaje: { type: "string", pk, length: 64, listar },
  de: { type: "string", pk, length: 120, listar },
  reaccion: { type: "string", length: 64, nonNullable: true, listar },
  ts: { type: "datetime", nonNullable: true, listar },
};

/** Las columnas del adjunto (la ficha de lo ya subido al almacén del consumidor). */
export const ATTACHMENT_COLUMNS: Record<string, CanalColumn> = {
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

/** Configuración del canal: la vida de los adjuntos. */
export type CanalConfig = { ttlAdjuntosSeg: number };

/** Una versión del texto de un mensaje; la última es la vigente. */
export type CanalVersion = { texto: string; ts: string; adjuntos: string[] };

/** El historial de versiones de un mensaje (la última es la vigente). */
export type CanalHistory = CanalVersion[];

/** Un mensaje publicado en un canal (o en un hilo de un canal). */
export type CanalMessage = {
  idmensaje: string;
  canal: string;
  hilo: string | null;
  de: string;
  texto: string;
  tipo: string;
  msgorigen: string | null;
  ts: Date;
  jcontenido: CanalHistory | null;
  indexcita: string | null;
  bactivo: boolean;
  adjuntos: string[] | null;
};

/** La reacción de un bot a un mensaje. */
export type CanalReaction = { idmensaje: string; de: string; reaccion: string; ts: Date };

/** La ficha de un adjunto ya subido al almacén del consumidor. */
export type CanalAttachment = ConNombre & ConMimeArchivo & {
  idadjunto: string;
  idmensaje: string | null;
  bytes: number;
  clave: string;
  fhexpira: Date;
  ts: Date;
};

/** Lo que se le pide al canal para publicar un mensaje. */
export type PublishCanalInput = {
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
export type EditCanalInput = { texto: string; adjuntos?: string[] | undefined; ts?: string | undefined };

/** Lo que se le pide al canal para reaccionar a un mensaje. */
export type ReactCanalInput = { idmensaje: string; reaccion: string };

/** Lo que se le pide al canal para quitar la reacción del bot de la sesión. */
export type RemoveReactionInput = { idmensaje: string };

/** Lo que se le pide al canal para registrar un adjunto ya subido. */
export type RegisterAttachmentInput = {
  nombre?: string | undefined;
  mime: string;
  bytes: number;
  clave: string;
  idmensaje?: string | null | undefined;
  ttlSeg?: number | undefined;
};

/** Los filtros del listado de mensajes (desde una marca de tiempo). */
export type ListCanalInput = {
  canal: string;
  hilo?: string | undefined;
  desde?: string | undefined;
  limite?: number | undefined;
};

/** El filtro del listado de adjuntos. */
export type ListAttachmentsInput = { idmensaje?: string | undefined };

/**
 * El PUERTO del canal: lo que la lógica de negocio (`logic.ts`) necesita del almacenamiento.
 *
 * Es un puerto (no un controller de DER) para que la lógica sea pura y se pueda probar sin HTTP ni base de datos.
 */
export type CanalPort = {
  /** El mensaje por su id (`null` si no existe). */
  message(idmensaje: string): Promise<CanalMessage | null>;
  /** Guarda el mensaje (alta o cambio) y devuelve la fila guardada. */
  saveMessage(message: CanalMessage): Promise<CanalMessage>;
  /** Los mensajes del canal (opcionalmente del hilo) desde una marca de tiempo. */
  listMessages(filter: ListCanalInput): Promise<CanalMessage[]>;
  /** Las reacciones de un mensaje. */
  reactions(idmensaje: string): Promise<CanalReaction[]>;
  /** Guarda la reacción del bot (alta o cambio: la llave es el mensaje + el bot). */
  saveReaction(reaction: CanalReaction): Promise<CanalReaction>;
  /** Quita la reacción del bot (`null` si no había). */
  deleteReaction(idmensaje: string, de: string): Promise<CanalReaction | null>;
  /** El adjunto por su id (`null` si no existe). */
  attachment(idadjunto: string): Promise<CanalAttachment | null>;
  /** Guarda el adjunto y devuelve la fila guardada. */
  saveAttachment(attachment: CanalAttachment): Promise<CanalAttachment>;
  /** Los adjuntos (opcionalmente los de un mensaje). */
  listAttachments(idmensaje?: string | undefined): Promise<CanalAttachment[]>;
  /** El reloj del puerto (para que la lógica sea determinista en las pruebas). */
  now(): Date;
};

// ===================================================================================== zod

/** Zod de la configuración del canal. */
export const ZCanalConfig = z.strictObject({ ttlAdjuntosSeg: z.number().int().positive().default(ATTACHMENTS_TTL_SEC) });

/** Zod de la fecha ISO usada por los mensajes y los adjuntos. */
export const ZCanalDate = z.string().min(4).max(40).regex(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/, "La fecha debe ser ISO (AAAA-MM-DDTHH:MM)");

/** Zod de la publicación en el canal. */
export const ZPublishCanal = z.strictObject({
  canal: z.string().min(1).max(160),
  hilo: z.string().min(1).max(160).nullable().optional(),
  texto: z.string().min(1).max(100000),
  tipo: z.string().min(1).max(40).default(MESSAGE_TYPE),
  msgorigen: z.string().min(1).max(240).nullable().optional(),
  ts: ZCanalDate.optional(),
  indexcita: z.string().min(1).max(64).nullable().optional(),
  adjuntos: z.array(z.string().min(1).max(64)).max(MESSAGE_ATTACHMENTS_LIMIT).optional(),
  de: z.string().min(1).max(120).nullable().optional(),
});

/** Zod de la edición de un mensaje. */
export const ZEditCanal = z.strictObject({
  texto: z.string().min(1).max(100000),
  adjuntos: z.array(z.string().min(1).max(64)).max(MESSAGE_ATTACHMENTS_LIMIT).optional(),
  ts: ZCanalDate.optional(),
});

/** Zod de la reacción a un mensaje. */
export const ZReactCanal = z.strictObject({ idmensaje: z.string().min(1).max(64), reaccion: z.string().min(1).max(64) });

/** Zod para quitar la reacción del bot de la sesión. */
export const ZRemoveReaction = z.strictObject({ idmensaje: z.string().min(1).max(64) });

/** Zod del registro de un adjunto. */
export const ZRegisterAttachment = z.strictObject({
  nombre: z.string().min(1).max(300).default(ATTACHMENT_NAME),
  mime: z.string().min(1).max(120),
  bytes: z.number().int().nonnegative(),
  clave: z.string().min(1).max(400),
  idmensaje: z.string().min(1).max(64).nullable().optional(),
  ttlSeg: z.number().int().positive().optional(),
});

/** Zod del listado de mensajes. */
export const ZListCanal = z.strictObject({
  canal: z.string().min(1).max(160),
  hilo: z.string().min(1).max(160).optional(),
  desde: ZCanalDate.optional(),
  limite: z.coerce.number().int().min(1).max(MESSAGES_MAX_LIMIT).default(MESSAGES_LIMIT),
});

/** Zod del listado de adjuntos. */
export const ZListAttachments = z.strictObject({ idmensaje: z.string().min(1).max(64).optional() });

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `PLUGIN_NAME` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const NOMBRE_PLUGIN = PLUGIN_NAME;
/** @deprecated Renombrado a `MESSAGES_TABLE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TABLA_MENSAJES = MESSAGES_TABLE;
/** @deprecated Renombrado a `REACTIONS_TABLE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TABLA_REACCIONES = REACTIONS_TABLE;
/** @deprecated Renombrado a `ATTACHMENTS_TABLE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TABLA_ADJUNTOS = ATTACHMENTS_TABLE;
/** @deprecated Renombrado a `ATTACHMENTS_TTL_SEC` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TTL_ADJUNTOS_SEG = ATTACHMENTS_TTL_SEC;
/** @deprecated Renombrado a `MESSAGE_TYPE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TIPO_MENSAJE = MESSAGE_TYPE;
/** @deprecated Renombrado a `ATTACHMENT_NAME` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const NOMBRE_ADJUNTO = ATTACHMENT_NAME;
/** @deprecated Renombrado a `MESSAGES_LIMIT` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const LIMITE_MENSAJES = MESSAGES_LIMIT;
/** @deprecated Renombrado a `MESSAGES_MAX_LIMIT` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const LIMITE_MENSAJES_MAX = MESSAGES_MAX_LIMIT;
/** @deprecated Renombrado a `MESSAGE_ATTACHMENTS_LIMIT` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const LIMITE_ADJUNTOS_MENSAJE = MESSAGE_ATTACHMENTS_LIMIT;
/** @deprecated Renombrado a `LIST_LIMIT` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const LIMITE_LISTADO = LIST_LIMIT;
/** @deprecated Renombrado a `MCP_ENTITIES` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ENTIDADES_MCP = MCP_ENTITIES;
/** @deprecated Renombrado a `MCP_PROCEDURES` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const PROCEDIMIENTOS_MCP = MCP_PROCEDURES;
/** @deprecated Renombrado a `MESSAGE_COLUMNS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const COLUMNAS_MENSAJES = MESSAGE_COLUMNS;
/** @deprecated Renombrado a `REACTION_COLUMNS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const COLUMNAS_REACCIONES = REACTION_COLUMNS;
/** @deprecated Renombrado a `ATTACHMENT_COLUMNS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const COLUMNAS_ADJUNTOS = ATTACHMENT_COLUMNS;
/** @deprecated Renombrado a `CanalColumn` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type ColumnaCanal = CanalColumn;
/** @deprecated Renombrado a `CanalHistory` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type CanalHistorial = CanalHistory;
/** @deprecated Renombrado a `CanalMessage` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type CanalMensaje = CanalMessage;
/** @deprecated Renombrado a `CanalReaction` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type CanalReaccion = CanalReaction;
/** @deprecated Renombrado a `CanalAttachment` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type CanalAdjunto = CanalAttachment;
/** @deprecated Renombrado a `PublishCanalInput` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type PublicarCanalInput = PublishCanalInput;
/** @deprecated Renombrado a `EditCanalInput` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type EditarCanalInput = EditCanalInput;
/** @deprecated Renombrado a `ReactCanalInput` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type ReaccionarCanalInput = ReactCanalInput;
/** @deprecated Renombrado a `RemoveReactionInput` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type QuitarReaccionInput = RemoveReactionInput;
/** @deprecated Renombrado a `RegisterAttachmentInput` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type RegistrarAdjuntoInput = RegisterAttachmentInput;
/** @deprecated Renombrado a `ListCanalInput` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type ListarCanalInput = ListCanalInput;
/** @deprecated Renombrado a `ListAttachmentsInput` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type ListarAdjuntosInput = ListAttachmentsInput;
/** @deprecated Renombrado a `CanalPort` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type CanalPuerto = CanalPort;
/** @deprecated Renombrado a `ZCanalDate` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZFechaCanal = ZCanalDate;
/** @deprecated Renombrado a `ZPublishCanal` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZPublicarCanal = ZPublishCanal;
/** @deprecated Renombrado a `ZEditCanal` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZEditarCanal = ZEditCanal;
/** @deprecated Renombrado a `ZReactCanal` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZReaccionarCanal = ZReactCanal;
/** @deprecated Renombrado a `ZRemoveReaction` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZQuitarReaccion = ZRemoveReaction;
/** @deprecated Renombrado a `ZRegisterAttachment` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZRegistrarAdjunto = ZRegisterAttachment;
/** @deprecated Renombrado a `ZListCanal` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZListarCanal = ZListCanal;
/** @deprecated Renombrado a `ZListAttachments` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZListarAdjuntos = ZListAttachments;
