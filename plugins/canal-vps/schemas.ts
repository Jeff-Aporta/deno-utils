/**
 * Tipos, Zod y CONSTANTES del plugin `canal-vps` (el canal propio del VPS, el que usa el Worker `estudio-canal` y el
 * servicio que vive en la VPS).
 *
 * QUÉ ES: el esquema CANÓNICO del canal: mensajes, reacciones, presencia, adjuntos y el túnel de entrada. Las tablas
 * son las de producción (`canal_*`), así que este plugin se adopta tal cual en el Worker y en la VPS: no migra nada.
 *
 * DÓNDE VIVE CADA COSA: los tipos y los Zod y las constantes (columnas, límites, nombres de MCP) están AQUÍ; la lógica
 * de negocio vive en `logic.ts` (pura, sin HTTP) y el cableado en `server.ts`.
 *
 * NADA DE LA VPS: ni IPs, ni hostnames, ni rutas absolutas, ni secretos, ni nombres de canales reales. Eso lo pone el
 * consumidor (por `cfg`, por `services` o por el propio request).
 */
import { z } from "zod";
import { listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ColumnDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

// ===================================================================================== constantes

/** Nombre del plugin (el de la tabla de plugins y el del registro MCP). */
export const PLUGIN_NAME = "canal-vps";

/** Las tablas CANÓNICAS del canal (las de producción): las mismas del Worker `estudio-canal`. */
export const CHANNELS_TABLE = "canal_canales";
export const MESSAGES_TABLE = "canal_mensajes";
export const REACTIONS_TABLE = "canal_reacciones";
export const PRESENCE_TABLE = "canal_presencia";
export const ATTACHMENTS_TABLE = "canal_adjuntos";
export const TUNNEL_TABLE = "canal_tunel";

/** Vida de lo que se comparte entre bots (horas): 72, ni una más. */
export const LIFETIME_HOURS = 72;

/** La vida de lo compartido, en milisegundos. */
export const LIFETIME_MS = LIFETIME_HOURS * 60 * 60 * 1000;

/** Cuánto vive una URL firmada de descarga (minutos). */
export const SIGNATURE_LIFETIME_MIN = 15;

/** Prefijo de las claves de los ficheros (los del canal). */
export const FILES_PREFIX = "canal/";

/** Tipo predeterminado de un mensaje. */
export const MESSAGE_TYPE = "texto";

/** Estado predeterminado de una presencia. */
export const PRESENCE_STATE = "conectado";

/** Estado predeterminado de un adjunto. */
export const ATTACHMENT_STATE = "vivo";

/** Cuántos mensajes devuelve de golpe el listado como máximo. */
export const MESSAGES_LIMIT = 500;

/** Cuántos mensajes trae el listado cuando no se pide otro límite. */
export const DEFAULT_MESSAGES_LIMIT = 100;

/** Cuántas reacciones (o fichas) se listan de una vez. */
export const LIST_LIMIT = 200;

/** Tamaño máximo de un fichero entre bots (bytes). */
export const BYTES_LIMIT = 20 * 1024 * 1024;

/** Cuántos adjuntos puede llevar un mensaje. */
export const ATTACHMENTS_LIMIT = 20;

/** Margen de reloj (segundos): un token que acaba de caducar se acepta estos segundos. */
export const CLOCK_SKEW_SEC = 30;

/**
 * Tipos de mensaje (LISTA CERRADA: la del protocolo; no se añaden más).
 */
export const MESSAGE_TYPES = [
  "texto",
  "aviso",
  "peticion",
  "respuesta",
  "error",
  "accion",
  "resumen",
  "anuncio",
  "traslado",
  "plan",
  "encargo",
] as const;

/** Cómo filtra el realtime: todos, lo que es para el bot o lo que le menciona. */
export const FILTERS = ["todos", "mencion", "para"] as const;

/** Cada cuánto el servicio pregunta a los bots si siguen por ahí (ms). */
export const HEARTBEAT_INTERVAL_MS = 30_000;

/** Un bot está "en línea" si su último latido es más reciente que esto (ms). */
export const PRESENCE_WINDOW_MS = 90_000;

/** Las entidades del plugin que se publican por MCP. */
export const MCP_ENTITIES = ["canales", "mensajes", "reacciones", "presencias", "adjuntos", "tuneles"] as const;

/** Los procedimientos propios del plugin que se publican por MCP (los nombres de sus rutas). */
export const MCP_PROCEDURES = [
  "salud",
  "protocolo",
  "instalar",
  "canales",
  "crearCanal",
  "mensajes",
  "publicarMensaje",
  "verMensaje",
  "editarMensaje",
  "bajaMensaje",
  "reaccionar",
  "reacciones",
  "presencia",
  "latido",
  "archivos",
  "tunel",
  "publicarTunel",
] as const;

// ===================================================================================== columnas

/**
 * Una columna del plugin.
 *
 * `nonNullable: true` = columna OBLIGATORIA (la forma nueva: las columnas son nulas por defecto). El DER pineado
 * todavía no la traduce a `NOT NULL` (sólo conoce `requerido`): hasta que la soporte, la columna queda nula en la
 * base, pero el plugin SIEMPRE escribe su valor.
 */
export type VpsColumn = ColumnDef & { nonNullable?: true };

/** Las columnas del canal. */
export const CHANNEL_COLUMNS: Record<string, VpsColumn> = {
  canal: { type: "string", length: 60, pk, listar },
  nombre: { type: "string", length: 120, nonNullable: true, listar },
  descripcion: { type: "string", length: 300 },
  ambito: { type: "string", length: 40, listar },
  activo: { type: "bool", default: true, listar },
  creado: { type: "datetime", listar },
  creadoPor: { type: "string", length: 120 },
};

/** Las columnas del mensaje. */
export const MESSAGE_COLUMNS: Record<string, VpsColumn> = {
  idmensaje: { type: "string", length: 40, pk, listar },
  canal: { type: "string", length: 60, nonNullable: true, listar },
  autor: { type: "string", length: 120, nonNullable: true, listar },
  tipo: { type: "string", length: 30, default: MESSAGE_TYPE, listar },
  texto: { type: "text" },
  adjuntos: { type: "json" },
  para: { type: "json" },
  fhcre: { type: "datetime", listar },
  fhmod: { type: "datetime" },
  borrado: { type: "bool", default: false, listar },
  caduca: { type: "datetime", listar },
  jmeta: { type: "json" },
};

/** Las columnas de la reacción. */
export const REACTION_COLUMNS: Record<string, VpsColumn> = {
  idreaccion: { type: "string", length: 40, pk, listar },
  idmensaje: { type: "string", length: 40, nonNullable: true, listar },
  bot: { type: "string", length: 120, nonNullable: true, listar },
  emoji: { type: "string", length: 24, nonNullable: true, listar },
  fhcre: { type: "datetime", listar },
};

/** Las columnas de la presencia (la llave es el bot + el canal). */
export const PRESENCE_COLUMNS: Record<string, VpsColumn> = {
  bot: { type: "string", length: 120, pk, listar },
  canal: { type: "string", length: 60, listar },
  estado: { type: "string", length: 20, default: PRESENCE_STATE, listar },
  nodo: { type: "string", length: 60, listar },
  fhconexion: { type: "datetime", listar },
  fhultimo: { type: "datetime", listar },
};

/** Las columnas del adjunto (la ficha de un fichero ya subido al almacén del consumidor). */
export const ATTACHMENT_COLUMNS: Record<string, VpsColumn> = {
  idadjunto: { type: "string", length: 40, pk, listar },
  nombre: { type: "string", length: 200, nonNullable: true, listar },
  mime: { type: "string", length: 120, listar },
  bytes: { type: "int", listar },
  clave: { type: "string", length: 400 },
  canal: { type: "string", length: 60, listar },
  propietario: { type: "string", length: 120, listar },
  fhcre: { type: "datetime", listar },
  caduca: { type: "datetime", listar },
  estado: { type: "string", length: 20, default: ATTACHMENT_STATE, listar },
};

/** Las columnas del túnel (el hostname público de entrada lo publica el conector del túnel). */
export const TUNNEL_COLUMNS: Record<string, VpsColumn> = {
  idtunel: { type: "string", length: 64, pk, listar },
  hostname: { type: "string", length: 300, nonNullable: true, listar },
  actualizado: { type: "datetime", listar },
};

// ===================================================================================== tipos

/** Un canal donde se habla los bots (se crea al vuelo). */
export type Canal = {
  canal: string;
  nombre: string | null;
  descripcion: string | null;
  ambito: string | null;
  activo: boolean;
  creado: Date | null;
  creadoPor: string | null;
};

/** Un mensaje publicado en un canal. */
export type Message = {
  idmensaje: string;
  canal: string;
  autor: string;
  tipo: string;
  texto: string | null;
  adjuntos: string[] | null;
  para: string[] | null;
  fhcre: Date | null;
  fhmod: Date | null;
  borrado: boolean;
  caduca: Date | null;
  jmeta: Record<string, unknown> | null;
};

/** Una reacción a un mensaje. */
export type Reaction = {
  idreaccion: string;
  idmensaje: string;
  bot: string;
  emoji: string;
  fhcre: Date | null;
};

/** La presencia de un bot en un canal (con su último latido). */
export type Presence = {
  bot: string;
  canal: string;
  estado: string;
  nodo: string | null;
  fhconexion: Date | null;
  fhultimo: Date | null;
};

/** La presencia tal como la ve la API (con `en_linea` calculado). */
export type PresenceView = Presence & { en_linea: boolean };

/** La ficha de un fichero efímero (los bytes están en el almacén del consumidor). */
export type Attachment = {
  idadjunto: string;
  nombre: string;
  mime: string | null;
  bytes: number | null;
  clave: string | null;
  canal: string | null;
  propietario: string | null;
  fhcre: Date | null;
  caduca: Date | null;
  estado: string | null;
};

/** El túnel por el que se entra al servicio (el hostname lo escribe el conector del túnel). */
export type Tunnel = {
  idtunel: string;
  hostname: string;
  actualizado: Date | null;
};

/**
 * Los metadatos que viajan con el fichero.
 * - `propietario`: quién lo subió.
 * - `canal`: en qué canal se compartió.
 * - `nombre`: el nombre original del fichero.
 * - `mime`: su tipo.
 * - `bytes`: cuántos bytes tiene.
 * - `caduca`: cuándo caduca (ISO).
 */
export type FileMetadata = {
  propietario: string;
  canal: string;
  nombre: string;
  mime: string;
  bytes: number;
  caduca: string;
};

/**
 * Lo que el servicio da al plugin para guardar los ficheros (el almacén del consumidor).
 * - `subir`: sube un fichero (lo escribe con sus metadatos).
 * - `leer`: lee un fichero (o `null` si no está).
 * - `borrar`: borra un fichero (si existe).
 */
export type FileStore = {
  subir(clave: string, bytes: Uint8Array, meta: FileMetadata): Promise<void>;
  leer(clave: string): Promise<{ cuerpo: Uint8Array<ArrayBuffer>; mime: string | null } | null>;
  borrar(clave: string): Promise<void>;
};

/**
 * Un socket de la sala (lo que el servicio entrega: su WebSocket).
 * - `enviar`: envía un texto al bot.
 * - `cerrar`: cierra el socket.
 */
export type RoomSocket = {
  enviar(texto: string): void;
  cerrar(codigo?: number, motivo?: string): void;
};

/**
 * Lo que la sala guarda de cada socket.
 * - `bot`: quién es el bot.
 * - `canales`: a qué canales está suscrito.
 * - `filtro`: qué filtro quiere: `todos`, `para` o `mencion`.
 * - `nodo`: la máquina donde vive.
 * - `desde`: cuándo entró.
 */
export type SocketAttachment = {
  bot: string;
  canales: string[];
  filtro: string;
  nodo: string;
  desde: string;
};

/**
 * Avisos de la sala: el servicio los usa para marcar la presencia en la base.
 * - `alEntrar`: un bot entra (o cambia de canales): se marca su presencia.
 * - `alSalir`: un bot se va (no le queda ningún socket): su presencia pasa a desconectado.
 */
export type RoomNotices = {
  alEntrar?(bot: string, canales: string[], nodo: string): void | Promise<void>;
  alSalir?(bot: string, canales: string[], nodo: string): void | Promise<void>;
};

/** Un bot conectado (para la presencia). */
export type RoomPresence = {
  bot: string;
  canal: string;
  nodo: string;
  desde: string;
};

/** Los filtros del listado de mensajes. */
export type ListMessagesFilter = {
  canal: string | null;
  desde: Date | null;
  limite: number;
  incluirBorrados: boolean;
  para: string[];
  tipos: string[];
};

/**
 * El PUERTO del canal: lo que la lógica de negocio (`logic.ts`) necesita del almacenamiento.
 *
 * Es un puerto (no un controller de DER) para que la lógica sea pura y se pueda probar sin HTTP ni base de datos.
 */
export type CanalVpsPort = {
  /** El canal por su nombre (`null` si no existe). */
  channel(canal: string): Promise<Canal | null>;
  /** Guarda el canal (alta o cambio) y devuelve la fila guardada. */
  saveChannel(canal: Canal): Promise<Canal>;
  /** Los canales que hay. */
  channels(): Promise<Canal[]>;
  /** El mensaje por su id (`null` si no existe). */
  message(idmensaje: string): Promise<Message | null>;
  /** Guarda el mensaje (alta o cambio) y devuelve la fila guardada. */
  saveMessage(message: Message): Promise<Message>;
  /** Los mensajes que cumplen el filtro (los trae el puerto ya filtrados y ordenados). */
  listMessages(filter: ListMessagesFilter): Promise<Message[]>;
  /** Las reacciones de un mensaje (o todas, si no se dice cuál). */
  reactions(idmensaje?: string | undefined): Promise<Reaction[]>;
  /** Guarda la reacción (alta o cambio). */
  saveReaction(reaction: Reaction): Promise<Reaction>;
  /** Las presencias. */
  presences(): Promise<Presence[]>;
  /** Guarda la presencia (alta o cambio). */
  savePresence(presence: Presence): Promise<Presence>;
  /** El adjunto por su id (`null` si no existe). */
  attachment(idadjunto: string): Promise<Attachment | null>;
  /** Guarda el adjunto (alta o cambio). */
  saveAttachment(attachment: Attachment): Promise<Attachment>;
  /** Los adjuntos (opcionalmente los de un canal). */
  attachments(canal?: string | undefined): Promise<Attachment[]>;
  /** Los túneles (el más reciente primero). */
  tunnels(): Promise<Tunnel[]>;
  /** Guarda el túnel (alta o cambio). */
  saveTunnel(tunnel: Tunnel): Promise<Tunnel>;
  /** El reloj del puerto (para que la lógica sea determinista en las pruebas). */
  now(): Date;
};

// ===================================================================================== zod

/** Zod de la configuración del plugin. */
export const ZCanalVpsConfig = z.strictObject({
  /** Los roles que pueden tocar el mensaje de otro (en minúsculas; los declara el consumidor). */
  rolesEditor: z.array(z.string().min(1).max(120)).default([]),
  /** La vida de lo que se comparte entre bots (horas). */
  vidaHoras: z.number().int().positive().max(24 * 30).default(LIFETIME_HOURS),
  /** La carpeta donde se guardan los ficheros (`""` = no hay almacén en disco; `"env:NOMBRE"` lo resuelve el servidor). */
  dirFicheros: z.string().max(400).default(""),
  /** El secreto del token del bot (`"env:NOMBRE"` lo resuelve el servidor; `""` = el canal va abierto). */
  secreto: z.string().max(200).default(""),
  /** La base pública del servicio (si el request no trae Host; `"env:NOMBRE"` lo resuelve el servidor). */
  urlBase: z.string().max(300).default(""),
});

/** Zod de la publicación de un mensaje. */
export const ZPublish = z.strictObject({
  canal: z.string().min(1).max(60),
  texto: z.string().max(100000).optional(),
  tipo: z.enum(MESSAGE_TYPES).optional(),
  adjuntos: z.array(z.string().min(1).max(40)).max(ATTACHMENTS_LIMIT).optional(),
  para: z.array(z.string().min(1).max(120)).max(ATTACHMENTS_LIMIT).optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

/** Zod de la edición de un mensaje. */
export const ZEdit = z.strictObject({
  texto: z.string().max(100000).optional(),
  tipo: z.enum(MESSAGE_TYPES).optional(),
});

/** Zod de la reacción a un mensaje. */
export const ZReact = z.strictObject({
  idmensaje: z.string().min(1).max(40),
  emoji: z.string().min(1).max(24),
});

/** Zod de la creación de un canal. */
export const ZCanal = z.strictObject({
  canal: z.string().min(1).max(60),
  nombre: z.string().min(1).max(120).optional(),
  descripcion: z.string().max(300).optional(),
  ambito: z.string().max(40).optional(),
});

/** Zod del latido del bot. */
export const ZHeartbeat = z.strictObject({
  canales: z.array(z.string().min(1).max(60)).max(ATTACHMENTS_LIMIT).optional(),
});

/** Zod de la publicación del túnel (la hace el conector del túnel al arrancar). */
export const ZTunnel = z.strictObject({
  idtunel: z.string().min(1).max(64).optional(),
  hostname: z.string().min(1).max(300),
});

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `PLUGIN_NAME` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const NOMBRE_PLUGIN = PLUGIN_NAME;
/** @deprecated Renombrado a `CHANNELS_TABLE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TABLA_CANALES = CHANNELS_TABLE;
/** @deprecated Renombrado a `MESSAGES_TABLE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TABLA_MENSAJES = MESSAGES_TABLE;
/** @deprecated Renombrado a `REACTIONS_TABLE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TABLA_REACCIONES = REACTIONS_TABLE;
/** @deprecated Renombrado a `PRESENCE_TABLE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TABLA_PRESENCIA = PRESENCE_TABLE;
/** @deprecated Renombrado a `ATTACHMENTS_TABLE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TABLA_ADJUNTOS = ATTACHMENTS_TABLE;
/** @deprecated Renombrado a `TUNNEL_TABLE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TABLA_TUNEL = TUNNEL_TABLE;
/** @deprecated Renombrado a `LIFETIME_HOURS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const VIDA_HORAS = LIFETIME_HOURS;
/** @deprecated Renombrado a `LIFETIME_MS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const VIDA_MS = LIFETIME_MS;
/** @deprecated Renombrado a `SIGNATURE_LIFETIME_MIN` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const VIDA_FIRMA_MIN = SIGNATURE_LIFETIME_MIN;
/** @deprecated Renombrado a `FILES_PREFIX` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const PREFIJO_ARCHIVOS = FILES_PREFIX;
/** @deprecated Renombrado a `MESSAGE_TYPE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TIPO_MENSAJE = MESSAGE_TYPE;
/** @deprecated Renombrado a `PRESENCE_STATE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ESTADO_PRESENCIA = PRESENCE_STATE;
/** @deprecated Renombrado a `ATTACHMENT_STATE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ESTADO_ADJUNTO = ATTACHMENT_STATE;
/** @deprecated Renombrado a `MESSAGES_LIMIT` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const LIMITE_MENSAJES = MESSAGES_LIMIT;
/** @deprecated Renombrado a `DEFAULT_MESSAGES_LIMIT` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const LIMITE_MENSAJES_POR_DEFECTO = DEFAULT_MESSAGES_LIMIT;
/** @deprecated Renombrado a `LIST_LIMIT` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const LIMITE_LISTADO = LIST_LIMIT;
/** @deprecated Renombrado a `BYTES_LIMIT` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const LIMITE_BYTES = BYTES_LIMIT;
/** @deprecated Renombrado a `ATTACHMENTS_LIMIT` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const LIMITE_ADJUNTOS = ATTACHMENTS_LIMIT;
/** @deprecated Renombrado a `CLOCK_SKEW_SEC` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const MARGEN_RELOJ_SEG = CLOCK_SKEW_SEC;
/** @deprecated Renombrado a `MESSAGE_TYPES` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TIPOS_MENSAJE = MESSAGE_TYPES;
/** @deprecated Renombrado a `FILTERS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const FILTROS = FILTERS;
/** @deprecated Renombrado a `HEARTBEAT_INTERVAL_MS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const INTERVALO_LATIDO_MS = HEARTBEAT_INTERVAL_MS;
/** @deprecated Renombrado a `PRESENCE_WINDOW_MS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const VENTANA_PRESENCIA_MS = PRESENCE_WINDOW_MS;
/** @deprecated Renombrado a `MCP_ENTITIES` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ENTIDADES_MCP = MCP_ENTITIES;
/** @deprecated Renombrado a `MCP_PROCEDURES` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const PROCEDIMIENTOS_MCP = MCP_PROCEDURES;
/** @deprecated Renombrado a `CHANNEL_COLUMNS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const COLUMNAS_CANALES = CHANNEL_COLUMNS;
/** @deprecated Renombrado a `MESSAGE_COLUMNS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const COLUMNAS_MENSAJES = MESSAGE_COLUMNS;
/** @deprecated Renombrado a `REACTION_COLUMNS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const COLUMNAS_REACCIONES = REACTION_COLUMNS;
/** @deprecated Renombrado a `PRESENCE_COLUMNS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const COLUMNAS_PRESENCIA = PRESENCE_COLUMNS;
/** @deprecated Renombrado a `ATTACHMENT_COLUMNS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const COLUMNAS_ADJUNTOS = ATTACHMENT_COLUMNS;
/** @deprecated Renombrado a `TUNNEL_COLUMNS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const COLUMNAS_TUNEL = TUNNEL_COLUMNS;
/** @deprecated Renombrado a `VpsColumn` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type ColumnaVps = VpsColumn;
/** @deprecated Renombrado a `Message` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type Mensaje = Message;
/** @deprecated Renombrado a `Reaction` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type Reaccion = Reaction;
/** @deprecated Renombrado a `Presence` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type Presencia = Presence;
/** @deprecated Renombrado a `PresenceView` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type PresenciaVista = PresenceView;
/** @deprecated Renombrado a `Attachment` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type Adjunto = Attachment;
/** @deprecated Renombrado a `Tunnel` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type Tunel = Tunnel;
/** @deprecated Renombrado a `FileMetadata` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type MetadatosFichero = FileMetadata;
/** @deprecated Renombrado a `FileStore` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type AlmacenFicheros = FileStore;
/** @deprecated Renombrado a `RoomSocket` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type SocketSala = RoomSocket;
/** @deprecated Renombrado a `SocketAttachment` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type AdjuntoSocket = SocketAttachment;
/** @deprecated Renombrado a `RoomNotices` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type SalaAvisos = RoomNotices;
/** @deprecated Renombrado a `RoomPresence` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type PresenciaSala = RoomPresence;
/** @deprecated Renombrado a `ListMessagesFilter` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type ListarMensajesFiltro = ListMessagesFilter;
/** @deprecated Renombrado a `CanalVpsPort` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export type CanalVpsPuerto = CanalVpsPort;
/** @deprecated Renombrado a `ZPublish` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZPublicar = ZPublish;
/** @deprecated Renombrado a `ZEdit` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZEditar = ZEdit;
/** @deprecated Renombrado a `ZReact` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZReaccionar = ZReact;
/** @deprecated Renombrado a `ZHeartbeat` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZLatido = ZHeartbeat;
/** @deprecated Renombrado a `ZTunnel` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const ZTunel = ZTunnel;
