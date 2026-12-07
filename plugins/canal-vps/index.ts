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
 * `lu.ts`; el cableado del servidor, en `server.ts`; el catálogo del protocolo, en `protocolo.ts`; la sala de tiempo
 * real, en `realtime.ts`; y las claves y firmas de los ficheros, en `almacen.ts`.
 *
 * NADA DE LA VPS: ni IPs, ni hostnames, ni rutas absolutas, ni secretos, ni nombres de canales reales. Eso lo pone el
 * consumidor (por `cfg`, por `services` o por el propio request).
 */
import { administrable } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { McpPluginDef, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import {
  COLUMNAS_ADJUNTOS,
  COLUMNAS_CANALES,
  COLUMNAS_MENSAJES,
  COLUMNAS_PRESENCIA,
  COLUMNAS_REACCIONES,
  COLUMNAS_TUNEL,
  ENTIDADES_MCP,
  PROCEDIMIENTOS_MCP,
  TABLA_ADJUNTOS,
  TABLA_CANALES,
  TABLA_MENSAJES,
  TABLA_PRESENCIA,
  TABLA_REACCIONES,
  TABLA_TUNEL,
} from "./schemas.ts";

export * from "./schemas.ts";
export * from "./almacen.ts";
export * from "./realtime.ts";
export { AVISO_CADUCIDAD, caducaDesde, CANAL_GENERAL, catalogoProtocolo, SERVICIO, VERSION_PROTOCOLO } from "./protocolo.ts";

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
      table: TABLA_CANALES,
      ...base,
      schema: { columns: COLUMNAS_CANALES },
    },
    mensajes: {
      name: "canal.mensaje",
      singular: "mensaje",
      plural: "mensajes",
      table: TABLA_MENSAJES,
      ...base,
      schema: { columns: COLUMNAS_MENSAJES },
    },
    reacciones: {
      name: "canal.reaccion",
      singular: "reaccion",
      plural: "reacciones",
      table: TABLA_REACCIONES,
      ...base,
      schema: { columns: COLUMNAS_REACCIONES },
    },
    presencias: {
      name: "canal.presencia",
      singular: "presencia",
      plural: "presencias",
      table: TABLA_PRESENCIA,
      ...base,
      schema: { columns: COLUMNAS_PRESENCIA },
    },
    adjuntos: {
      name: "canal.adjunto",
      singular: "adjunto",
      plural: "adjuntos",
      table: TABLA_ADJUNTOS,
      ...base,
      schema: { columns: COLUMNAS_ADJUNTOS },
    },
    tuneles: {
      name: "canal.tunel",
      singular: "tunel",
      plural: "tuneles",
      table: TABLA_TUNEL,
      ...base,
      schema: { columns: COLUMNAS_TUNEL },
    },
  },
  irregularPaths: {
    salud: { method: "GET", path: "salud", security: "public" },
    protocolo: { method: "GET", path: "protocolo", security: "public" },
    instalar: { method: "POST", path: "instalar", security: "protected" },
    canales: { method: "GET", path: "canales", security: "protected" },
    crearCanal: { method: "POST", path: "canales", security: "protected" },
    mensajes: { method: "GET", path: "mensajes", security: "protected" },
    publicarMensaje: { method: "POST", path: "mensajes", security: "protected" },
    verMensaje: { method: "GET", path: "mensajes/{idmensaje}", security: "protected" },
    editarMensaje: { method: "PATCH", path: "mensajes/{idmensaje}", security: "protected" },
    bajaMensaje: { method: "DELETE", path: "mensajes/{idmensaje}", security: "protected" },
    reaccionar: { method: "POST", path: "reacciones", security: "protected" },
    reacciones: { method: "GET", path: "reacciones", security: "protected" },
    presencia: { method: "GET", path: "presencia", security: "protected" },
    latido: { method: "POST", path: "presencia/latido", security: "protected" },
    subirArchivo: { method: "POST", path: "archivos", security: "protected" },
    archivos: { method: "GET", path: "archivos", security: "protected" },
    descargarArchivo: { method: "GET", path: "archivos/{idadjunto}", security: "protected" },
    firmaArchivo: { method: "GET", path: "archivos/{idadjunto}/firma", security: "protected" },
    descargarFirmado: { method: "GET", path: "archivos/{idadjunto}/descarga", security: "public" },
    tunel: { method: "GET", path: "tunel", security: "protected" },
    publicarTunel: { method: "POST", path: "tunel", security: "protected" },
  },
};

/** El alias corto del plugin: `canalVps` es `canalVpsPlugin` (el JSON de este plugin). */
export const canalVps = canalVpsPlugin;

/**
 * Lo que el plugin publica por MCP: sus seis entidades y sus procedimientos (los nombres de sus rutas).
 *
 * El consumidor lo activa montando el plugin `mcp` de DER con `plugins: { "canal-vps": true }`.
 */
export const mcp: McpPluginDef = { entidades: [...ENTIDADES_MCP], procedimientos: [...PROCEDIMIENTOS_MCP] };
