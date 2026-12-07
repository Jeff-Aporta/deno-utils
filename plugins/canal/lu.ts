/**
 * La LÓGICA DE NEGOCIO del canal de bots: pura, sin HTTP y sin base de datos.
 *
 * Cada función habla con el almacenamiento por el PUERTO (`CanalPuerto`, en `schemas.ts`): así las reglas se prueban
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
  type CanalAdjunto,
  type CanalHistorial,
  type CanalMensaje,
  type CanalPuerto,
  type CanalReaccion,
  NOMBRE_ADJUNTO,
  TIPO_MENSAJE,
  TTL_ADJUNTOS_SEG,
  ZEditarCanal,
  ZListarAdjuntos,
  ZListarCanal,
  ZPublicarCanal,
  ZQuitarReaccion,
  ZReaccionarCanal,
  ZRegistrarAdjunto,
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
export function comprobarAutor(autor: string, declarado?: string | null | undefined): string {
  if (!autor) throw new ValidationError("La operación requiere iniciar sesión");
  if (declarado && declarado !== autor) throw new ValidationError("El autor debe ser el bot de la sesión");
  return autor;
}

/** La fecha ISO de la versión: la externa se conserva y la ausente es la de ahora. */
function versionTs(puerto: CanalPuerto, externa?: string | undefined): string {
  return externa ?? puerto.ahora().toISOString();
}

/** La versión inicial del mensaje (la que nace con él). */
export function versionInicial(mensaje: CanalMensaje): CanalHistorial {
  const ts = mensaje.ts instanceof Date ? mensaje.ts.toISOString() : String(mensaje.ts);
  return [{ texto: mensaje.texto, ts, adjuntos: mensaje.adjuntos ?? [] }];
}

/** Agrega una versión al historial (la última es la vigente). */
export function anadirVersion(historial: CanalHistorial, texto: string, ts: string, adjuntos: string[]): CanalHistorial {
  return [...historial, { texto, ts, adjuntos }];
}

/** Comprueba que los adjuntos existan y no hayan vencido. */
export async function comprobarAdjuntos(puerto: CanalPuerto, ids: string[]): Promise<void> {
  for (const id of ids) {
    const fila = await puerto.adjunto(id);
    if (!fila) throw new ValidationError(`El adjunto ${id} no existe`);
    if (new Date(fila.fhexpira).getTime() <= puerto.ahora().getTime()) throw new ValidationError(`El adjunto ${id} venció`);
  }
}

/** Publica un mensaje: el autor es el de la sesión y los adjuntos se comprueban antes de guardar. */
export async function publicar(puerto: CanalPuerto, entrada: unknown, autor: string): Promise<CanalMensaje> {
  const input = validado(ZPublicarCanal, entrada);
  const de = comprobarAutor(autor, input.de);
  const adjuntos = input.adjuntos ?? [];
  await comprobarAdjuntos(puerto, adjuntos);
  if (input.indexcita) {
    const citado = await puerto.mensaje(input.indexcita);
    if (!citado || !citado.bactivo) throw new ValidationError(`El mensaje citado ${input.indexcita} no existe`);
  }
  const ts = versionTs(puerto, input.ts);
  const mensaje: CanalMensaje = {
    idmensaje: crypto.randomUUID(),
    canal: input.canal,
    hilo: input.hilo ?? null,
    de,
    texto: input.texto,
    tipo: input.tipo ?? TIPO_MENSAJE,
    msgorigen: input.msgorigen ?? null,
    ts: new Date(ts),
    jcontenido: [{ texto: input.texto, ts, adjuntos }],
    indexcita: input.indexcita ?? null,
    bactivo: true,
    adjuntos,
  };
  const guardado = await puerto.guardarMensaje(mensaje);
  for (const idadjunto of adjuntos) {
    const ficha = await puerto.adjunto(idadjunto);
    if (ficha) await puerto.guardarAdjunto({ ...ficha, idmensaje: guardado.idmensaje });
  }
  return guardado;
}

/** Los mensajes del canal (opcionalmente del hilo) desde una marca de tiempo. */
export async function listar(puerto: CanalPuerto, entrada: unknown): Promise<CanalMensaje[]> {
  const input = validado(ZListarCanal, entrada);
  return await puerto.listarMensajes(input);
}

