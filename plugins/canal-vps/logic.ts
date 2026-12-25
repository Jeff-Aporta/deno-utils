/**
 * logic.ts — la LÓGICA DE NEGOCIO del canal propio: pura, sin HTTP y sin base de datos.
 *
 * Cada función habla con el almacenamiento por el PUERTO (`CanalVpsPort`, en `schemas.ts`): así las reglas se prueban
 * sin levantar un API y el servidor (`server.ts`) sólo cablea.
 *
 * LAS REGLAS:
 *   · publicar: el autor es el bot (el token), el canal se crea al vuelo, el mensaje caduca (vidaHoras) y no puede ir
 *     vacío (texto o adjunto).
 *   · editar: sólo el autor (o un bot con un rol de `cfg.rolesEditor`); se guarda el texto nuevo y la fecha de cambio.
 *   · baja: es una BAJA LÓGICA (el mensaje queda con `borrado`); el mismo permiso que editar.
 *   · reaccionar: se comprueba que el mensaje existe; la reacción es del bot del token.
 *   · presencia: el latido renueva el último contacto (y crea la presencia si el bot aún no tenía fila).
 *   · adjuntos: la ficha de lo ya subido al almacén del consumidor, con su caducidad.
 *   · caducidad: lo que venció se marca como borrado (baja lógica) y los ficheros vencidos se borran del almacén.
 */
