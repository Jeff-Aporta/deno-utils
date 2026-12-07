/**
 * El CABLEADO del plugin `canal` en el servidor de DER.
 *
 * Aquí NO hay lógica de negocio: sólo se enganchan los controllers a las rutas, los hooks del CRUD y el `mcp`. Las
 * reglas viven en `lu.ts` (puras) y el JSON en `index.ts`.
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
  type CanalAdjunto,
  type CanalHistorial,
  type CanalMensaje,
  type CanalPuerto,
  type CanalReaccion,
  LIMITE_LISTADO,
  LIMITE_MENSAJES,
  type ListarCanalInput,
  TIPO_MENSAJE,
  TTL_ADJUNTOS_SEG,
  ZCanalConfig,
} from "./schemas.ts";
import {
  anadirVersion,
  editar,
  eliminar,
  listar,
  listarAdjuntos,
  publicar,
  quitarReaccion,
  reaccionar,
  reacciones,
  registrarAdjunto,
  versionInicial,
} from "./lu.ts";

export * from "./index.ts";

/** Una fila del canal tal como la da el controller: el POJO serializado (sus datos, en plano). */
type FilaCanal = Record<string, unknown>;

/** El texto de una fecha del POJO (es `Date` si el motor la devuelve como tal). */
function fecha(fila: FilaCanal, campo: string): Date {
  const valor = fila[campo];
  if (valor instanceof Date) return valor;
  return new Date(String(valor ?? ""));
}

/**
 * El mensaje (el POJO de DER) como objeto plano.
 *
 * Los POJO de DER guardan los datos en `f` y los exponen por getters: al extenderlos (`{...fila}`) se pierde TODO,
 * así que la fila se copia campo a campo.
 */
function aMensaje(fila: FilaCanal): CanalMensaje {
  return {
    idmensaje: String(fila["idmensaje"] ?? ""),
    canal: String(fila["canal"] ?? ""),
    hilo: (fila["hilo"] as string | null) ?? null,
    de: String(fila["de"] ?? ""),
    texto: String(fila["texto"] ?? ""),
    tipo: String(fila["tipo"] ?? TIPO_MENSAJE),
    msgorigen: (fila["msgorigen"] as string | null) ?? null,
    ts: fecha(fila, "ts"),
    jcontenido: (fila["jcontenido"] as CanalHistorial | null) ?? null,
    indexcita: (fila["indexcita"] as string | null) ?? null,
    bactivo: fila["bactivo"] === true,
    adjuntos: (fila["adjuntos"] as string[] | null) ?? null,
  };
}

/** La reacción (el POJO de DER) como objeto plano. */
function aReaccion(fila: FilaCanal): CanalReaccion {
  return {
    idmensaje: String(fila["idmensaje"] ?? ""),
    de: String(fila["de"] ?? ""),
    reaccion: String(fila["reaccion"] ?? ""),
    ts: fecha(fila, "ts"),
  };
}

/** El adjunto (el POJO de DER) como objeto plano. */
function aAdjunto(fila: FilaCanal): CanalAdjunto {
  return {
    idadjunto: String(fila["idadjunto"] ?? ""),
    idmensaje: (fila["idmensaje"] as string | null) ?? null,
    nombre: String(fila["nombre"] ?? ""),
    mime: String(fila["mime"] ?? ""),
    bytes: Number(fila["bytes"] ?? 0),
    clave: String(fila["clave"] ?? ""),
    fhexpira: fecha(fila, "fhexpira"),
    ts: fecha(fila, "ts"),
  };
}

/** El bot de la sesión (sin sesión no se publica ni se edita). */
function autorDe(ctx: ServerCtx): string {
  const id = ctx.session?.id ? String(ctx.session.id) : "";
  if (!id) throw new ValidationError("La operación requiere iniciar sesión");
  return id;
}

