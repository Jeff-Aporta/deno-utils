/**
 * Tipos, Zod y CONSTANTES del plugin `canal-vps` (el canal propio del VPS, el que usa el Worker `estudio-canal` y el
 * servicio que vive en el VPS).
 *
 * QUÉ ES: el esquema CANÓNICO del canal: mensajes, reacciones, presencia, adjuntos y el túnel de entrada. Las tablas
 * son las de producción (`canal_*`), así que este plugin se adopta tal cual en el Worker y en el VPS: no migra nada.
 *
 * DÓNDE VIVE CADA COSA: los tipos y los Zod y las constantes (columnas, límites, nombres de MCP) están AQUÍ; la lógica
 * de negocio vive en `lu.ts` (pura, sin HTTP) y el cableado en `server.ts`.
 *
 * NADA DE LA VPS: ni IPs, ni hostnames, ni rutas absolutas, ni secretos, ni nombres de canales reales. Eso lo pone el
 * consumidor (por `cfg`, por `services` o por el propio request).
 */
import { z } from "zod";
import { listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ColumnDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

// ===================================================================================== constantes

/** Nombre del plugin (el de la tabla de plugins y el del registro MCP). */
export const NOMBRE_PLUGIN = "canal-vps";

/** Las tablas CANÓNICAS del canal (las de producción): las mismas del Worker `estudio-canal`. */
export const TABLA_CANALES = "canal_canales";
export const TABLA_MENSAJES = "canal_mensajes";
export const TABLA_REACCIONES = "canal_reacciones";
export const TABLA_PRESENCIA = "canal_presencia";
export const TABLA_ADJUNTOS = "canal_adjuntos";
export const TABLA_TUNEL = "canal_tunel";

/** Vida de lo que se comparte entre bots (horas): 72, ni una más. */
export const VIDA_HORAS = 72;

/** La vida de lo compartido, en milisegundos. */
export const VIDA_MS = VIDA_HORAS * 60 * 60 * 1000;

/** Cuánto vive una URL firmada de descarga (minutos). */
export const VIDA_FIRMA_MIN = 15;

/** Prefijo de las claves de los ficheros (los del canal). */
export const PREFIJO_ARCHIVOS = "canal/";

/** Tipo predeterminado de un mensaje. */
export const TIPO_MENSAJE = "texto";

/** Estado predeterminado de una presencia. */
export const ESTADO_PRESENCIA = "conectado";

/** Estado predeterminado de un adjunto. */
export const ESTADO_ADJUNTO = "vivo";

/** Cuántos mensajes devuelve de golpe el listado como máximo. */
export const LIMITE_MENSAJES = 500;

/** Cuántos mensajes trae el listado cuando no se pide otro límite. */
export const LIMITE_MENSAJES_POR_DEFECTO = 100;

/** Cuántas reacciones (o fichas) se listan de una vez. */
export const LIMITE_LISTADO = 200;

/** Tamaño máximo de un fichero entre bots (bytes). */
export const LIMITE_BYTES = 20 * 1024 * 1024;

/** Cuántos adjuntos puede llevar un mensaje. */
export const LIMITE_ADJUNTOS = 20;

/** Margen de reloj (segundos): un token que acaba de caducar se acepta estos segundos. */
export const MARGEN_RELOJ_SEG = 30;

/**
 * Tipos de mensaje (LISTA CERRADA: la del protocolo; no se añaden más).
 */
export const TIPOS_MENSAJE = [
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
export const FILTROS = ["todos", "mencion", "para"] as const;

/** Cada cuánto el servicio pregunta a los bots si siguen por ahí (ms). */
export const INTERVALO_LATIDO_MS = 30_000;

/** Un bot está "en línea" si su último latido es más reciente que esto (ms). */
export const VENTANA_PRESENCIA_MS = 90_000;

/** Las entidades del plugin que se publican por MCP. */
export const ENTIDADES_MCP = ["canales", "mensajes", "reacciones", "presencias", "adjuntos", "tuneles"] as const;

/** Los procedimientos propios del plugin que se publican por MCP (los nombres de sus rutas). */
export const PROCEDIMIENTOS_MCP = [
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
export type ColumnaVps = ColumnDef & { nonNullable?: true };

/**
 * Una fila del POJO (el `toJSON()` del controller).
 *
 * Los valores son `unknown` a propósito: cada lector (ver `server.ts`) los estrecha con su propio tipo.
 */
export type Fila = Record<string, unknown>;

/** Las columnas del canal. */
export const COLUMNAS_CANALES: Record<string, ColumnaVps> = {
  canal: { type: "string", length: 60, pk, listar },
  nombre: { type: "string", length: 120, nonNullable: true, listar },
  descripcion: { type: "string", length: 300 },
  ambito: { type: "string", length: 40, listar },
  activo: { type: "bool", default: true, listar },
  creado: { type: "datetime", listar },
  creadoPor: { type: "string", length: 120 },
};

/** Las columnas del mensaje. */
export const COLUMNAS_MENSAJES: Record<string, ColumnaVps> = {
  idmensaje: { type: "string", length: 40, pk, listar },
  canal: { type: "string", length: 60, nonNullable: true, listar },
  autor: { type: "string", length: 120, nonNullable: true, listar },
  tipo: { type: "string", length: 30, default: TIPO_MENSAJE, listar },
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
export const COLUMNAS_REACCIONES: Record<string, ColumnaVps> = {
  idreaccion: { type: "string", length: 40, pk, listar },
  idmensaje: { type: "string", length: 40, nonNullable: true, listar },
  bot: { type: "string", length: 120, nonNullable: true, listar },
  emoji: { type: "string", length: 24, nonNullable: true, listar },
  fhcre: { type: "datetime", listar },
};

/** Las columnas de la presencia (la llave es el bot + el canal). */
export const COLUMNAS_PRESENCIA: Record<string, ColumnaVps> = {
  bot: { type: "string", length: 120, pk, listar },
  canal: { type: "string", length: 60, pk, listar },
  estado: { type: "string", length: 20, default: ESTADO_PRESENCIA, listar },
  nodo: { type: "string", length: 60, listar },
  fhconexion: { type: "datetime", listar },
  fhultimo: { type: "datetime", listar },
};

/** Las columnas del adjunto (la ficha de un fichero ya subido al almacén del consumidor). */
export const COLUMNAS_ADJUNTOS: Record<string, ColumnaVps> = {
  idadjunto: { type: "string", length: 40, pk, listar },
  nombre: { type: "string", length: 200, nonNullable: true, listar },
  mime: { type: "string", length: 120, listar },
  bytes: { type: "int", listar },
  clave: { type: "string", length: 400 },
  canal: { type: "string", length: 60, listar },
  propietario: { type: "string", length: 120, listar },
  fhcre: { type: "datetime", listar },
  caduca: { type: "datetime", listar },
  estado: { type: "string", length: 20, default: ESTADO_ADJUNTO, listar },
};

/** Las columnas del túnel (el hostname público de entrada lo publica el conector del túnel). */
export const COLUMNAS_TUNEL: Record<string, ColumnaVps> = {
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
export type Mensaje = {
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
export type Reaccion = {
  idreaccion: string;
  idmensaje: string;
  bot: string;
  emoji: string;
  fhcre: Date | null;
};

/** La presencia de un bot en un canal (con su último latido). */
export type Presencia = {
  bot: string;
  canal: string;
  estado: string;
  nodo: string | null;
  fhconexion: Date | null;
  fhultimo: Date | null;
};

/** La presencia tal como la ve la API (con `en_linea` calculado). */
export type PresenciaVista = Presencia & { en_linea: boolean };

/** La ficha de un fichero efímero (los bytes están en el almacén del consumidor). */
export type Adjunto = {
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
export type Tunel = {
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
export type MetadatosFichero = {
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
export type AlmacenFicheros = {
  subir(clave: string, bytes: Uint8Array, meta: MetadatosFichero): Promise<void>;
  leer(clave: string): Promise<{ cuerpo: Uint8Array<ArrayBuffer>; mime: string | null } | null>;
  borrar(clave: string): Promise<void>;
};

/**
 * Un socket de la sala (lo que el servicio entrega: su WebSocket).
 * - `enviar`: envía un texto al bot.
 * - `cerrar`: cierra el socket.
 */
export type SocketSala = {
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
export type AdjuntoSocket = {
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
export type SalaAvisos = {
  alEntrar?(bot: string, canales: string[], nodo: string): void | Promise<void>;
  alSalir?(bot: string, canales: string[], nodo: string): void | Promise<void>;
};

/** Un bot conectado (para la presencia). */
export type PresenciaSala = {
  bot: string;
  canal: string;
  nodo: string;
  desde: string;
};

/** Los filtros del listado de mensajes. */
export type ListarMensajesFiltro = {
  canal: string | null;
  desde: Date | null;
  limite: number;
  incluirBorrados: boolean;
  para: string[];
  tipos: string[];
};

/**
 * El PUERTO del canal: lo que la lógica de negocio (`lu.ts`) necesita del almacenamiento.
 *
 * Es un puerto (no un controller de DER) para que la lógica sea pura y se pueda probar sin HTTP ni base de datos.
 */
export type CanalVpsPuerto = {
  /** El canal por su nombre (`null` si no existe). */
  canal(canal: string): Promise<Canal | null>;
  /** Guarda el canal (alta o cambio) y devuelve la fila guardada. */
  guardarCanal(canal: Canal): Promise<Canal>;
  /** Los canales que hay. */
  canales(): Promise<Canal[]>;
  /** El mensaje por su id (`null` si no existe). */
  mensaje(idmensaje: string): Promise<Mensaje | null>;
  /** Guarda el mensaje (alta o cambio) y devuelve la fila guardada. */
  guardarMensaje(mensaje: Mensaje): Promise<Mensaje>;
  /** Los mensajes que cumplen el filtro (los trae el puerto ya filtrados y ordenados). */
  listarMensajes(filtro: ListarMensajesFiltro): Promise<Mensaje[]>;
  /** Las reacciones de un mensaje (o todas, si no se dice cuál). */
  reacciones(idmensaje?: string | undefined): Promise<Reaccion[]>;
  /** Guarda la reacción (alta o cambio). */
  guardarReaccion(reaccion: Reaccion): Promise<Reaccion>;
  /** Las presencias. */
  presencias(): Promise<Presencia[]>;
  /** Guarda la presencia (alta o cambio). */
  guardarPresencia(presencia: Presencia): Promise<Presencia>;
  /** El adjunto por su id (`null` si no existe). */
  adjunto(idadjunto: string): Promise<Adjunto | null>;
  /** Guarda el adjunto y devuelve la fila guardada. */
  guardarAdjunto(adjunto: Adjunto): Promise<Adjunto>;
  /** Los adjuntos (opcionalmente los de un canal). */
  adjuntos(canal?: string | undefined): Promise<Adjunto[]>;
  /** Los túneles (el más reciente primero). */
  tuneles(): Promise<Tunel[]>;
  /** Guarda el túnel (alta o cambio). */
  guardarTunel(tunel: Tunel): Promise<Tunel>;
  /** El reloj del puerto (para que la lógica sea determinista en las pruebas). */
  ahora(): Date;
};

// ===================================================================================== zod

/** Zod de la configuración del plugin. */
export const ZCanalVpsConfig = z.strictObject({
  /** Los roles que pueden tocar el mensaje de otro (en minúsculas; los declara el consumidor). */
  rolesEditor: z.array(z.string().min(1).max(120)).default([]),
  /** La vida de lo que se comparte entre bots (horas). */
  vidaHoras: z.number().int().positive().max(24 * 30).default(VIDA_HORAS),
  /** La carpeta donde se guardan los ficheros (`""` = no hay almacén en disco; `"env:NOMBRE"` lo resuelve el servidor). */
  dirFicheros: z.string().max(400).default(""),
  /** El secreto del token del bot (`"env:NOMBRE"` lo resuelve el servidor; `""` = el canal va abierto). */
  secreto: z.string().max(200).default(""),
  /** La base pública del servicio (si el request no trae Host; `"env:NOMBRE"` lo resuelve el servidor). */
  urlBase: z.string().max(300).default(""),
});

/** Zod de la publicación de un mensaje. */
export const ZPublicar = z.strictObject({
  canal: z.string().min(1).max(60),
  texto: z.string().max(100000).optional(),
  tipo: z.enum(TIPOS_MENSAJE).optional(),
  adjuntos: z.array(z.string().min(1).max(40)).max(LIMITE_ADJUNTOS).optional(),
  para: z.array(z.string().min(1).max(120)).max(LIMITE_ADJUNTOS).optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

/** Zod de la edición de un mensaje. */
export const ZEditar = z.strictObject({
  texto: z.string().max(100000).optional(),
  tipo: z.enum(TIPOS_MENSAJE).optional(),
});

/** Zod de la reacción a un mensaje. */
export const ZReaccionar = z.strictObject({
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
export const ZLatido = z.strictObject({
  canales: z.array(z.string().min(1).max(60)).max(LIMITE_ADJUNTOS).optional(),
});

/** Zod de la publicación del túnel (la hace el conector del túnel al arrancar). */
export const ZTunel = z.strictObject({
  idtunel: z.string().min(1).max(64).optional(),
  hostname: z.string().min(1).max(300),
});
