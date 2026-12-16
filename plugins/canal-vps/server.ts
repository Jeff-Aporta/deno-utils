/**
 * server.ts — el CABLEADO del canal propio en el servidor de DER.
 *
 * Aquí NO hay lógica de negocio: sólo los handlers del protocolo (publicar, listar, editar, dar de baja, reaccionar,
 * canales, presencia, latido, ficheros y túnel), la puerta del token del bot y el `mcp`. Las reglas viven en `logic.ts`
 * (puras) y el JSON en `index.ts`.
 *
 * ```ts
 * const canal = createServer(canalVpsServer, { db, cfg: { secreto: "env:CANAL_JWT" }, services: { almacen } });
 * const router = createRouter([], { basePath: "/api", plugins: [canal] });
 * await router.seed();
 * ```
 *
 * NADA DE LA VPS: el secreto, la carpeta de los ficheros y la URL pública entran por `cfg`; el almacén de ficheros y el
 * que difunde el realtime, por `services`.
 */
import { HttpError, NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { jwtSession, verifyJwtHs256 } from "@Jeff-Aporta/DER/src/03-plugins/common/jwt.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { signDownload, storeKey, verifyDownload } from "./store.ts";
import { canalVpsPlugin, mcp } from "./index.ts";
import {
  attachmentRecord,
  createChannel,
  editMessage,
  editorRoles,
  filterMessages,
  getMessage,
  heartbeat,
  listAttachments,
  listChannels,
  listMessages,
  listPresences,
  listReactions,
  listTunnels,
  publishMessage,
  publishTunnel,
  purgeExpired,
  react,
  removeMessage,
} from "./logic.ts";
import { DEFAULT_CHANNEL, EXPIRY_NOTICE, PROTOCOL_VERSION, protocolCatalog, SERVICE, SIGNATURE_LIFETIME_MIN } from "./protocol.ts";
import {
  type Attachment,
  BYTES_LIMIT,
  type Canal,
  type CanalVpsPort,
  type FileStore,
  LIST_LIMIT,
  type ListMessagesFilter,
  type Message,
  type Presence,
  type Reaction,
  type Tunnel,
  ZCanalVpsConfig,
} from "./schemas.ts";

/** Una fila del POJO (el `toJSON()` del controller). */
type Row = Record<string, unknown>;

/** Margen de reloj (segundos): un token que acaba de caducar se acepta estos segundos. */
const CLOCK_SKEW_SEC = 30;

/** La fecha de una fila (es `Date` si el motor la devuelve como tal). */
function toDate(value: unknown): Date | null {
  if (value instanceof Date) return value;
  if (typeof value === "string") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** El texto de una fila (`null` si no está). */
function toText(row: Row, field: string): string | null {
  const value = row[field];
  if (value === null || value === undefined) return null;
  return String(value);
}

/** La lista de textos de una fila (`null` si no está). */
function toList(row: Row, field: string): string[] | null {
  const value = row[field];
  if (!Array.isArray(value)) return null;
  return value.map((x) => String(x));
}

/** El JSON de una fila (`null` si no está o no es un objeto). */
function toJson(row: Row, field: string): Record<string, unknown> | null {
  const value = row[field];
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out: Record<string, unknown> = {};
  for (const [key, data] of Object.entries(value)) out[key] = data;
  return out;
}

/** El canal como lo ve el plugin. */
function toChannel(row: Row): Canal {
  return {
    canal: String(row["canal"] ?? ""),
    nombre: toText(row, "nombre"),
    descripcion: toText(row, "descripcion"),
    ambito: toText(row, "ambito"),
    activo: row["activo"] === null || row["activo"] === undefined ? true : Boolean(row["activo"]),
    creado: toDate(row["creado"]),
    creadoPor: toText(row, "creadoPor"),
  };
}

/** El mensaje como lo ve el plugin. */
function toMessage(row: Row): Message {
  return {
    idmensaje: String(row["idmensaje"] ?? ""),
    canal: String(row["canal"] ?? ""),
    autor: String(row["autor"] ?? ""),
    tipo: String(row["tipo"] ?? ""),
    texto: toText(row, "texto"),
    adjuntos: toList(row, "adjuntos"),
    para: toList(row, "para"),
    fhcre: toDate(row["fhcre"]),
    fhmod: toDate(row["fhmod"]),
    borrado: Boolean(row["borrado"]),
    caduca: toDate(row["caduca"]),
    jmeta: toJson(row, "jmeta"),
  };
}

/** La reacción como lo ve el plugin. */
function toReaction(row: Row): Reaction {
  return {
    idreaccion: String(row["idreaccion"] ?? ""),
    idmensaje: String(row["idmensaje"] ?? ""),
    bot: String(row["bot"] ?? ""),
    emoji: String(row["emoji"] ?? ""),
    fhcre: toDate(row["fhcre"]),
  };
}

/** La presencia como lo ve el plugin. */
function toPresence(row: Row): Presence {
  return {
    bot: String(row["bot"] ?? ""),
    canal: String(row["canal"] ?? ""),
    estado: String(row["estado"] ?? ""),
    nodo: toText(row, "nodo"),
    fhconexion: toDate(row["fhconexion"]),
    fhultimo: toDate(row["fhultimo"]),
  };
}

/** El adjunto como lo ve el plugin. */
function toAttachment(row: Row): Attachment {
  return {
    idadjunto: String(row["idadjunto"] ?? ""),
    nombre: String(row["nombre"] ?? ""),
    mime: toText(row, "mime"),
    bytes: row["bytes"] === null || row["bytes"] === undefined ? null : Number(row["bytes"]),
    clave: toText(row, "clave"),
    canal: toText(row, "canal"),
    propietario: toText(row, "propietario"),
    fhcre: toDate(row["fhcre"]),
    caduca: toDate(row["caduca"]),
    estado: toText(row, "estado"),
  };
}

/** El túnel como lo ve el plugin. */
function toTunnel(row: Row): Tunnel {
  return {
    idtunel: String(row["idtunel"] ?? ""),
    hostname: String(row["hostname"] ?? ""),
    actualizado: toDate(row["actualizado"]),
  };
}

/** El bot del request (del token): sin token no se publica ni se edita. */
export function botFrom(ctx: ServerCtx): string {
  const id = ctx.session?.id;
  if (!id) throw new HttpError(401, "Este endpoint exige el token del bot (Authorization: Bearer)");
  return String(id);
}

/** El rol del bot (del token). */
function roleFrom(ctx: ServerCtx): string {
  const role = ctx.session?.role ?? ctx.session?.claims?.["rol"];
  return typeof role === "string" ? role : "";
}

/** El nodo del bot (del token): la máquina donde vive. */
function nodeFrom(ctx: ServerCtx): string | null {
  const node = ctx.session?.claims?.["nodo"];
  return typeof node === "string" && node ? node : null;
}

/**
 * Los canales a los que el token tiene acceso (la claim `canales`): `null` = todos (vacía o ausente).
 */
function allowedChannels(ctx: ServerCtx): string[] | null {
  const allowed = ctx.session?.claims?.["canales"];
  if (!Array.isArray(allowed)) return null;
  const list = allowed.filter((x): x is string => typeof x === "string");
  return list.length ? list : null;
}

/** ¿El token tiene acceso a ese canal? (si no, 403). */
export function canAccessChannel(ctx: ServerCtx, canal: string): void {
  const allowed = allowedChannels(ctx);
  if (!allowed) return;
  if (!allowed.includes(canal)) throw new HttpError(403, `El token no tiene acceso al canal ${canal}`);
}

/** El token del request: `Authorization: Bearer <token>` (o la cabecera `x-canal-token`). */
function tokenFromRequest(req: Request): string | null {
  const header = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(header);
  if (m && m[1]) return m[1].trim();
  const other = req.headers.get("x-canal-token");
  return other ? other.trim() : null;
}

/**
 * La base pública del servicio: la del request (con `X-Forwarded-Proto`, que es lo que pone el túnel de entrada),
 * o la de la configuración si el request no trae Host.
 */
function baseFrom(req: Request, configured?: unknown): URL {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  if (!host) {
    const fixed = String(configured ?? "");
    if (fixed) return new URL(fixed);
  }
  return new URL(`${proto}://${host}`);
}

/** Una respuesta 201 con lo creado (JSON, como el resto de la API). */
function created(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 201,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/** ¿Esto es un almacén de ficheros? */
function isStore(value: unknown): value is FileStore {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<FileStore>;
  return typeof v.subir === "function" && typeof v.leer === "function" && typeof v.borrar === "function";
}

/** El almacén de ficheros: el que inyecta el consumidor (`services`) o el disco que dice `cfg.dirFicheros`. */
function storeFrom(plugin: ServerPlugin): FileStore | null {
  const fromService = plugin.services?.["almacen"];
  if (isStore(fromService)) return fromService;
  const dir = String(plugin.cfg["dirFicheros"] ?? "");
  if (!dir) return null;
  return diskStore(dir);
}

/** El almacén en disco: los ficheros del canal en una carpeta (la que declara el consumidor). */
function diskStore(dir: string): FileStore {
  const pathOf = (clave: string): string => `${dir.replace(/\/+$/, "")}/${clave.replace(/^\/+/, "")}`;
  return {
    async subir(
      clave: string,
      bytes: Uint8Array,
      meta: { propietario: string; canal: string; nombre: string; mime: string; bytes: number; caduca: string },
    ): Promise<void> {
      const path = pathOf(clave);
      await Deno.mkdir(path.slice(0, path.lastIndexOf("/")), { recursive: true });
      await Deno.writeFile(path, bytes);
      await Deno.writeTextFile(`${path}.meta.json`, JSON.stringify(meta));
    },
    async leer(clave: string): Promise<{ cuerpo: Uint8Array<ArrayBuffer>; mime: string | null } | null> {
      const path = pathOf(clave);
      try {
        const body = await Deno.readFile(path);
        let mime: string | null = null;
        try {
          const meta = JSON.parse(await Deno.readTextFile(`${path}.meta.json`)) as { mime?: string };
          mime = typeof meta.mime === "string" ? meta.mime : null;
        } catch {
          mime = null;
        }
        return { cuerpo: body, mime };
      } catch {
        return null;
      }
    },
    async borrar(clave: string): Promise<void> {
      const path = pathOf(clave);
      try {
        await Deno.remove(path);
      } catch {
        // ya no estaba
      }
      try {
        await Deno.remove(`${path}.meta.json`);
      } catch {
        // ya no estaba
      }
    },
  };
}

/** El PUERTO del canal sobre los controllers del plugin: lo que la lógica (`logic.ts`) necesita del almacenamiento. */
function createPort(plugin: ServerPlugin, ctx: ServerCtx): CanalVpsPort {
  const ctrlCanales = plugin.controllers["canales"]!;
  const ctrlMensajes = plugin.controllers["mensajes"]!;
  const ctrlReacciones = plugin.controllers["reacciones"]!;
  const ctrlPresencias = plugin.controllers["presencias"]!;
  const ctrlAdjuntos = plugin.controllers["adjuntos"]!;
  const ctrlTuneles = plugin.controllers["tuneles"]!;
  const read = { ...ctx, include: {} };
  return {
    async channel(canal: string): Promise<Canal | null> {
      const row = await ctrlCanales.get(ctrlCanales.pojo({ canal }), read);
      return row ? toChannel(row.toJSON()) : null;
    },
    async saveChannel(canal: Canal): Promise<Canal> {
      const saved = await ctrlCanales.put(ctrlCanales.pojo({ ...canal }), ctx);
      if (saved) return toChannel(saved.toJSON());
      const createdRow = await ctrlCanales.post(ctrlCanales.pojo({ ...canal }), ctx);
      if (!createdRow) throw new HttpError(500, "No se pudo guardar el canal");
      return toChannel(createdRow.toJSON());
    },
    async channels(): Promise<Canal[]> {
      const rows = await ctrlCanales.query({ orderBy: "canal", pageSize: LIST_LIMIT }, read);
      return rows.map((row) => toChannel(row.toJSON()));
    },
    async message(idmensaje: string): Promise<Message | null> {
      const row = await ctrlMensajes.get(ctrlMensajes.pojo({ idmensaje }), read);
      return row ? toMessage(row.toJSON()) : null;
    },
    async saveMessage(message: Message): Promise<Message> {
      const saved = await ctrlMensajes.put(ctrlMensajes.pojo({ ...message }), ctx);
      if (saved) return toMessage(saved.toJSON());
      const createdRow = await ctrlMensajes.post(ctrlMensajes.pojo({ ...message }), ctx);
      if (!createdRow) throw new HttpError(500, "No se pudo guardar el mensaje");
      return toMessage(createdRow.toJSON());
    },
    async listMessages(filter: ListMessagesFilter): Promise<Message[]> {
      const where: Record<string, unknown> = {};
      if (filter.canal) where["canal"] = filter.canal;
      if (!filter.incluirBorrados) where["borrado"] = false;
      if (filter.desde) where["fhcre"] = { gt: filter.desde };
      const rows = await ctrlMensajes.query({ where, orderBy: ["fhcre", "idmensaje"], pageSize: filter.limite }, read);
      let messages = rows.map((row) => toMessage(row.toJSON()));
      if (filter.para.length) {
        messages = messages.filter((m) => {
          const para = m.para ?? [];
          return filter.para.some((p) => para.includes(p));
        });
      }
      if (filter.tipos.length) messages = messages.filter((m) => filter.tipos.includes(m.tipo));
      return messages.slice(0, filter.limite);
    },
    async reactions(idmensaje?: string | undefined): Promise<Reaction[]> {
      const where = idmensaje !== undefined ? { idmensaje } : {};
      const rows = await ctrlReacciones.query({ where, orderBy: "fhcre", pageSize: LIST_LIMIT }, read);
      return rows.map((row) => toReaction(row.toJSON()));
    },
    async saveReaction(reaction: Reaction): Promise<Reaction> {
      const saved = await ctrlReacciones.put(ctrlReacciones.pojo({ ...reaction }), ctx);
      if (saved) return toReaction(saved.toJSON());
      const createdRow = await ctrlReacciones.post(ctrlReacciones.pojo({ ...reaction }), ctx);
      if (!createdRow) throw new HttpError(500, "No se pudo guardar la reacción");
      return toReaction(createdRow.toJSON());
    },
    async presences(): Promise<Presence[]> {
      const rows = await ctrlPresencias.query({ pageSize: LIST_LIMIT }, read);
      return rows.map((row) => toPresence(row.toJSON()));
    },
    async savePresence(presence: Presence): Promise<Presence> {
      const saved = await ctrlPresencias.put(ctrlPresencias.pojo({ ...presence }), ctx);
      if (saved) return toPresence(saved.toJSON());
      const createdRow = await ctrlPresencias.post(ctrlPresencias.pojo({ ...presence }), ctx);
      if (!createdRow) throw new HttpError(500, "No se pudo guardar la presencia");
      return toPresence(createdRow.toJSON());
    },
    async attachment(idadjunto: string): Promise<Attachment | null> {
      const row = await ctrlAdjuntos.get(ctrlAdjuntos.pojo({ idadjunto }), read);
      return row ? toAttachment(row.toJSON()) : null;
    },
    async saveAttachment(attachment: Attachment): Promise<Attachment> {
      const saved = await ctrlAdjuntos.put(ctrlAdjuntos.pojo({ ...attachment }), ctx);
      if (saved) return toAttachment(saved.toJSON());
      const createdRow = await ctrlAdjuntos.post(ctrlAdjuntos.pojo({ ...attachment }), ctx);
      if (!createdRow) throw new HttpError(500, "No se pudo guardar el adjunto");
      return toAttachment(createdRow.toJSON());
    },
    async attachments(canal?: string | undefined): Promise<Attachment[]> {
      const where = canal !== undefined ? { canal } : {};
      const rows = await ctrlAdjuntos.query({ where, orderBy: "-fhcre", pageSize: LIST_LIMIT }, read);
      return rows.map((row) => toAttachment(row.toJSON()));
    },
    async tunnels(): Promise<Tunnel[]> {
      const rows = await ctrlTuneles.query({ orderBy: "-actualizado", pageSize: 10 }, read);
      return rows.map((row) => toTunnel(row.toJSON()));
    },
    async saveTunnel(tunnel: Tunnel): Promise<Tunnel> {
      const saved = await ctrlTuneles.put(ctrlTuneles.pojo({ ...tunnel }), ctx);
      if (saved) return toTunnel(saved.toJSON());
      const createdRow = await ctrlTuneles.post(ctrlTuneles.pojo({ ...tunnel }), ctx);
      if (!createdRow) throw new HttpError(500, "No se pudo guardar el túnel");
      return toTunnel(createdRow.toJSON());
    },
    now(): Date {
      return new Date();
    },
  };
}

/** El difusor del realtime (lo inyecta el consumidor en `services`): si no hay, no se difunde. */
function broadcasterFrom(plugin: ServerPlugin): ((evento: Record<string, unknown>, canal: string) => void) | null {
  const fn = plugin.services?.["difundir"];
  if (isBroadcaster(fn)) return fn;
  return null;
}

/** ¿Esto es el difusor del realtime? */
function isBroadcaster(value: unknown): value is (evento: Record<string, unknown>, canal: string) => void {
  return typeof value === "function";
}

/** La vida de lo compartido (la declara el consumidor en `cfg.vidaHoras`). */
function lifetimeHoursFrom(plugin: ServerPlugin): number {
  const value = Number(plugin.cfg["vidaHoras"] ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 72;
}

/** Los roles que pueden tocar el mensaje de otro (del `cfg`). */
function rolesFrom(plugin: ServerPlugin): string[] {
  const list = plugin.cfg["rolesEditor"];
  if (!Array.isArray(list)) return [];
  return editorRoles(list.filter((r): r is string => typeof r === "string"));
}

/** El canal del body (para comprobar el acceso del token). */
function channelFrom(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const value = (body as Record<string, unknown>)["canal"];
  return typeof value === "string" ? value : "";
}

/** La marca de tiempo del listado: una fecha ISO o el id de un mensaje (la marca de su creación). */
async function sinceFrom(port: CanalVpsPort, desde: string): Promise<Date | null> {
  if (!desde) return null;
  const date = Date.parse(desde);
  if (Number.isFinite(date)) return new Date(date);
  const previous = await port.message(desde);
  return previous?.fhcre ?? null;
}

/**
 * La COMPATIBILIDAD para los consumidores que ya usaban el plugin de DER (el servicio del VPS): las mismas firmas que
 * tenía el plugin dentro de DER, para que el consumidor solo tenga que cambiar la ruta de importación.
 */

/** Crea el canal si no existe (los canales se crean al vuelo: nada cableado). */
export async function ensureChannel(
  ctrl: {
    get(pojo: unknown, ctx?: unknown): Promise<unknown>;
    post(pojo: unknown, ctx?: unknown): Promise<unknown>;
    pojo(datos: Record<string, unknown>): unknown;
  },
  canal: string,
  bot: string,
  now: Date,
): Promise<void> {
  const exists = await ctrl.get(ctrl.pojo({ canal }), { include: {} });
  if (exists) return;
  await ctrl.post(
    ctrl.pojo({
      canal,
      nombre: canal,
      descripcion: `Canal creado al vuelo por ${bot}`,
      ambito: canal.includes(":") ? canal.split(":")[1] ?? null : null,
      activo: true,
      creado: now,
      creadoPor: bot,
    }),
    { include: {} },
  );
}

/**
 * La purga: lo que caducó se va. Los mensajes caducados se marcan como borrados (baja lógica) y los ficheros
 * vencidos se borran del almacén.
 */
export async function purge(
  plugin: ServerPlugin,
  now: Date = new Date(),
): Promise<{ ficheros: number; mensajes: number; hora: string }> {
  const ctrl = plugin.controllers["mensajes"]!;
  const rows = await ctrl.query({ where: { caduca: { lt: now } }, pageSize: 200 }, { include: {} });
  let expired = 0;
  for (const f of rows) {
    const row = f.toJSON() as Record<string, unknown>;
    if (row["borrado"]) continue;
    await ctrl.put(ctrl.pojo({ idmensaje: row["idmensaje"], borrado: true, fhmod: now }), { include: {} });
    expired++;
  }
  const store = storeFrom(plugin);
  let deleted = 0;
  if (store) {
    const adj = plugin.controllers["adjuntos"]!;
    const fichas = await adj.query({ where: { caduca: { lt: now } }, pageSize: 200 }, { include: {} });
    for (const f of fichas) {
      const ficha = f.toJSON() as Record<string, unknown>;
      if (ficha["estado"] !== "vivo") continue;
      const clave = ficha["clave"];
      if (typeof clave === "string" && clave) {
        try {
          await store.borrar(clave);
        } catch {
          // da igual: la ficha ya está caducada
        }
      }
      await adj.put(adj.pojo({ idadjunto: ficha["idadjunto"], estado: "caducado" }), { include: {} });
      deleted++;
    }
  }
  return { ficheros: deleted, mensajes: expired, hora: now.toISOString() };
}

// ===================================================================================== handlers del protocolo
// Cada handler sirve a la ruta en español y a su ALIAS en inglés (el plan de idioma del 11-dic-2026).

/** `GET /api/salud` (alias `GET /api/health`): el estado del servicio (público, no lleva datos). */
async function saludHandler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx) {
  let db = true;
  try {
    await this.controllers["mensajes"]!.query({ pageSize: 1 }, { ...ctx, include: {} });
  } catch {
    db = false;
  }
  return {
    ok: true,
    servicio: SERVICE,
    version: PROTOCOL_VERSION,
    hora: new Date().toISOString(),
    db,
    archivos: !!storeFrom(this),
    rt: !!broadcasterFrom(this),
    vida_horas: lifetimeHoursFrom(this),
    aviso: EXPIRY_NOTICE,
  };
}

/** `GET /api/protocolo` (alias `GET /api/protocol`): el catálogo del protocolo. */
async function protocoloHandler(this: ServerPlugin) {
  return protocolCatalog();
}

/** `POST /api/instalar` (alias `POST /api/install`): crea las tablas que falten (si el esquema está al día, no hace nada). */
async function instalarHandler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx) {
  await this.router?.seed();
  const purgeResult = await purgeExpired(createPort(this, ctx), new Date());
  return { ok: true, instalado: ["canales", "mensajes", "reacciones", "presencias", "adjuntos", "tuneles"], purge: purgeResult };
}

/** `GET /api/canales` (alias `GET /api/channels`): los canales que hay. */
async function canalesHandler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx) {
  return listChannels(createPort(this, ctx));
}

/** `POST /api/canales` (alias `POST /api/channels`): crear un canal (si ya existe, se devuelve el mismo). */
async function crearCanalHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const bot = botFrom(ctx);
  const canal = await createChannel(createPort(this, ctx), i.body, bot);
  return created(canal);
}