import { HttpError, NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { z } from "zod";
import {
  type Attachment,
  ATTACHMENT_STATE,
  type Canal,
  type CanalVpsPort,
  DEFAULT_MESSAGES_LIMIT,
  type ListMessagesFilter,
  type Message,
  MESSAGE_TYPE,
  MESSAGES_LIMIT,
  type Presence,
  PRESENCE_STATE,
  PRESENCE_WINDOW_MS,
  type PresenceView,
  type Reaction,
  type Tunnel,
  ZCanal,
  ZEdit,
  ZHeartbeat,
  ZPublish,
  ZReact,
  ZTunnel,
} from "./schemas.ts";

/** Valida con un Zod y lanza 400 con el detalle. */
function validado<T>(zod: z.ZodType<T>, valor: unknown): T {
  const r = zod.safeParse(valor ?? {});
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

/** El bot del token: sin bot no se publica ni se edita. */
export function checkBot(bot: string): string {
  if (!bot) throw new HttpError(401, "Este endpoint exige el token del bot (Authorization: Bearer)");
  return bot;
}

/** Los roles que pueden tocar el mensaje de otro (del `cfg`, en minúsculas). */
export function editorRoles(list: readonly string[]): string[] {
  return list.map((r) => r.toLowerCase());
}

/** ¿Puede este bot tocar el mensaje de otro, según su rol? */
export function canEditWithRole(bot: string, author: string, role: string, rolesEditor: readonly string[]): boolean {
  if (bot === author) return true;
  return rolesEditor.includes(role.toLowerCase());
}

/** El instante en que caduca lo creado ahora (la vida la declara el consumidor en `cfg.vidaHoras`). */
export function expiry(now: Date, lifetimeHours: number): Date {
  return new Date(now.getTime() + lifetimeHours * 60 * 60 * 1000);
}

/** ¿Esta fecha ya venció? */
export function isExpired(date: Date | null, now: Date): boolean {
  if (!date) return false;
  return date.getTime() <= now.getTime();
}

/** El filtro del listado de mensajes, ya normalizado (el tope duro es `MESSAGES_LIMIT`). */
export function filterMessages(
  canal: string | null,
  desde: Date | null,
  limite: number,
  incluirBorrados: boolean,
  para: string[],
  tipos: string[],
): ListMessagesFilter {
  const top = Number.isFinite(limite) ? Math.min(Math.max(Math.trunc(limite), 1), MESSAGES_LIMIT) : DEFAULT_MESSAGES_LIMIT;
  return { canal: canal && canal.trim() ? canal.trim() : null, desde, limite: top, incluirBorrados, para, tipos };
}

/** El canal por su nombre (`null` si no existe). */
export function getChannel(port: CanalVpsPort, canal: string): Promise<Canal | null> {
  return port.channel(canal);
}

/** Los canales que hay. */
export function listChannels(port: CanalVpsPort): Promise<Canal[]> {
  return port.channels();
}

/** Crea el canal si no existe (los canales se crean al vuelo: nada cableado). */
export async function ensureChannel(port: CanalVpsPort, canal: string, bot: string): Promise<Canal> {
  const existing = await port.channel(canal);
  if (existing) return existing;
  const now = port.now();
  const nuevo: Canal = {
    canal,
    nombre: canal,
    descripcion: null,
    ambito: scopeFrom(canal),
    activo: true,
    creado: now,
    creadoPor: bot,
  };
  return port.saveChannel(nuevo);
}

/** El ámbito que se deduce del nombre del canal (`algo:ambito` → `ambito`). */
export function scopeFrom(canal: string): string | null {
  if (!canal.includes(":")) return null;
  const parts = canal.split(":");
  const scope = parts.length > 1 ? parts[parts.length - 1] : null;
  return scope ? scope : null;
}

/** Crea un canal (si ya existe, se devuelve el mismo). */
export async function createChannel(port: CanalVpsPort, entry: unknown, bot: string): Promise<Canal> {
  const input = validado(ZCanal, entry);
  const existing = await port.channel(input.canal);
  if (existing) return existing;
  const now = port.now();
  const canal: Canal = {
    canal: input.canal,
    nombre: input.nombre ?? input.canal,
    descripcion: input.descripcion ?? null,
    ambito: input.ambito ?? scopeFrom(input.canal),
    activo: true,
    creado: now,
    creadoPor: bot,
  };
  return port.saveChannel(canal);
}

/** Publica un mensaje: el autor es el bot del token, el canal se crea al vuelo y el mensaje caduca. */
export async function publishMessage(port: CanalVpsPort, entry: unknown, bot: string, lifetimeHours: number): Promise<Message> {
  const input = validado(ZPublish, entry);
  if (!input.texto && !(input.adjuntos?.length)) throw new ValidationError("El mensaje va vacío: pon texto o un adjunto");
  await ensureChannel(port, input.canal, bot);
  const now = port.now();
  const message: Message = {
    idmensaje: crypto.randomUUID(),
    canal: input.canal,
    autor: bot,
    tipo: input.tipo ?? MESSAGE_TYPE,
    texto: input.texto ?? "",
    adjuntos: input.adjuntos ?? [],
    para: input.para ?? [],
    fhcre: now,
    fhmod: now,
    borrado: false,
    caduca: expiry(now, lifetimeHours),
    jmeta: input.meta ?? null,
  };
  return port.saveMessage(message);
}

/** Los mensajes que cumplen el filtro (los trae el puerto ya filtrados y ordenados). */
export function listMessages(port: CanalVpsPort, filter: ListMessagesFilter): Promise<Message[]> {
  return port.listMessages(filter);
}

/** Un mensaje por su id (`null` si no existe o está dado de baja). */
export async function getMessage(port: CanalVpsPort, idmensaje: string): Promise<Message | null> {
  const message = await port.message(idmensaje);
  if (!message || message.borrado) return null;
  return message;
}

/** Edita un mensaje: sólo su autor (o un bot con rol de editor) y la fecha de cambio. */
export async function editMessage(
  port: CanalVpsPort,
  idmensaje: string,
  entry: unknown,
  bot: string,
  role: string,
  rolesEditor: readonly string[],
): Promise<Message> {
  const input = validado(ZEdit, entry);
  const current = await port.message(idmensaje);
  if (!current || current.borrado) throw new NotFoundError("El mensaje no existe");
  if (!canEditWithRole(bot, current.autor, role, rolesEditor)) {
    throw new HttpError(403, "Sólo el autor del mensaje puede editarlo");
  }
  if (input.texto === undefined && input.tipo === undefined) throw new ValidationError("No hay nada que editar");
  const now = port.now();
  const message: Message = {
    ...current,
    texto: input.texto ?? current.texto ?? "",
    tipo: input.tipo ?? current.tipo,
    fhmod: now,
  };
  return port.saveMessage(message);
}

/** Da de baja un mensaje (baja lógica: el mensaje se conserva, marcado como borrado). */
export async function removeMessage(
  port: CanalVpsPort,
  idmensaje: string,
  bot: string,
  role: string,
  rolesEditor: readonly string[],
): Promise<Message> {
  const current = await port.message(idmensaje);
  if (!current || current.borrado) throw new NotFoundError("El mensaje no existe");
  if (!canEditWithRole(bot, current.autor, role, rolesEditor)) {
    throw new HttpError(403, "Sólo el autor del mensaje puede darle de baja");
  }
  const now = port.now();
  return port.saveMessage({ ...current, borrado: true, fhmod: now });
}

/** Reacciona a un mensaje (el mensaje ha de existir). */
export async function react(port: CanalVpsPort, entry: unknown, bot: string): Promise<Reaction> {
  const input = validado(ZReact, entry);
  const message = await port.message(input.idmensaje);
  if (!message) throw new NotFoundError("El mensaje no existe");
  const now = port.now();
  const reaction: Reaction = {
    idreaccion: crypto.randomUUID(),
    idmensaje: input.idmensaje,
    bot,
    emoji: input.emoji,
    fhcre: now,
  };
  return port.saveReaction(reaction);
}

/** Las reacciones de un mensaje (o todas, si no se dice cuál). */
export function listReactions(port: CanalVpsPort, idmensaje?: string | undefined): Promise<Reaction[]> {
  return port.reactions(idmensaje);
}

/** La presencia vista por la API (con `en_linea` calculado: el último latido es reciente). */
export async function listPresences(port: CanalVpsPort): Promise<PresenceView[]> {
  const now = port.now();
  const limit = now.getTime() - PRESENCE_WINDOW_MS;
  const rows = await port.presences();
  return rows.map((f) => ({
    ...f,
    en_linea: !!f.fhultimo && f.fhultimo.getTime() >= limit && f.estado === PRESENCE_STATE,
  }));
}

/** El latido del bot: renueva su último contacto en los canales indicados (o en los suyos). */
export async function heartbeat(port: CanalVpsPort, bot: string, entry: unknown, nodo: string | null): Promise<number> {
  const input = validado(ZHeartbeat, entry);
  const now = port.now();
  const rows = await port.presences();
  const mine = rows.filter((f) => f.bot === bot);
  const canales = input.canales?.length ? input.canales : mine.map((f) => f.canal);
  for (const canal of canales) {
    const current = mine.find((f) => f.canal === canal);
    const presence: Presence = {
      bot,
      canal,
      estado: PRESENCE_STATE,
      nodo: current?.nodo ?? nodo,
      fhconexion: current?.fhconexion ?? now,
      fhultimo: now,
    };
    await port.savePresence(presence);
  }
  return canales.length;
}

/** La ficha de un fichero ya subido al almacén del consumidor. */
export function attachmentRecord(
  idadjunto: string,
  nombre: string,
  mime: string,
  bytes: number,
  clave: string,
  canal: string,
  propietario: string,
  now: Date,
  lifetimeHours: number,
): Attachment {
  return {
    idadjunto,
    nombre,
    mime,
    bytes,
    clave,
    canal,
    propietario,
    fhcre: now,
    caduca: expiry(now, lifetimeHours),
    estado: ATTACHMENT_STATE,
  };
}

/** Los adjuntos (opcionalmente los de un canal). */
export function listAttachments(port: CanalVpsPort, canal?: string | undefined): Promise<Attachment[]> {
  return port.attachments(canal);
}

/** Los túneles (los más recientes primero). */
export function listTunnels(port: CanalVpsPort): Promise<Tunnel[]> {
  return port.tunnels();
}

/** Publica el hostname del túnel (lo hace el conector del túnel al arrancar). */
export function publishTunnel(port: CanalVpsPort, entry: unknown, idtunelPorDefecto: string): Promise<Tunnel> {
  const input = validado(ZTunnel, entry);
  const now = port.now();
  const idtunel = input.idtunel ?? idtunelPorDefecto;
  const tunnel: Tunnel = { idtunel, hostname: input.hostname, actualizado: now };
  return port.saveTunnel(tunnel);
}

/**
 * La purga de lo caducado: los mensajes vencidos se dan de baja (baja lógica) y los adjuntos vencidos se marcan.
 * (Los BYTES los borra el servidor del almacén del consumidor: eso es cosa del sistema de ficheros.)
 */
export async function purgeExpired(port: CanalVpsPort, now: Date): Promise<{ mensajes: number; adjuntos: number }> {
  let mensajes = 0;
  const filter = filterMessages(null, null, MESSAGES_LIMIT, true, [], []);
  const rows = await port.listMessages(filter);
  for (const row of rows) {
    if (row.borrado) continue;
    if (!isExpired(row.caduca, now)) continue;
    await port.saveMessage({ ...row, borrado: true, fhmod: now });
    mensajes++;
  }
  let adjuntos = 0;
  const fichas = await port.attachments();
  for (const ficha of fichas) {
    if (ficha.estado !== ATTACHMENT_STATE) continue;
    if (!isExpired(ficha.caduca, now)) continue;
    await port.saveAttachment({ ...ficha, estado: "caducado" });
    adjuntos++;
  }
  return { mensajes, adjuntos };
}
