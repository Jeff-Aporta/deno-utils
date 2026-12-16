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
 * await canal.publish({ canal: "ops", texto: "listo" });
 * await canal.listMessages("ops", undefined, "2026-11-13T10:00:00.000Z");
 * ```
 *
 * La lógica de negocio está en `logic.ts`; el cableado del servidor, en `server.ts`.
 *
 * LAS RUTAS de este plugin de REFERENCIA son el ejemplo del protocolo (en español, como el resto del canal): el
 * plugin CANÓNICO (`canal-vps`) es el que lleva las rutas en inglés de alias.
 */
import { administrable, exposed, pks, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, McpPluginDef, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import {
  ATTACHMENT_COLUMNS,
  type CanalAttachment,
  type CanalMessage,
  type CanalReaction,
  type EditCanalInput,
  type ListAttachmentsInput,
  MCP_ENTITIES,
  MCP_PROCEDURES,
  MESSAGE_COLUMNS,
  type PublishCanalInput,
  type ReactCanalInput,
  REACTION_COLUMNS,
  type RegisterAttachmentInput,
  type RemoveReactionInput,
  ZEditCanal,
  ZListAttachments,
  ZListCanal,
  ZPublishCanal,
  ZReactCanal,
  ZRegisterAttachment,
  ZRemoveReaction,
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
      schema: { columns: MESSAGE_COLUMNS },
      paths: {
        publicar: {
          method: "POST",
          path: "publicar",
          prefix: "plural",
          security: "protected",
          zod: ZPublishCanal,
          returns: "json",
          ops: {
            /** `POST canal/mensajes/publicar`: publica con el autor de la sesión. */
            publish(this: ClientPlugin, input: PublishCanalInput): Promise<CanalMessage> {
              return this.call<CanalMessage>("publicar", input);
            },
            /** @deprecated Renombrado a `publish` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
            publicar(this: ClientPlugin, input: PublishCanalInput): Promise<CanalMessage> {
              return this.call<CanalMessage>("publicar", input);
            },
          },
        },
        listar: {
          method: "GET",
          path: "listar",
          prefix: "plural",
          security: "protected",
          zod: ZListCanal,
          returns: "json",
          ops: {
            /** `GET canal/mensajes/listar?canal=&hilo=&desde=&limite=`: mensajes desde una marca de tiempo. */
            listMessages(this: ClientPlugin, canal: string, hilo?: string, desde?: string, limite?: number): Promise<CanalMessage[]> {
              return this.call<CanalMessage[]>("listar", {
                canal,
                ...(hilo !== undefined ? { hilo } : {}),
                ...(desde !== undefined ? { desde } : {}),
                ...(limite !== undefined ? { limite } : {}),
              });
            },
            /** @deprecated Renombrado a `listMessages` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
            listar(this: ClientPlugin, canal: string, hilo?: string, desde?: string, limite?: number): Promise<CanalMessage[]> {
              return this.call<CanalMessage[]>("listar", {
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
          zod: ZEditCanal,
          returns: "json",
          ops: {
            /** `PUT canal/mensaje/{idmensaje}/editar`: agrega una versión del mensaje. */
            edit(this: ClientPlugin, idmensaje: string, input: EditCanalInput): Promise<CanalMessage> {
              return this.call<CanalMessage>("editar", input, { idmensaje });
            },
            /** @deprecated Renombrado a `edit` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
            editar(this: ClientPlugin, idmensaje: string, input: EditCanalInput): Promise<CanalMessage> {
              return this.call<CanalMessage>("editar", input, { idmensaje });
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
          ops: {
            /** `DELETE canal/mensaje/{idmensaje}/eliminar`: baja lógica. */
            remove(this: ClientPlugin, idmensaje: string): Promise<CanalMessage> {
              return this.call<CanalMessage>("eliminar", undefined, { idmensaje });
            },
            /** @deprecated Renombrado a `remove` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
            eliminar(this: ClientPlugin, idmensaje: string): Promise<CanalMessage> {
              return this.call<CanalMessage>("eliminar", undefined, { idmensaje });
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
          ops: {
            /** `GET canal/mensaje/{idmensaje}/reacciones`: reacciones del mensaje. */
            reactions(this: ClientPlugin, idmensaje: string): Promise<CanalReaction[]> {
              return this.call<CanalReaction[]>("reacciones", undefined, { idmensaje });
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
      schema: { columns: REACTION_COLUMNS },
      paths: {
        reaccionar: {
          method: "POST",
          path: "reaccionar",
          prefix: "plural",
          security: "protected",
          zod: ZReactCanal,
          returns: "json",
          ops: {
            /** `POST canal/reacciones/reaccionar`: la reacción pertenece al bot de la sesión. */
            react(this: ClientPlugin, input: ReactCanalInput): Promise<CanalReaction> {
              return this.call<CanalReaction>("reaccionar", input);
            },
            /** @deprecated Renombrado a `react` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
            reaccionar(this: ClientPlugin, input: ReactCanalInput): Promise<CanalReaction> {
              return this.call<CanalReaction>("reaccionar", input);
            },
          },
        },
        quitar: {
          method: "DELETE",
          path: "quitar",
          prefix: "plural",
          security: "protected",
          zod: ZRemoveReaction,
          returns: "json",
          ops: {
            /** `DELETE canal/reacciones/quitar`: quita la reacción del bot de la sesión. */
            removeReaction(this: ClientPlugin, input: RemoveReactionInput): Promise<CanalReaction | null> {
              return this.call<CanalReaction | null>("quitar", input);
            },
            /** @deprecated Renombrado a `removeReaction` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
            quitar(this: ClientPlugin, input: RemoveReactionInput): Promise<CanalReaction | null> {
              return this.call<CanalReaction | null>("quitar", input);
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
      schema: { columns: ATTACHMENT_COLUMNS },
      paths: {
        registrar: {
          method: "POST",
          path: "registrar",
          prefix: "plural",
          security: "protected",
          zod: ZRegisterAttachment,
          returns: "json",
          ops: {
            /** `POST canal/adjuntos/registrar`: ficha de un objeto ya subido al almacén del consumidor. */
            register(this: ClientPlugin, input: RegisterAttachmentInput): Promise<CanalAttachment> {
              return this.call<CanalAttachment>("registrar", input);
            },
            /** @deprecated Renombrado a `register` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
            registrar(this: ClientPlugin, input: RegisterAttachmentInput): Promise<CanalAttachment> {
              return this.call<CanalAttachment>("registrar", input);
            },
          },
        },
        listar: {
          method: "GET",
          path: "listar",
          prefix: "plural",
          security: "protected",
          zod: ZListAttachments,
          returns: "json",
          ops: {
            /** `GET canal/adjuntos/listar?idmensaje=`: adjuntos de un mensaje. */
            listAttachments(this: ClientPlugin, input: ListAttachmentsInput = {}): Promise<CanalAttachment[]> {
              return this.call<CanalAttachment[]>("listar", input);
            },
            /** @deprecated Renombrado a `listAttachments` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
            listar(this: ClientPlugin, input: ListAttachmentsInput = {}): Promise<CanalAttachment[]> {
              return this.call<CanalAttachment[]>("listar", input);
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
export const mcp: McpPluginDef = { entidades: [...MCP_ENTITIES], procedimientos: [...MCP_PROCEDURES] };