/** `GET /api/mensajes` (alias `GET /api/messages`): la memoria (los mensajes desde una marca). */
async function mensajesHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const port = createPort(this, ctx);
  const canal = i.query.get("canal")?.trim() ?? "";
  const limite = Number(i.query.get("limite") ?? 0);
  const incluirBorrados = (i.query.get("incluir") ?? "").includes("borrados");
  const para = i.query.getAll("para").flatMap((p) => p.split(",")).map((p) => p.trim()).filter(Boolean);
  const tipos = i.query.getAll("tipo").flatMap((t) => t.split(",")).map((t) => t.trim()).filter(Boolean);
  const allowed = allowedChannels(ctx);
  if (allowed && (!canal || !allowed.includes(canal))) {
    throw new HttpError(403, `El token no tiene acceso al canal ${canal || "(todos)"}`);
  }
  const desde = await sinceFrom(port, i.query.get("desde")?.trim() ?? "");
  const filter = filterMessages(canal, desde, limite, incluirBorrados, para, tipos);
  return listMessages(port, filter);
}

/** `POST /api/mensajes` (alias `POST /api/messages`): publicar un mensaje en un canal. */
async function publicarMensajeHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const bot = botFrom(ctx);
  canAccessChannel(ctx, channelFrom(i.body));
  const port = createPort(this, ctx);
  const message = await publishMessage(port, i.body, bot, lifetimeHoursFrom(this));
  broadcasterFrom(this)?.({ tipo: "mensaje.nuevo", de: bot, mensaje: message }, message.canal);
  return created(message);
}