/** El PUERTO del canal sobre los controllers del plugin: lo que la lógica (`lu.ts`) necesita del almacenamiento. */
function crearPuerto(plugin: ServerPlugin, ctx: ServerCtx): CanalPuerto {
  const ctrlMensajes = plugin.controllers["mensajes"]!;
  const ctrlReacciones = plugin.controllers["reacciones"]!;
  const ctrlAdjuntos = plugin.controllers["adjuntos"]!;
  return {
    async mensaje(idmensaje: string): Promise<CanalMensaje | null> {
      const fila = await ctrlMensajes.get(ctrlMensajes.pojo({ idmensaje }), { ...ctx, include: {} });
      return fila ? aMensaje(fila.toJSON()) : null;
    },
    async guardarMensaje(mensaje: CanalMensaje): Promise<CanalMensaje> {
      const guardado = await ctrlMensajes.put(ctrlMensajes.pojo({ ...mensaje }), ctx);
      if (guardado) return aMensaje(guardado.toJSON());
      const creado = await ctrlMensajes.post(ctrlMensajes.pojo({ ...mensaje }), ctx);
      return aMensaje(creado.toJSON());
    },
    async listarMensajes(filtro: ListarCanalInput): Promise<CanalMensaje[]> {
      const where: Record<string, unknown> = { canal: filtro.canal, bactivo: true };
      if (filtro.hilo !== undefined) where["hilo"] = filtro.hilo;
      if (filtro.desde !== undefined) where["ts"] = { gte: new Date(filtro.desde) };
      const filas = await ctrlMensajes.query({ where, orderBy: "ts", pageSize: filtro.limite ?? LIMITE_MENSAJES }, { ...ctx, include: {} });
      return filas.map((fila) => aMensaje(fila.toJSON()));
    },
    async reacciones(idmensaje: string): Promise<CanalReaccion[]> {
      const filas = await ctrlReacciones.query({ where: { idmensaje }, pageSize: LIMITE_LISTADO }, { ...ctx, include: {} });
      return filas.map((fila) => aReaccion(fila.toJSON()));
    },
    async guardarReaccion(reaccion: CanalReaccion): Promise<CanalReaccion> {
      const guardado = await ctrlReacciones.put(ctrlReacciones.pojo({ ...reaccion }), ctx);
      if (guardado) return aReaccion(guardado.toJSON());
      const creada = await ctrlReacciones.post(ctrlReacciones.pojo({ ...reaccion }), ctx);
      return aReaccion(creada.toJSON());
    },
    async borrarReaccion(idmensaje: string, de: string): Promise<CanalReaccion | null> {
      const borrada = await ctrlReacciones.delete(ctrlReacciones.pojo({ idmensaje, de }), ctx);
      return borrada ? aReaccion(borrada.toJSON()) : null;
    },
    async adjunto(idadjunto: string): Promise<CanalAdjunto | null> {
      const fila = await ctrlAdjuntos.get(ctrlAdjuntos.pojo({ idadjunto }), { ...ctx, include: {} });
      return fila ? aAdjunto(fila.toJSON()) : null;
    },
    async guardarAdjunto(adjunto: CanalAdjunto): Promise<CanalAdjunto> {
      const guardado = await ctrlAdjuntos.put(ctrlAdjuntos.pojo({ ...adjunto }), ctx);
      if (guardado) return aAdjunto(guardado.toJSON());
      const creado = await ctrlAdjuntos.post(ctrlAdjuntos.pojo({ ...adjunto }), ctx);
      return aAdjunto(creado.toJSON());
    },
    async listarAdjuntos(idmensaje?: string | undefined): Promise<CanalAdjunto[]> {
      const where = idmensaje !== undefined ? { idmensaje } : {};
      const filas = await ctrlAdjuntos.query({ where, pageSize: LIMITE_LISTADO }, { ...ctx, include: {} });
      return filas.map((fila) => aAdjunto(fila.toJSON()));
    },
    ahora(): Date {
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
        prePost(this: ServerController<Pojo>, m: CanalMensaje, ctx: ServerCtx) {
          if (!m.ts) m.ts = new Date();
          if (!m.de && ctx.session?.id) m.de = String(ctx.session.id);
          if (!m.jcontenido?.length) m.jcontenido = versionInicial(m);
          return null;
        },
        /** Un PUT directo con texto nuevo agrega una versión; no pisa el historial. */
        async prePut(this: ServerController<Pojo>, m: CanalMensaje, ctx: ServerCtx) {
          if (Array.isArray(m.jcontenido)) return null;
          const actual = await this.get(this.pojo({ idmensaje: m.idmensaje }), { ...ctx, include: {} });
          if (!actual) return null;
          const datos = actual.toJSON();
          if (String(datos["texto"] ?? "") === m.texto) return null;
          const historial = anadirVersion(
            (datos["jcontenido"] as CanalHistorial | null) ?? [],
            m.texto,
            new Date().toISOString(),
            (datos["adjuntos"] as string[] | null) ?? m.adjuntos ?? [],
          );
          m.jcontenido = historial;
          return null;
        },
      },
      actions: {
        /** La baja por CRUD es lógica: el mensaje queda con `bactivo` false. */
        async delete(this: ServerController<Pojo>, m: CanalMensaje, ctx: ServerCtx) {
          const actual = await this.get(this.pojo({ idmensaje: m.idmensaje }), { ...ctx, include: {} });
          if (!actual) return null;
          const idmensaje = String(actual.toJSON()["idmensaje"] ?? "");
          return await this.put(this.pojo({ idmensaje, bactivo: false }), ctx);
        },
      },
      indexes: [{ columns: ["canal", "hilo", "ts"], name: "ix_canal_ref_mensajes_hilo_ts" }],
      paths: {
        publicar: {
          /** Publica un mensaje; el autor es el bot de la sesión. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalMensaje> {
            return await publicar(crearPuerto(this, ctx), i.body, autorDe(ctx));
          },
        },
        listar: {
          /** Lista los mensajes del canal (y opcionalmente del hilo) desde una marca de tiempo. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalMensaje[]> {
            return await listar(crearPuerto(this, ctx), Object.fromEntries(i.query));
          },
        },
        editar: {
          /** Agrega una versión: el texto anterior nunca se pierde. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalMensaje> {
            const idmensaje = String(i.pks?.[0] ?? "");
            return await editar(crearPuerto(this, ctx), idmensaje, i.body, autorDe(ctx));
          },
        },
        eliminar: {
          /** Baja lógica del mensaje. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalMensaje> {
            const idmensaje = String(i.pks?.[0] ?? "");
            return await eliminar(crearPuerto(this, ctx), idmensaje, autorDe(ctx));
          },
        },
        reacciones: {
          /** Reacciones de un mensaje. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalReaccion[]> {
            const idmensaje = String(i.pks?.[0] ?? "");
            return await reacciones(crearPuerto(this, ctx), idmensaje);
          },
        },
      },
    },
    reacciones: {
      paths: {
        reaccionar: {
          /** Reacciona o cambia la reacción del bot de la sesión. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalReaccion> {
            return await reaccionar(crearPuerto(this, ctx), i.body, autorDe(ctx));
          },
        },
        quitar: {
          /** Quita la reacción del bot de la sesión. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalReaccion | null> {
            return await quitarReaccion(crearPuerto(this, ctx), i.body, autorDe(ctx));
          },
        },
      },
    },
    adjuntos: {
      paths: {
        registrar: {
          /** Registra la ficha de un objeto ya subido al almacén del consumidor. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalAdjunto> {
            autorDe(ctx);
            const ttlSeg = (this.cfg as { ttlAdjuntosSeg?: number }).ttlAdjuntosSeg ?? TTL_ADJUNTOS_SEG;
            return await registrarAdjunto(crearPuerto(this, ctx), i.body, ttlSeg);
          },
        },
        listar: {
          /** Lista los adjuntos, opcionalmente los de un mensaje. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CanalAdjunto[]> {
            return await listarAdjuntos(crearPuerto(this, ctx), Object.fromEntries(i.query));
          },
        },
      },
    },
  },
}) as ServerPluginDef;
