/**
 * lu.ts — la LÓGICA DE NEGOCIO del canal propio: pura, sin HTTP y sin base de datos.
 *
 * Cada función habla con el almacenamiento por el PUERTO (`CanalVpsPuerto`, en `schemas.ts`): así las reglas se prueban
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
  type Adjunto,
  type Canal,
  type CanalVpsPuerto,
  ESTADO_ADJUNTO,
  ESTADO_PRESENCIA,
  LIMITE_MENSAJES,
  LIMITE_MENSAJES_POR_DEFECTO,
  type ListarMensajesFiltro,
  type Mensaje,
  type Presencia,
  type PresenciaVista,
  type Reaccion,
  TIPO_MENSAJE,
  type Tunel,
  VENTANA_PRESENCIA_MS,
  ZCanal,
  ZEditar,
  ZLatido,
  ZPublicar,
  ZReaccionar,
  ZTunel,
} from "./schemas.ts";

/** Valida con un Zod y lanza 400 con el detalle. */
function validado<T>(zod: z.ZodType<T>, valor: unknown): T {
  const r = zod.safeParse(valor ?? {});
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

/** El bot del token: sin bot no se publica ni se edita. */
export function comprobarBot(bot: string): string {
  if (!bot) throw new HttpError(401, "Este endpoint exige el token del bot (Authorization: Bearer)");
  return bot;
}

/** Los roles que pueden tocar el mensaje de otro (del `cfg`, en minúsculas). */
export function rolesEditorDe(lista: readonly string[]): string[] {
  return lista.map((r) => r.toLowerCase());
}

/** ¿Puede este bot tocar el mensaje de otro, según su rol? */
export function puedeEditarConRol(bot: string, autor: string, rol: string, rolesEditor: readonly string[]): boolean {
  if (bot === autor) return true;
  return rolesEditor.includes(rol.toLowerCase());
}

/** El instante en que caduca lo creado ahora (la vida la declara el consumidor en `cfg.vidaHoras`). */
export function caducidad(ahora: Date, vidaHoras: number): Date {
  return new Date(ahora.getTime() + vidaHoras * 60 * 60 * 1000);
}

/** ¿Esta fecha ya venció? */
export function estaVencido(fecha: Date | null, ahora: Date): boolean {
  if (!fecha) return false;
  return fecha.getTime() <= ahora.getTime();
}

/** El filtro del listado de mensajes, ya normalizado (el tope duro es `LIMITE_MENSAJES`). */
export function filtrarMensajes(
  canal: string | null,
  desde: Date | null,
  limite: number,
  incluirBorrados: boolean,
  para: string[],
  tipos: string[],
): ListarMensajesFiltro {
  const tope = Number.isFinite(limite) ? Math.min(Math.max(Math.trunc(limite), 1), LIMITE_MENSAJES) : LIMITE_MENSAJES_POR_DEFECTO;
  return { canal: canal && canal.trim() ? canal.trim() : null, desde, limite: tope, incluirBorrados, para, tipos };
}

/** El canal por su nombre (`null` si no existe). */
export function verCanal(puerto: CanalVpsPuerto, canal: string): Promise<Canal | null> {
  return puerto.canal(canal);
}

/** Los canales que hay. */
export function listarCanales(puerto: CanalVpsPuerto): Promise<Canal[]> {
  return puerto.canales();
}

/** Crea el canal si no existe (los canales se crean al vuelo: nada cableado). */
export async function asegurarCanal(puerto: CanalVpsPuerto, canal: string, bot: string): Promise<Canal> {
  const existente = await puerto.canal(canal);
  if (existente) return existente;
  const ahora = puerto.ahora();
  const nuevo: Canal = {
    canal,
    nombre: canal,
    descripcion: null,
    ambito: ambitoDe(canal),
    activo: true,
    creado: ahora,
    creadoPor: bot,
  };
  return puerto.guardarCanal(nuevo);
}

/** El ámbito que se deduce del nombre del canal (`algo:ambito` → `ambito`). */
export function ambitoDe(canal: string): string | null {
  if (!canal.includes(":")) return null;
  const partes = canal.split(":");
  const ambito = partes.length > 1 ? partes[partes.length - 1] : null;
  return ambito ? ambito : null;
}

/** Crea un canal (si ya existe, se devuelve el mismo). */
export async function crearCanal(puerto: CanalVpsPuerto, entrada: unknown, bot: string): Promise<Canal> {
  const input = validado(ZCanal, entrada);
  const existente = await puerto.canal(input.canal);
  if (existente) return existente;
  const ahora = puerto.ahora();
  const canal: Canal = {
    canal: input.canal,
    nombre: input.nombre ?? input.canal,
    descripcion: input.descripcion ?? null,
    ambito: input.ambito ?? ambitoDe(input.canal),
    activo: true,
    creado: ahora,
    creadoPor: bot,
  };
  return puerto.guardarCanal(canal);
}

/** Publica un mensaje: el autor es el bot del token, el canal se crea al vuelo y el mensaje caduca. */
export async function publicarMensaje(puerto: CanalVpsPuerto, entrada: unknown, bot: string, vidaHoras: number): Promise<Mensaje> {
  const input = validado(ZPublicar, entrada);
  if (!input.texto && !(input.adjuntos?.length)) throw new ValidationError("El mensaje va vacío: pon texto o un adjunto");
  await asegurarCanal(puerto, input.canal, bot);
  const ahora = puerto.ahora();
  const mensaje: Mensaje = {
    idmensaje: crypto.randomUUID(),
    canal: input.canal,
    autor: bot,
    tipo: input.tipo ?? TIPO_MENSAJE,
    texto: input.texto ?? "",
    adjuntos: input.adjuntos ?? [],
    para: input.para ?? [],
    fhcre: ahora,
    fhmod: ahora,
    borrado: false,
    caduca: caducidad(ahora, vidaHoras),
    jmeta: input.meta ?? null,
  };
  return puerto.guardarMensaje(mensaje);
}

/** Los mensajes que cumplen el filtro (los trae el puerto ya filtrados y ordenados). */
export function listarMensajes(puerto: CanalVpsPuerto, filtro: ListarMensajesFiltro): Promise<Mensaje[]> {
  return puerto.listarMensajes(filtro);
}

/** Un mensaje por su id (`null` si no existe o está dado de baja). */
export async function verMensaje(puerto: CanalVpsPuerto, idmensaje: string): Promise<Mensaje | null> {
  const mensaje = await puerto.mensaje(idmensaje);
  if (!mensaje || mensaje.borrado) return null;
  return mensaje;
}

/** Edita un mensaje: sólo su autor (o un bot con rol de editor) y la fecha de cambio. */
export async function editarMensaje(
  puerto: CanalVpsPuerto,
  idmensaje: string,
  entrada: unknown,
  bot: string,
  rol: string,
  rolesEditor: readonly string[],
): Promise<Mensaje> {
  const input = validado(ZEditar, entrada);
  const actual = await puerto.mensaje(idmensaje);
  if (!actual || actual.borrado) throw new NotFoundError("El mensaje no existe");
  if (!puedeEditarConRol(bot, actual.autor, rol, rolesEditor)) {
    throw new HttpError(403, "Sólo el autor del mensaje puede editarlo");
  }
  if (input.texto === undefined && input.tipo === undefined) throw new ValidationError("No hay nada que editar");
  const ahora = puerto.ahora();
  const mensaje: Mensaje = {
    ...actual,
    texto: input.texto ?? actual.texto ?? "",
    tipo: input.tipo ?? actual.tipo,
    fhmod: ahora,
  };
  return puerto.guardarMensaje(mensaje);
}

/** Da de baja un mensaje (baja lógica: el mensaje se conserva, marcado como borrado). */
export async function bajaMensaje(
  puerto: CanalVpsPuerto,
  idmensaje: string,
  bot: string,
  rol: string,
  rolesEditor: readonly string[],
): Promise<Mensaje> {
  const actual = await puerto.mensaje(idmensaje);
  if (!actual || actual.borrado) throw new NotFoundError("El mensaje no existe");
  if (!puedeEditarConRol(bot, actual.autor, rol, rolesEditor)) {
    throw new HttpError(403, "Sólo el autor del mensaje puede darle de baja");
  }
  const ahora = puerto.ahora();
  return puerto.guardarMensaje({ ...actual, borrado: true, fhmod: ahora });
}

/** Reacciona a un mensaje (el mensaje ha de existir). */
export async function reaccionar(puerto: CanalVpsPuerto, entrada: unknown, bot: string): Promise<Reaccion> {
  const input = validado(ZReaccionar, entrada);
  const mensaje = await puerto.mensaje(input.idmensaje);
  if (!mensaje) throw new NotFoundError("El mensaje no existe");
  const ahora = puerto.ahora();
  const reaccion: Reaccion = {
    idreaccion: crypto.randomUUID(),
    idmensaje: input.idmensaje,
    bot,
    emoji: input.emoji,
    fhcre: ahora,
  };
  return puerto.guardarReaccion(reaccion);
}

/** Las reacciones de un mensaje (o todas, si no se dice cuál). */
export function listarReacciones(puerto: CanalVpsPuerto, idmensaje?: string | undefined): Promise<Reaccion[]> {
  return puerto.reacciones(idmensaje);
}

/** La presencia vista por la API (con `en_linea` calculado: el último latido es reciente). */
export async function listarPresencias(puerto: CanalVpsPuerto): Promise<PresenciaVista[]> {
  const ahora = puerto.ahora();
  const limite = ahora.getTime() - VENTANA_PRESENCIA_MS;
  const filas = await puerto.presencias();
  return filas.map((f) => ({
    ...f,
    en_linea: !!f.fhultimo && f.fhultimo.getTime() >= limite && f.estado === ESTADO_PRESENCIA,
  }));
}

/** El latido del bot: renueva su último contacto en los canales indicados (o en los suyos). */
export async function latido(puerto: CanalVpsPuerto, bot: string, entrada: unknown, nodo: string | null): Promise<number> {
  const input = validado(ZLatido, entrada);
  const ahora = puerto.ahora();
  const filas = await puerto.presencias();
  const mias = filas.filter((f) => f.bot === bot);
  const canales = input.canales?.length ? input.canales : mias.map((f) => f.canal);
  for (const canal of canales) {
    const actual = mias.find((f) => f.canal === canal);
    const presencia: Presencia = {
      bot,
      canal,
      estado: ESTADO_PRESENCIA,
      nodo: actual?.nodo ?? nodo,
      fhconexion: actual?.fhconexion ?? ahora,
      fhultimo: ahora,
    };
    await puerto.guardarPresencia(presencia);
  }
  return canales.length;
}

/** La ficha de un fichero ya subido al almacén del consumidor. */
export function fichaAdjunto(
  idadjunto: string,
  nombre: string,
  mime: string,
  bytes: number,
  clave: string,
  canal: string,
  propietario: string,
  ahora: Date,
  vidaHoras: number,
): Adjunto {
  return {
    idadjunto,
    nombre,
    mime,
    bytes,
    clave,
    canal,
    propietario,
    fhcre: ahora,
    caduca: caducidad(ahora, vidaHoras),
    estado: ESTADO_ADJUNTO,
  };
}

/** Los adjuntos (opcionalmente los de un canal). */
export function listarAdjuntos(puerto: CanalVpsPuerto, canal?: string | undefined): Promise<Adjunto[]> {
  return puerto.adjuntos(canal);
}

/** El túnel (los más recientes primero). */
export function listarTuneles(puerto: CanalVpsPuerto): Promise<Tunel[]> {
  return puerto.tuneles();
}

/** Publica el hostname del túnel (lo hace el conector del túnel al arrancar). */
export function publicarTunel(puerto: CanalVpsPuerto, entrada: unknown, idtunelPorDefecto: string): Promise<Tunel> {
  const input = validado(ZTunel, entrada);
  const ahora = puerto.ahora();
  const idtunel = input.idtunel ?? idtunelPorDefecto;
  const tunel: Tunel = { idtunel, hostname: input.hostname, actualizado: ahora };
  return puerto.guardarTunel(tunel);
}

/**
 * La purga de lo caducado: los mensajes vencidos se dan de baja (baja lógica) y los adjuntos vencidos se marcan.
 * (Los BYTES los borra el servidor del almacén del consumidor: eso es cosa del sistema de ficheros.)
 */
export async function purgarCaducados(puerto: CanalVpsPuerto, ahora: Date): Promise<{ mensajes: number; adjuntos: number }> {
  let mensajes = 0;
  const filtro = filtrarMensajes(null, null, LIMITE_MENSAJES, true, [], []);
  const filas = await puerto.listarMensajes(filtro);
  for (const fila of filas) {
    if (fila.borrado) continue;
    if (!estaVencido(fila.caduca, ahora)) continue;
    await puerto.guardarMensaje({ ...fila, borrado: true, fhmod: ahora });
    mensajes++;
  }
  let adjuntos = 0;
  const fichas = await puerto.adjuntos();
  for (const ficha of fichas) {
    if (ficha.estado !== ESTADO_ADJUNTO) continue;
    if (!estaVencido(ficha.caduca, ahora)) continue;
    await puerto.guardarAdjunto({ ...ficha, estado: "caducado" });
    adjuntos++;
  }
  return { mensajes, adjuntos };
}
