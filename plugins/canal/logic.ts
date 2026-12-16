/**
 * La LÓGICA DE NEGOCIO del canal de bots: pura, sin HTTP y sin base de datos.
 *
 * Cada función habla con el almacenamiento por el PUERTO (`CanalPort`, en `schemas.ts`): así las reglas se prueban
 * sin levantar un API y el servidor (`server.ts`) sólo cablea.
 *
 * LAS REGLAS:
 *   · publicar: el autor es el bot de la sesión (un `de` declarado sólo vale si es el mismo), los adjuntos han de
 *     existir y no haber vencido, y el mensaje citado ha de existir y estar activo.
 *   · editar: sólo el autor; la edición AGREGA una versión (el texto anterior nunca se pierde).
 *   · eliminar: sólo el autor; es una BAJA LÓGICA (el mensaje queda con `bactivo` false).
 *   · reaccionar: una reacción por bot y mensaje (cambiarla la actualiza).
 *   · registrar adjunto: la ficha de lo ya subido; caduca (72 h por defecto, o el `ttlSeg` de la configuración).
 */
import { NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { z } from "zod";
import {
  ATTACHMENT_NAME,
  ATTACHMENTS_TTL_SEC,
  type CanalAttachment,
  type CanalHistory,
  type CanalMessage,
  type CanalPort,
  type CanalReaction,
  MESSAGE_TYPE,
  ZEditCanal,
  ZListAttachments,
  ZListCanal,
  ZPublishCanal,
  ZReactCanal,
  ZRegisterAttachment,
  ZRemoveReaction,
} from "./schemas.ts";

/** Valida con un Zod y lanza 400 con el detalle. */
function validado<T>(zod: z.ZodType<T>, valor: unknown): T {
  const r = zod.safeParse(valor);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

/**
 * El bot de la sesión: su id no puede estar vacío y un `de` declarado sólo vale si es ESE MISMO bot (nadie publica
 * en nombre de otro).
 */
export function checkAuthor(author: string, declared?: string | null | undefined): string {
  if (!author) throw new ValidationError("La operación requiere iniciar sesión");
  if (declared && declared !== author) throw new ValidationError("El autor debe ser el bot de la sesión");
  return author;
}

/** La fecha ISO de la versión: la externa se conserva y la ausente es la de ahora. */
function versionTs(port: CanalPort, external?: string | undefined): string {
  return external ?? port.now().toISOString();
}

/** La versión inicial del mensaje (la que nace con él). */
export function initialVersion(message: CanalMessage): CanalHistory {
  const ts = message.ts instanceof Date ? message.ts.toISOString() : String(message.ts);
  return [{ texto: message.texto, ts, adjuntos: message.adjuntos ?? [] }];
}

/** Agrega una versión al historial (la última es la vigente). */
export function addVersion(history: CanalHistory, text: string, ts: string, adjuntos: string[]): CanalHistory {
  return [...history, { texto: text, ts, adjuntos }];
}

/** Comprueba que los adjuntos existan y no hayan vencido. */
export async function checkAttachments(port: CanalPort, ids: string[]): Promise<void> {
  for (const id of ids) {
    const row = await port.attachment(id);
    if (!row) throw new ValidationError(`El adjunto ${id} no existe`);
    if (new Date(row.fhexpira).getTime() <= port.now().getTime()) throw new ValidationError(`El adjunto ${id} venció`);
  }
}

/** Publica un mensaje: el autor es el de la sesión y los adjuntos se comprueban antes de guardar. */
export async function publish(port: CanalPort, entry: unknown, author: string): Promise<CanalMessage> {
  const input = validado(ZPublishCanal, entry);
  const de = checkAuthor(author, input.de);
  const adjuntos = input.adjuntos ?? [];
  await checkAttachments(port, adjuntos);
  if (input.indexcita) {
    const quoted = await port.message(input.indexcita);
    if (!quoted || !quoted.bactivo) throw new ValidationError(`El mensaje citado ${input.indexcita} no existe`);
  }
  const ts = versionTs(port, input.ts);
  const message: CanalMessage = {
    idmensaje: crypto.randomUUID(),
    canal: input.canal,
    hilo: input.hilo ?? null,
    de,
    texto: input.texto,
    tipo: input.tipo ?? MESSAGE_TYPE,
    msgorigen: input.msgorigen ?? null,
    ts: new Date(ts),
    jcontenido: [{ texto: input.texto, ts, adjuntos }],
    indexcita: input.indexcita ?? null,
    bactivo: true,
    adjuntos,
  };
  const saved = await port.saveMessage(message);
  for (const idadjunto of adjuntos) {
    const row = await port.attachment(idadjunto);
    if (row) await port.saveAttachment({ ...row, idmensaje: saved.idmensaje });
  }
  return saved;
}

/** Los mensajes del canal (opcionalmente del hilo) desde una marca de tiempo. */
export async function list(port: CanalPort, entry: unknown): Promise<CanalMessage[]> {
  const input = validado(ZListCanal, entry);
  return await port.listMessages(input);
}

/** Edita un mensaje: sólo su autor y agregando una versión (el texto anterior no se pierde). */
export async function edit(port: CanalPort, idmensaje: string, entry: unknown, author: string): Promise<CanalMessage> {
  const input = validado(ZEditCanal, entry);
  const current = await port.message(idmensaje);
  if (!current || !current.bactivo) throw new NotFoundError("El mensaje no existe");
  if (current.de !== author) throw new ValidationError("Sólo el autor puede editar el mensaje");
  const adjuntos = input.adjuntos ?? current.adjuntos ?? [];
  await checkAttachments(port, adjuntos);
  const ts = versionTs(port, input.ts);
  const history = addVersion(current.jcontenido ?? [], input.texto, ts, adjuntos);
  return await port.saveMessage({ ...current, texto: input.texto, jcontenido: history, adjuntos });
}

/** Da de baja un mensaje (baja lógica): sólo su autor. */
export async function remove(port: CanalPort, idmensaje: string, author: string): Promise<CanalMessage> {
  const current = await port.message(idmensaje);
  if (!current || !current.bactivo) throw new NotFoundError("El mensaje no existe");
  if (current.de !== author) throw new ValidationError("Sólo el autor puede eliminar el mensaje");
  return await port.saveMessage({ ...current, bactivo: false });
}

/** Las reacciones de un mensaje. */
export async function reactions(port: CanalPort, idmensaje: string): Promise<CanalReaction[]> {
  return await port.reactions(idmensaje);
}

/** Reacciona (o cambia la reacción) del bot de la sesión a un mensaje. */
export async function react(port: CanalPort, entry: unknown, author: string): Promise<CanalReaction> {
  const input = validado(ZReactCanal, entry);
  const message = await port.message(input.idmensaje);
  if (!message || !message.bactivo) throw new NotFoundError("El mensaje no existe");
  return await port.saveReaction({ idmensaje: input.idmensaje, de: author, reaccion: input.reaccion, ts: port.now() });
}

/** Quita la reacción del bot de la sesión (`null` si no había). */
export async function removeReaction(port: CanalPort, entry: unknown, author: string): Promise<CanalReaction | null> {
  const input = validado(ZRemoveReaction, entry);
  return await port.deleteReaction(input.idmensaje, author);
}

/** Registra la ficha de un adjunto ya subido al almacén del consumidor. */
export async function registerAttachment(
  port: CanalPort,
  entry: unknown,
  ttlSec: number = ATTACHMENTS_TTL_SEC,
): Promise<CanalAttachment> {
  const input = validado(ZRegisterAttachment, entry);
  if (input.idmensaje) {
    const message = await port.message(input.idmensaje);
    if (!message) throw new ValidationError(`El mensaje ${input.idmensaje} no existe`);
  }
  const ts = port.now();
  const ttl = input.ttlSeg ?? ttlSec;
  const attachment: CanalAttachment = {
    idadjunto: crypto.randomUUID(),
    idmensaje: input.idmensaje ?? null,
    nombre: input.nombre ?? ATTACHMENT_NAME,
    mime: input.mime,
    bytes: input.bytes,
    clave: input.clave,
    fhexpira: new Date(ts.getTime() + ttl * 1000),
    ts,
  };
  return await port.saveAttachment(attachment);
}

/** Los adjuntos (opcionalmente los de un mensaje). */
export async function listAttachments(port: CanalPort, entry: unknown): Promise<CanalAttachment[]> {
  const input = validado(ZListAttachments, entry);
  return await port.listAttachments(input.idmensaje);
}