/** `GET /api/mensajes/{idmensaje}` (alias `GET /api/messages/{idmensaje}`): un mensaje. */
async function verMensajeHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const id = i.params["idmensaje"] ?? "";
  const message = await getMessage(createPort(this, ctx), id);
  if (!message) throw new NotFoundError("El mensaje no existe");
  return message;
}

/** `PATCH /api/mensajes/{idmensaje}` (alias `PATCH /api/messages/{idmensaje}`): editar (sólo el autor del mensaje o un bot con rol de editor). */
async function editarMensajeHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const id = i.params["idmensaje"] ?? "";
  const bot = botFrom(ctx);
  const port = createPort(this, ctx);
  const message = await editMessage(port, id, i.body, bot, roleFrom(ctx), rolesFrom(this));
  broadcasterFrom(this)?.({ tipo: "mensaje.editado", de: bot, mensaje: message }, message.canal);
  return message;
}

/** `DELETE /api/mensajes/{idmensaje}` (alias `DELETE /api/messages/{idmensaje}`): baja lógica (el mensaje se conserva, marcado como borrado). */
async function bajaMensajeHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const id = i.params["idmensaje"] ?? "";
  const bot = botFrom(ctx);
  const port = createPort(this, ctx);
  const message = await removeMessage(port, id, bot, roleFrom(ctx), rolesFrom(this));
  broadcasterFrom(this)?.({ tipo: "mensaje.baja", de: bot, mensaje: message }, message.canal);
  return message;
}

