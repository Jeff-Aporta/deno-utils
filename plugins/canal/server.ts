/**
 * El CABLEADO del plugin `canal` en el servidor de DER.
 *
 * Aquí NO hay lógica de negocio: sólo se enganchan los controllers a las rutas, los hooks del CRUD y el `mcp`. Las
 * reglas viven en `logic.ts` (puras) y el JSON en `index.ts`.
 *
 * ```ts
 * const canal = createServer(canalServer, { db, cfg: { ttlAdjuntosSeg: 72 * 60 * 60 } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [canal] });
 * ```
 */
import { Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { Pojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { canalPlugin, mcp } from "./index.ts";
import {
  ATTACHMENTS_TTL_SEC,
  type CanalAttachment,
  type CanalHistory,
  type CanalMessage,
  type CanalPort,
  type CanalReaction,
  LIST_LIMIT,
  type ListCanalInput,
  MESSAGE_TYPE,
  MESSAGES_LIMIT,
  ZCanalConfig,
} from "./schemas.ts";
import {
  addVersion,
  edit,
  initialVersion,
  list,
  listAttachments,
  publish,
  react,
  reactions,
  registerAttachment,
  remove,
  removeReaction,
} from "./logic.ts";

export * from "./index.ts";

/** Una fila del canal tal como la da el controller: el POJO serializado (sus datos, en plano). */
type CanalRow = Record<string, unknown>;

/** El texto de una fecha del POJO (es `Date` si el motor la devuelve como tal). */
function dateFrom(row: CanalRow, field: string): Date {
  const value = row[field];
  if (value instanceof Date) return value;
  return new Date(String(value ?? ""));
}

/**
 * El mensaje (el POJO de DER) como objeto plano.
 *
 * Los POJO de DER guardan los datos en `f` y los exponen por getters: al extenderlos (`{...fila}`) se pierde TODO,
 * así que la fila se copia campo a campo.
 */
function toMessage(row: CanalRow): CanalMessage {
  return {
    idmensaje: String(row["idmensaje"] ?? ""),
    canal: String(row["canal"] ?? ""),
    hilo: (row["hilo"] as string | null) ?? null,
    de: String(row["de"] ?? ""),
    texto: String(row["texto"] ?? ""),
    tipo: String(row["tipo"] ?? MESSAGE_TYPE),
    msgorigen: (row["msgorigen"] as string | null) ?? null,
    ts: dateFrom(row, "ts"),
    jcontenido: (row["jcontenido"] as CanalHistory | null) ?? null,
    indexcita: (row["indexcita"] as string | null) ?? null,
    bactivo: row["bactivo"] === true,
    adjuntos: (row["adjuntos"] as string[] | null) ?? null,
  };
}

/** La reacción (el POJO de DER) como objeto plano. */
function toReaction(row: CanalRow): CanalReaction {
  return {
    idmensaje: String(row["idmensaje"] ?? ""),
    de: String(row["de"] ?? ""),
    reaccion: String(row["reaccion"] ?? ""),
    ts: dateFrom(row, "ts"),
  };
}

/** El adjunto (el POJO de DER) como objeto plano. */
function toAttachment(row: CanalRow): CanalAttachment {
  return {
    idadjunto: String(row["idadjunto"] ?? ""),
    idmensaje: (row["idmensaje"] as string | null) ?? null,
    nombre: String(row["nombre"] ?? ""),
    mime: String(row["mime"] ?? ""),
    bytes: Number(row["bytes"] ?? 0),
    clave: String(row["clave"] ?? ""),
    fhexpira: dateFrom(row, "fhexpira"),
    ts: dateFrom(row, "ts"),
  };
}

/** El bot de la sesión (sin sesión no se publica ni se edita). */
function authorFrom(ctx: ServerCtx): string {
  const id = ctx.session?.id ? String(ctx.session.id) : "";
  if (!id) throw new ValidationError("La operación requiere iniciar sesión");
  return id;
}

/** El PUERTO del canal sobre los controllers del plugin: lo que la lógica (`logic.ts`) necesita del almacenamiento. */
function createPort(plugin: ServerPlugin, ctx: ServerCtx): CanalPort {
  const ctrlMensajes = plugin.controllers["mensajes"]!;
  const ctrlReacciones = plugin.controllers["reacciones"]!;
  const ctrlAdjuntos = plugin.controllers["adjuntos"]!;
  return {
    async message(idmensaje: string): Promise<CanalMessage | null> {
      const row = await ctrlMensajes.get(ctrlMensajes.pojo({ idmensaje }), { ...ctx, include: {} });
      return row ? toMessage(row.toJSON()) : null;
    },
    async saveMessage(message: CanalMessage): Promise<CanalMessage> {
      const saved = await ctrlMensajes.put(ctrlMensajes.pojo({ ...message }), ctx);
      if (saved) return toMessage(saved.toJSON());
      const created = await ctrlMensajes.post(ctrlMensajes.pojo({ ...message }), ctx);
      return toMessage(created.toJSON());
    },
    async listMessages(filter: ListCanalInput): Promise<CanalMessage[]> {
      const where: Record<string, unknown> = { canal: filter.canal, bactivo: true };
      if (filter.hilo !== undefined) where["hilo"] = filter.hilo;
      if (filter.desde !== undefined) where["ts"] = { gte: new Date(filter.desde) };
      const rows = await ctrlMensajes.query({ where, orderBy: "ts", pageSize: filter.limite ?? MESSAGES_LIMIT }, { ...ctx, include: {} });
      return rows.map((row) => toMessage(row.toJSON()));
    },
    async reactions(idmensaje: string): Promise<CanalReaction[]> {
      const rows = await ctrlReacciones.query({ where: { idmensaje }, pageSize: LIST_LIMIT }, { ...ctx, include: {} });
      return rows.map((row) => toReaction(row.toJSON()));
    },
    async saveReaction(reaction: CanalReaction): Promise<CanalReaction> {
      const saved = await ctrlReacciones.put(ctrlReacciones.pojo({ ...reaction }), ctx);
      if (saved) return toReaction(saved.toJSON());
      const created = await ctrlReacciones.post(ctrlReacciones.pojo({ ...reaction }), ctx);
      return toReaction(created.toJSON());
    },
    async deleteReaction(idmensaje: string, de: string): Promise<CanalReaction | null> {
      const deleted = await ctrlReacciones.delete(ctrlReacciones.pojo({ idmensaje, de }), ctx);
      return deleted ? toReaction(deleted.toJSON()) : null;
    },
    async attachment(idadjunto: string): Promise<CanalAttachment | null> {
      const row = await ctrlAdjuntos.get(ctrlAdjuntos.pojo({ idadjunto }), { ...ctx, include: {} });
      return row ? toAttachment(row.toJSON()) : null;
    },
    async saveAttachment(attachment: CanalAttachment): Promise<CanalAttachment> {
      const saved = await ctrlAdjuntos.put(ctrlAdjuntos.pojo({ ...attachment }), ctx);
      if (saved) return toAttachment(saved.toJSON());
      const created = await ctrlAdjuntos.post(ctrlAdjuntos.pojo({ ...attachment }), ctx);
      return toAttachment(created.toJSON());
    },
    async listAttachments(idmensaje?: string | undefined): Promise<CanalAttachment[]> {
      const where = idmensaje !== undefined ? { idmensaje } : {};
      const rows = await ctrlAdjuntos.query({ where, pageSize: LIST_LIMIT }, { ...ctx, include: {} });
      return rows.map((row) => toAttachment(row.toJSON()));
    },
    now(): Date {
      return new Date();
    },
  };
}

/** JSON del server del canal: `canalPlugin` con los handlers, los hooks y el `mcp`. */
export const canalServer: ServerPluginDef = Obj.insert(canalPlugin, {
  cfg: ZCanalConfig,
  mcp,
  entities: {
    mensajes: {
      hooks: {
        /** Completa la versión inicial y la fecha si un CRUD las omite. */
        prePost(this: ServerController<Pojo>, m: CanalMessage, ctx: ServerCtx) {
          if (!m.ts) m.ts = new Date();
          if (!m.de && ctx.session?.id) m.de = String(ctx.session.id);
          if (!m.jcontenido?.length) m.jcontenido = initialVersion(m);
          return null;
        },
        /** Un PUT directo con texto nuevo agrega una versión; no pisa el historial. */
        async prePut(this: ServerController<Pojo>, m: CanalMessage, ctx: ServerCtx) {
          if (Array.isArray(m.jcontenido)) return null;
          const current = await this.get(this.pojo({ idmensaje: m.idmensaje }), { ...ctx, include: {} });
          if (!current) return null;
          const data = current.toJSON();
          if (String(data["texto"] ?? "") === m.texto) return null;
          const history = addVersion(
            (data["jcontenido"] as CanalHistory | null) ?? [],
            m.texto,
            new Date().toISOString(),
            (data["adjuntos"] as string[] | null) ?? m.adjuntos ?? [],
          );
          m.jcontenido = history;
          return null;
        },
      },
      actions: {
        /** La baja por CRUD es lógica: el mensaje queda con `bactivo` false. */
        async delete(this: ServerController<Pojo>, m: CanalMessage, ctx: ServerCtx) {
          const current = await this.get(this.pojo({ idmensaje: m.idmensaje }), { ...ctx, include: {} });
          if (!current) return null;
          const idmensaje = String(current.toJSON()["idmensaje"] ?? "");
          return await this.put(this.pojo({ idmensaje, bactivo: false }), ctx);
        },
      },
      indexes: [{ columns: ["canal", "hilo", "ts"], name: "ix_canal_ref_mensajes_hilo_ts" }],
      paths: {
        publicar: {
          /** Publica un mensaje; el autor es el bot de la sesión. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalMessage> {
            return await publish(createPort(this, ctx), i.body, authorFrom(ctx));
          },
        },
        listar: {
          /** Lista los mensajes del canal (y opcionalmente del hilo) desde una marca de tiempo. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalMessage[]> {
            return await list(createPort(this, ctx), Object.fromEntries(i.query));
          },
        },
        editar: {
          /** Agrega una versión: el texto anterior nunca se pierde. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalMessage> {
            const idmensaje = String(i.pks?.[0] ?? "");
            return await edit(createPort(this, ctx), idmensaje, i.body, authorFrom(ctx));
          },
        },
        eliminar: {
          /** Baja lógica del mensaje. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalMessage> {
            const idmensaje = String(i.pks?.[0] ?? "");
            return await remove(createPort(this, ctx), idmensaje, authorFrom(ctx));
          },
        },
        reacciones: {
          /** Reacciones de un mensaje. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalReaction[]> {
            const idmensaje = String(i.pks?.[0] ?? "");
            return await reactions(createPort(this, ctx), idmensaje);
          },
        },
      },
    },
    reacciones: {
      paths: {
        reaccionar: {
          /** Reacciona o cambia la reacción del bot de la sesión. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalReaction> {
            return await react(createPort(this, ctx), i.body, authorFrom(ctx));
          },
        },
        quitar: {
          /** Quita la reacción del bot de la sesión. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalReaction | null> {
            return await removeReaction(createPort(this, ctx), i.body, authorFrom(ctx));
          },
        },
      },
    },
    adjuntos: {
      paths: {
        registrar: {
          /** Registra la ficha de un objeto ya subido al almacén del consumidor. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalAttachment> {
            authorFrom(ctx);
            const ttlSec = (this.cfg as { ttlAdjuntosSeg?: number }).ttlAdjuntosSeg ?? ATTACHMENTS_TTL_SEC;
            return await registerAttachment(createPort(this, ctx), i.body, ttlSec);
          },
        },
        listar: {
          /** Lista los adjuntos, opcionalmente los de un mensaje. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalAttachment[]> {
            return await listAttachments(createPort(this, ctx), Object.fromEntries(i.query));
          },
        },
      },
    },
  },
}) as ServerPluginDef;
