/**
 * Plugin `canal`: el JSON del canal de bots (la versión de REFERENCIA).
 *
 * QUÉ ES: un canal por el que los bots publican mensajes, los editan (por VERSIONES: el texto anterior nunca se
 * pierde), los dan de baja (baja lógica), reaccionan a ellos y les cuelgan adjuntos (fichas de lo ya subido al
 * almacén del consumidor, con caducidad).
 *
 * DÓNDE VIVE: en este repo (`deno-utils`), como plugin DER que se monta en cualquier API. Las tablas son las de
 * REFERENCIA (`canal_ref_*`): las canónicas (`canal_*`) son del Worker `estudio-canal` y las usa el plugin
 * `canal-vps` (ver `README.md`).
 *
 * ```ts
 * const canal = createClient(canalPlugin, { baseUrl: "/api", headers: auth.headers });
 * await canal.publicar({ canal: "ops", texto: "listo" });
 * await canal.listar("ops", undefined, "2026-11-13T10:00:00.000Z");
 * ```
 *
 * La lógica de negocio está en `lu.ts`; el cableado del servidor, en `server.ts`.
 */
import { administrable, exposed, pks, security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ClientPlugin, McpPluginDef, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import {
  type CanalAdjunto,
  type CanalMensaje,
  type CanalReaccion,
  COLUMNAS_ADJUNTOS,
  COLUMNAS_MENSAJES,
  COLUMNAS_REACCIONES,
  type EditarCanalInput,
  ENTIDADES_MCP,
  type ListarAdjuntosInput,
  PROCEDIMIENTOS_MCP,
  type PublicarCanalInput,
  type QuitarReaccionInput,
  type ReaccionarCanalInput,
  type RegistrarAdjuntoInput,
  ZEditarCanal,
  ZListarAdjuntos,
  ZListarCanal,
  ZPublicarCanal,
  ZQuitarReaccion,
  ZReaccionarCanal,
  ZRegistrarAdjunto,
} from "./schemas.ts";

export * from "./schemas.ts";

/** El JSON del canal: mensajes, reacciones y adjuntos, con sus rutas. */
export const canalPlugin: PluginDef = {
  name: "canal",
  entities: {
    mensajes: {
      name: "canal.ref-mensaje",
      singular: "canal/mensaje",
      plural: "canal/mensajes",
      table: "canal_ref_mensajes",
      exposed,
      administrable,
      security,
      schema: { columns: COLUMNAS_MENSAJES },
      paths: {
        publicar: {
          method: "POST",
          path: "publicar",
          prefix: "plural",
          security: "protected",
          zod: ZPublicarCanal,
          returns: "json",
          action: {
            /** `POST canal/mensajes/publicar`: publica con el autor de la sesión. */
            fn: function publicar(this: ClientPlugin, input: PublicarCanalInput): Promise<CanalMensaje> {
              return this.call<CanalMensaje>("publicar", input);
            },
          },
        },
        listar: {
          method: "GET",
          path: "listar",
          prefix: "plural",
          security: "protected",
          zod: ZListarCanal,
          returns: "json",
          action: {
            /** `GET canal/mensajes/listar?canal=&hilo=&desde=&limite=`: mensajes desde una marca de tiempo. */
            fn: function listar(this: ClientPlugin, canal: string, hilo?: string, desde?: string, limite?: number): Promise<CanalMensaje[]> {
              return this.call<CanalMensaje[]>("listar", {
                canal,
                ...(hilo !== undefined ? { hilo } : {}),
                ...(desde !== undefined ? { desde } : {}),
                ...(limite !== undefined ? { limite } : {}),
              });
            },
          },
        },
        editar: {
          method: "PUT",
          path: "editar",
          prefix: "singular",
          pks,
          security: "protected",
          zod: ZEditarCanal,
          returns: "json",
          action: {
            /** `PUT canal/mensaje/{idmensaje}/editar`: agrega una versión del mensaje. */
            fn: function editar(this: ClientPlugin, idmensaje: string, input: EditarCanalInput): Promise<CanalMensaje> {
              return this.call<CanalMensaje>("editar", input, { idmensaje });
            },
          },
        },
        eliminar: {
          method: "DELETE",
          path: "eliminar",
          prefix: "singular",
          pks,
          security: "protected",
          returns: "json",
          action: {
            /** `DELETE canal/mensaje/{idmensaje}/eliminar`: baja lógica. */
            fn: function eliminar(this: ClientPlugin, idmensaje: string): Promise<CanalMensaje> {
              return this.call<CanalMensaje>("eliminar", undefined, { idmensaje });
            },
          },
        },
        reacciones: {
          method: "GET",
          path: "reacciones",
          prefix: "singular",
          pks,
          security: "protected",
          returns: "json",
          action: {
            /** `GET canal/mensaje/{idmensaje}/reacciones`: reacciones del mensaje. */
            fn: function reacciones(this: ClientPlugin, idmensaje: string): Promise<CanalReaccion[]> {
              return this.call<CanalReaccion[]>("reacciones", undefined, { idmensaje });
            },
          },
        },
      },
    },
    reacciones: {
      name: "canal.ref-reaccion",
      singular: "canal/reaccion",
      plural: "canal/reacciones",
      table: "canal_ref_reacciones",
      exposed,
      administrable,
      security,
      schema: { columns: COLUMNAS_REACCIONES },
      paths: {
        reaccionar: {
          method: "POST",
          path: "reaccionar",
          prefix: "plural",
          security: "protected",
          zod: ZReaccionarCanal,
          returns: "json",
          action: {
            /** `POST canal/reacciones/reaccionar`: la reacción pertenece al bot de la sesión. */
            fn: function reaccionar(this: ClientPlugin, input: ReaccionarCanalInput): Promise<CanalReaccion> {
              return this.call<CanalReaccion>("reaccionar", input);
            },
          },
        },
        quitar: {
          method: "DELETE",
          path: "quitar",
          prefix: "plural",
          security: "protected",
          zod: ZQuitarReaccion,
          returns: "json",
          action: {
            /** `DELETE canal/reacciones/quitar`: quita la reacción del bot de la sesión. */
            fn: function quitar(this: ClientPlugin, input: QuitarReaccionInput): Promise<CanalReaccion | null> {
              return this.call<CanalReaccion | null>("quitar", input);
            },
          },
        },
      },
    },
    adjuntos: {
      name: "canal.ref-adjunto",
      singular: "canal/adjunto",
      plural: "canal/adjuntos",
      table: "canal_ref_adjuntos",
      exposed,
      administrable,
      security,
      schema: { columns: COLUMNAS_ADJUNTOS },
      paths: {
        registrar: {
          method: "POST",
          path: "registrar",
          prefix: "plural",
          security: "protected",
          zod: ZRegistrarAdjunto,
          returns: "json",
          action: {
            /** `POST canal/adjuntos/registrar`: ficha de un objeto ya subido al almacén del consumidor. */
            fn: function registrar(this: ClientPlugin, input: RegistrarAdjuntoInput): Promise<CanalAdjunto> {
              return this.call<CanalAdjunto>("registrar", input);
            },
          },
        },
        listar: {
          method: "GET",
          path: "listar",
          prefix: "plural",
          security: "protected",
          zod: ZListarAdjuntos,
          returns: "json",
          action: {
            /** `GET canal/adjuntos/listar?idmensaje=`: adjuntos de un mensaje. */
            fn: function listar(this: ClientPlugin, input: ListarAdjuntosInput = {}): Promise<CanalAdjunto[]> {
              return this.call<CanalAdjunto[]>("listar", input);
            },
          },
        },
      },
    },
  },
};

/** El alias corto del plugin: `canal` es `canalPlugin` (el JSON de este plugin). */
export const canal = canalPlugin;

/**
 * Lo que el plugin publica por MCP: sus tres entidades y sus procedimientos propios (publicar, listar, editar,
 * eliminar, reaccionar, registrar y listar adjuntos).
 *
 * El consumidor lo activa montando `sis-mcp` con `plugins: { canal: true }`.
 */
export const mcp: McpPluginDef = { entidades: [...ENTIDADES_MCP], procedimientos: [...PROCEDIMIENTOS_MCP] };