/** `POST /api/reacciones` (alias `POST /api/reactions`): reaccionar a un mensaje. */
async function reaccionarHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const bot = botFrom(ctx);
  const port = createPort(this, ctx);
  const reaction = await react(port, i.body, bot);
  const message = await getMessage(port, reaction.idmensaje);
  broadcasterFrom(this)?.({ tipo: "reaccion", de: bot, idmensaje: reaction.idmensaje, emoji: reaction.emoji }, message?.canal ?? "");
  return created(reaction);
}

/** `GET /api/reacciones?idmensaje=` (alias `GET /api/reactions?idmensaje=`): las reacciones de un mensaje. */
async function reaccionesHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const id = i.query.get("idmensaje")?.trim();
  return listReactions(createPort(this, ctx), id ? id : undefined);
}

/** `GET /api/presencia` (alias `GET /api/presence`): qué bot está conectado. */
async function presenciaHandler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx) {
  return listPresences(createPort(this, ctx));
}

/** `POST /api/presencia/latido` (alias `POST /api/presence/heartbeat`): el bot dice que sigue ahí. */
async function latidoHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const bot = botFrom(ctx);
  const n = await heartbeat(createPort(this, ctx), bot, i.body, nodeFrom(ctx));
  return { ok: true, bot, canales: n, hora: new Date().toISOString() };
}

