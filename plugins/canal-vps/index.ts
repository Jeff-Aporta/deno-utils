/**
 * Plugin `canal-vps`: el JSON del canal propio (el esquema CANÓNICO del canal: las tablas `canal_*` que usa el Worker
 * `estudio-canal` y el servicio que vive en la VPS).
 *
 * QUÉ ES: el canal por el que los bots publican mensajes, los editan, los dan de baja, reaccionan a ellos, suben
 * ficheros efímeros y se declaran presentes. Las entidades son `canal.canal`, `canal.mensaje`, `canal.reaccion`,
 * `canal.presencia`, `canal.adjunto` y `canal.tunel`; las rutas son las del PROTOCOLO (las mismas que usaban los
 * bots), así que el CRUD genérico queda cerrado (`exposed: false`).
 *
 * DÓNDE VIVE CADA COSA: los tipos, los Zod y las constantes están en `schemas.ts`; la lógica de negocio pura, en
 * `logic.ts`; el cableado del servidor, en `server.ts`; el catálogo del protocolo, en `protocol.ts`; la sala de tiempo
 * real, en `realtime.ts`; y las claves y firmas de los ficheros, en `store.ts`.
 *
 * LAS RUTAS: las de español son las que usan los bots hoy; las de inglés son su ALIAS (doble ruta, dos olas: el
 * plan de idioma del 11-dic-2026 las retira en su ola de limpieza). Los NOMBRES de las rutas (y de los procedimientos
 * MCP) no se renombran: son el contrato con el loader de DER y con las herramientas MCP.
 *
 * NADA DE LA VPS: ni IPs, ni hostnames, ni rutas absolutas, ni secretos, ni nombres de canales reales. Eso lo pone el
 * consumidor (por `cfg`, por `services` o por el propio request).
 */