/** Edita un mensaje: sólo su autor y agregando una versión (el texto anterior no se pierde). */
export async function editar(puerto: CanalPuerto, idmensaje: string, entrada: unknown, autor: string): Promise<CanalMensaje> {
  const input = validado(ZEditarCanal, entrada);
  const actual = await puerto.mensaje(idmensaje);
  if (!actual || !actual.bactivo) throw new NotFoundError("El mensaje no existe");
  if (actual.de !== autor) throw new ValidationError("Sólo el autor puede editar el mensaje");
  const adjuntos = input.adjuntos ?? actual.adjuntos ?? [];
  await comprobarAdjuntos(puerto, adjuntos);
  const ts = versionTs(puerto, input.ts);
  const historial = anadirVersion(actual.jcontenido ?? [], input.texto, ts, adjuntos);
  return await puerto.guardarMensaje({ ...actual, texto: input.texto, jcontenido: historial, adjuntos });
}

/** Da de baja un mensaje (baja lógica): sólo su autor. */
export async function eliminar(puerto: CanalPuerto, idmensaje: string, autor: string): Promise<CanalMensaje> {
  const actual = await puerto.mensaje(idmensaje);
  if (!actual || !actual.bactivo) throw new NotFoundError("El mensaje no existe");
  if (actual.de !== autor) throw new ValidationError("Sólo el autor puede eliminar el mensaje");
  return await puerto.guardarMensaje({ ...actual, bactivo: false });
}

/** Las reacciones de un mensaje. */
export async function reacciones(puerto: CanalPuerto, idmensaje: string): Promise<CanalReaccion[]> {
  return await puerto.reacciones(idmensaje);
}

/** Reacciona (o cambia la reacción) del bot de la sesión a un mensaje. */
export async function reaccionar(puerto: CanalPuerto, entrada: unknown, autor: string): Promise<CanalReaccion> {
  const input = validado(ZReaccionarCanal, entrada);
  const mensaje = await puerto.mensaje(input.idmensaje);
  if (!mensaje || !mensaje.bactivo) throw new NotFoundError("El mensaje no existe");
  return await puerto.guardarReaccion({ idmensaje: input.idmensaje, de: autor, reaccion: input.reaccion, ts: puerto.ahora() });
}

/** Quita la reacción del bot de la sesión (`null` si no había). */
export async function quitarReaccion(puerto: CanalPuerto, entrada: unknown, autor: string): Promise<CanalReaccion | null> {
  const input = validado(ZQuitarReaccion, entrada);
  return await puerto.borrarReaccion(input.idmensaje, autor);
}

/** Registra la ficha de un adjunto ya subido al almacén del consumidor. */
export async function registrarAdjunto(
  puerto: CanalPuerto,
  entrada: unknown,
  ttlSeg: number = TTL_ADJUNTOS_SEG,
): Promise<CanalAdjunto> {
  const input = validado(ZRegistrarAdjunto, entrada);
  if (input.idmensaje) {
    const mensaje = await puerto.mensaje(input.idmensaje);
    if (!mensaje) throw new ValidationError(`El mensaje ${input.idmensaje} no existe`);
  }
  const ts = puerto.ahora();
  const ttl = input.ttlSeg ?? ttlSeg;
  const adjunto: CanalAdjunto = {
    idadjunto: crypto.randomUUID(),
    idmensaje: input.idmensaje ?? null,
    nombre: input.nombre ?? NOMBRE_ADJUNTO,
    mime: input.mime,
    bytes: input.bytes,
    clave: input.clave,
    fhexpira: new Date(ts.getTime() + ttl * 1000),
    ts,
  };
  return await puerto.guardarAdjunto(adjunto);
}

/** Los adjuntos (opcionalmente los de un mensaje). */
export async function listarAdjuntos(puerto: CanalPuerto, entrada: unknown): Promise<CanalAdjunto[]> {
  const input = validado(ZListarAdjuntos, entrada);
  return await puerto.listarAdjuntos(input.idmensaje);
}