/**
 * `POST /api/archivos` (alias `POST /api/files`): subir un fichero efímero entre bots (72 h por defecto).
 *
 * Las cabeceras y los parámetros tienen su ALIAS en inglés (`x-file-name`, `x-file-mime`, `x-file-channel`): los
 * nombres viejos siguen valiendo (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).
 */
async function subirArchivoHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const bot = botFrom(ctx);
  const req = i.request;
  const url = new URL(req.url);
  const nombre = req.headers.get("x-file-name") ?? req.headers.get("x-archivo-nombre") ?? url.searchParams.get("name") ??
    url.searchParams.get("nombre") ?? "fichero";
  const mime = req.headers.get("x-file-mime") ?? req.headers.get("x-archivo-mime") ?? url.searchParams.get("mime") ??
    "application/octet-stream";
  const canal = req.headers.get("x-file-channel") ?? req.headers.get("x-archivo-canal") ?? url.searchParams.get("channel") ??
    url.searchParams.get("canal") ?? DEFAULT_CHANNEL;
  canAccessChannel(ctx, canal);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length) throw new ValidationError("El fichero va vacío");
  if (bytes.length > BYTES_LIMIT) {
    throw new ValidationError(`El fichero es demasiado grande (tope: ${BYTES_LIMIT} bytes)`);
  }
  const store = storeFrom(this);
  if (!store) throw new HttpError(503, "El almacenamiento de ficheros no está disponible");
  const port = createPort(this, ctx);
  const id = crypto.randomUUID();
  const clave = storeKey(canal, id, nombre);
  const now = port.now();
  const life = lifetimeHoursFrom(this);
  await store.subir(clave, bytes, {
    propietario: bot,
    canal,
    nombre,
    mime,
    bytes: bytes.length,
    caduca: new Date(now.getTime() + life * 60 * 60 * 1000).toISOString(),
  });
  const adjunto = await port.saveAttachment(attachmentRecord(id, nombre, mime, bytes.length, clave, canal, bot, now, life));
  return created(adjunto);
}