import { administrable } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { McpPluginDef, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import {
  ATTACHMENT_COLUMNS,
  ATTACHMENTS_TABLE,
  CHANNEL_COLUMNS,
  CHANNELS_TABLE,
  MCP_ENTITIES,
  MCP_PROCEDURES,
  MESSAGE_COLUMNS,
  MESSAGES_TABLE,
  PRESENCE_COLUMNS,
  PRESENCE_TABLE,
  REACTION_COLUMNS,
  REACTIONS_TABLE,
  TUNNEL_COLUMNS,
  TUNNEL_TABLE,
} from "./schemas.ts";

export * from "./schemas.ts";
export * from "./store.ts";
export * from "./realtime.ts";
export { DEFAULT_CHANNEL, expiresFrom, EXPIRY_NOTICE, PROTOCOL_VERSION, protocolCatalog, SERVICE } from "./protocol.ts";

/** La puerta de las entidades del canal: las rutas las define el protocolo (no el CRUD genérico). */
const base = { exposed: false, administrable } as const;

/** El JSON del canal propio: el esquema canónico (las tablas `canal_*`) y las rutas del protocolo. */
export const canalVpsPlugin: PluginDef = {
  name: "canal-vps",
  entities: {
    canales: {
      name: "canal.canal",
      singular: "canal",
      plural: "canales",
      table: CHANNELS_TABLE,
      ...base,
      schema: { columns: CHANNEL_COLUMNS },
    },
    mensajes: {
      name: "canal.mensaje",
      singular: "mensaje",
      plural: "mensajes",
      table: MESSAGES_TABLE,
      ...base,
      schema: { columns: MESSAGE_COLUMNS },
    },
    reacciones: {
      name: "canal.reaccion",
      singular: "reaccion",
      plural: "reacciones",
      table: REACTIONS_TABLE,
      ...base,
      schema: { columns: REACTION_COLUMNS },
    },
    presencias: {
      name: "canal.presencia",
      singular: "presencia",
      plural: "presencias",
      table: PRESENCE_TABLE,
      ...base,
      schema: { columns: PRESENCE_COLUMNS },
    },
    adjuntos: {
      name: "canal.adjunto",
      singular: "adjunto",
      plural: "adjuntos",
      table: ATTACHMENTS_TABLE,
      ...base,
      schema: { columns: ATTACHMENT_COLUMNS },
    },
    tuneles: {
      name: "canal.tunel",
      singular: "tunel",
      plural: "tuneles",
      table: TUNNEL_TABLE,
      ...base,
      schema: { columns: TUNNEL_COLUMNS },
    },
  },
  irregularPaths: {
    salud: { method: "GET", path: "salud", security: "public" },
    health: { method: "GET", path: "health", security: "public" },
    protocolo: { method: "GET", path: "protocolo", security: "public" },
    protocol: { method: "GET", path: "protocol", security: "public" },
    instalar: { method: "POST", path: "instalar", security: "protected" },
    install: { method: "POST", path: "install", security: "protected" },
    canales: { method: "GET", path: "canales", security: "protected" },
    channels: { method: "GET", path: "channels", security: "protected" },
    crearCanal: { method: "POST", path: "canales", security: "protected" },
    createChannel: { method: "POST", path: "channels", security: "protected" },
    mensajes: { method: "GET", path: "mensajes", security: "protected" },
    messages: { method: "GET", path: "messages", security: "protected" },
    publicarMensaje: { method: "POST", path: "mensajes", security: "protected" },
    publishMessage: { method: "POST", path: "messages", security: "protected" },
    verMensaje: { method: "GET", path: "mensajes/{idmensaje}", security: "protected" },
    getMessage: { method: "GET", path: "messages/{idmensaje}", security: "protected" },
    editarMensaje: { method: "PATCH", path: "mensajes/{idmensaje}", security: "protected" },
    editMessage: { method: "PATCH", path: "messages/{idmensaje}", security: "protected" },
    bajaMensaje: { method: "DELETE", path: "mensajes/{idmensaje}", security: "protected" },
    removeMessage: { method: "DELETE", path: "messages/{idmensaje}", security: "protected" },
    reaccionar: { method: "POST", path: "reacciones", security: "protected" },
    react: { method: "POST", path: "reactions", security: "protected" },
    reacciones: { method: "GET", path: "reacciones", security: "protected" },
    reactions: { method: "GET", path: "reactions", security: "protected" },
    presencia: { method: "GET", path: "presencia", security: "protected" },
    presence: { method: "GET", path: "presence", security: "protected" },
    latido: { method: "POST", path: "presencia/latido", security: "protected" },
    heartbeat: { method: "POST", path: "presence/heartbeat", security: "protected" },
    subirArchivo: { method: "POST", path: "archivos", security: "protected" },
    uploadFile: { method: "POST", path: "files", security: "protected" },
    archivos: { method: "GET", path: "archivos", security: "protected" },
    files: { method: "GET", path: "files", security: "protected" },
    descargarArchivo: { method: "GET", path: "archivos/{idadjunto}", security: "protected" },
    downloadFile: { method: "GET", path: "files/{idadjunto}", security: "protected" },
    firmaArchivo: { method: "GET", path: "archivos/{idadjunto}/firma", security: "protected" },
    signFile: { method: "GET", path: "files/{idadjunto}/signature", security: "protected" },
    descargarFirmado: { method: "GET", path: "archivos/{idadjunto}/descarga", security: "public" },
    downloadSigned: { method: "GET", path: "files/{idadjunto}/download", security: "public" },
    tunel: { method: "GET", path: "tunel", security: "protected" },
    tunnel: { method: "GET", path: "tunnel", security: "protected" },
    publicarTunel: { method: "POST", path: "tunel", security: "protected" },
    publishTunnel: { method: "POST", path: "tunnel", security: "protected" },
  },
};

/** El alias corto del plugin: `canalVps` es `canalVpsPlugin` (el JSON de este plugin). */
export const canalVps = canalVpsPlugin;

/**
 * Lo que el plugin publica por MCP: sus seis entidades y sus procedimientos (los nombres de sus rutas).
 *
 * El consumidor lo activa montando el plugin `mcp` de DER con `plugins: { "canal-vps": true }`.
 */
export const mcp: McpPluginDef = { entidades: [...MCP_ENTITIES], procedimientos: [...MCP_PROCEDURES] };