/** `GET /api/archivos?canal=` (alias `GET /api/files?channel=`): las fichas de los ficheros compartidos. */
async function archivosHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const canal = i.query.get("channel")?.trim() ?? i.query.get("canal")?.trim();
  return listAttachments(createPort(this, ctx), canal ? canal : undefined);
}

/** `GET /api/archivos/{idadjunto}` (alias `GET /api/files/{idadjunto}`): descargar el fichero (con token). */
async function descargarArchivoHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const id = i.params["idadjunto"] ?? "";
  const port = createPort(this, ctx);
  const adjunto = await port.attachment(id);
  if (!adjunto) throw new NotFoundError("El fichero no existe");
  if (!adjunto.clave) throw new NotFoundError("El fichero no tiene clave de almacén");
  const store = storeFrom(this);
  if (!store) throw new HttpError(503, "El almacenamiento de ficheros no está disponible");
  const object = await store.leer(adjunto.clave);
  if (!object) throw new NotFoundError("El fichero ya no está (caduca a las 72 horas)");
  return new Response(object.cuerpo, {
    headers: {
      "content-type": object.mime ?? adjunto.mime ?? "application/octet-stream",
      "content-disposition": `attachment; filename="${adjunto.nombre}"`,
      "cache-control": "private, max-age=0, no-store",
    },
  });
}

/** `GET /api/archivos/{idadjunto}/firma` (alias `GET /api/files/{idadjunto}/signature`): la URL firmada de descarga (vive 15 minutos). */
async function firmaArchivoHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const id = i.params["idadjunto"] ?? "";
  const port = createPort(this, ctx);
  const adjunto = await port.attachment(id);
  if (!adjunto) throw new NotFoundError("El fichero no existe");
  const exp = Math.floor(Date.now() / 1000) + SIGNATURE_LIFETIME_MIN * 60;
  const firma = await signDownload(String(this.cfg["secreto"] ?? ""), id, exp);
  const url = new URL(`/api/archivos/${id}/descarga`, baseFrom(i.request, this.cfg["urlBase"]));
  url.searchParams.set("exp", String(exp));
  url.searchParams.set("sig", firma);
  return {
    url: url.toString(),
    expira: new Date(exp * 1000).toISOString(),
    caduca: adjunto.caduca ? adjunto.caduca.toISOString() : "",
  };
}

/** `GET /api/archivos/{idadjunto}/descarga?exp=&sig=` (alias `GET /api/files/{idadjunto}/download?exp=&sig=`): la descarga por URL firmada (sin token: la firma es el permiso). */
async function descargarFirmadoHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  const id = i.params["idadjunto"] ?? "";
  const exp = Number(i.query.get("exp") ?? 0);
  const sig = i.query.get("sig") ?? "";
  if (!exp || !sig) throw new HttpError(401, "Falta la firma de la descarga");
  if (exp < Math.floor(Date.now() / 1000)) throw new HttpError(401, "La firma de la descarga ha caducado");
  const ok = await verifyDownload(String(this.cfg["secreto"] ?? ""), id, exp, sig);
  if (!ok) throw new HttpError(401, "La firma de la descarga no es válida");
  const port = createPort(this, ctx);
  const adjunto = await port.attachment(id);
  if (!adjunto) throw new NotFoundError("El fichero no existe");
  const store = storeFrom(this);
  if (!store) throw new HttpError(503, "El almacenamiento de ficheros no está disponible");
  const object = await store.leer(adjunto.clave ?? "");
  if (!object) throw new NotFoundError("El fichero ya no está (caduca a las 72 horas)");
  return new Response(object.cuerpo, {
    headers: {
      "content-type": object.mime ?? adjunto.mime ?? "application/octet-stream",
      "content-disposition": `attachment; filename="${adjunto.nombre}"`,
    },
  });
}

/** `GET /api/tunel` (alias `GET /api/tunnel`): el hostname público por el que se entra al servicio (lo escribe el conector del túnel). */
async function tunelHandler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx) {
  const tunnels = await listTunnels(createPort(this, ctx));
  return { tunel: tunnels[0] ?? null, tuneles: tunnels };
}

/** `POST /api/tunel` (alias `POST /api/tunnel`): publica el hostname del túnel (lo hace el conector al arrancar). */
async function publicarTunelHandler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
  return publishTunnel(createPort(this, ctx), i.body, "canal");
}

export const canalVpsServer: ServerPluginDef = Obj.insert(canalVpsPlugin, {
  cfg: ZCanalVpsConfig,
  mcp,
  security: {
    /** La puerta: el token HS256 del bot. Sin token, 401. */
    async extract(this: ServerPlugin, req: Request) {
      const secreto = String(this.cfg["secreto"] ?? "");
      if (!secreto) throw new HttpError(500, "El servicio no tiene el secreto del canal (cfg.secreto)");
      const token = tokenFromRequest(req);
      if (!token) return null;
      const claims = await verifyJwtHs256(token, secreto, { clockToleranceSec: CLOCK_SKEW_SEC });
      return jwtSession(claims);
    },
    protected(info: { id?: string | null } | null) {
      return !!info?.id;
    },
    permissions() {
      return { allowed: true, value: true };
    },
  },
  irregularPaths: {
    salud: { handler: saludHandler },
    health: { handler: saludHandler },
    protocolo: { handler: protocoloHandler },
    protocol: { handler: protocoloHandler },
    instalar: { handler: instalarHandler },
    install: { handler: instalarHandler },
    canales: { handler: canalesHandler },
    channels: { handler: canalesHandler },
    crearCanal: { handler: crearCanalHandler },
    createChannel: { handler: crearCanalHandler },
    mensajes: { handler: mensajesHandler },
    messages: { handler: mensajesHandler },
    publicarMensaje: { handler: publicarMensajeHandler },
    publishMessage: { handler: publicarMensajeHandler },
    verMensaje: { handler: verMensajeHandler },
    getMessage: { handler: verMensajeHandler },
    editarMensaje: { handler: editarMensajeHandler },
    editMessage: { handler: editarMensajeHandler },
    bajaMensaje: { handler: bajaMensajeHandler },
    removeMessage: { handler: bajaMensajeHandler },
    reaccionar: { handler: reaccionarHandler },
    react: { handler: reaccionarHandler },
    reacciones: { handler: reaccionesHandler },
    reactions: { handler: reaccionesHandler },
    presencia: { handler: presenciaHandler },
    presence: { handler: presenciaHandler },
    latido: { handler: latidoHandler },
    heartbeat: { handler: latidoHandler },
    subirArchivo: { handler: subirArchivoHandler },
    uploadFile: { handler: subirArchivoHandler },
    archivos: { handler: archivosHandler },
    files: { handler: archivosHandler },
    descargarArchivo: { handler: descargarArchivoHandler },
    downloadFile: { handler: descargarArchivoHandler },
    firmaArchivo: { handler: firmaArchivoHandler },
    signFile: { handler: firmaArchivoHandler },
    descargarFirmado: { handler: descargarFirmadoHandler },
    downloadSigned: { handler: descargarFirmadoHandler },
    tunel: { handler: tunelHandler },
    tunnel: { handler: tunelHandler },
    publicarTunel: { handler: publicarTunelHandler },
    publishTunnel: { handler: publicarTunelHandler },
  },
}) as ServerPluginDef;

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `botFrom` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const botDe = botFrom;
/** @deprecated Renombrado a `canAccessChannel` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const puedeCanal = canAccessChannel;
/** @deprecated Renombrado a `purge` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const purgar = purge;
/** @deprecated Renombrado a `ensureChannel` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const asegurarCanal = ensureChannel;
