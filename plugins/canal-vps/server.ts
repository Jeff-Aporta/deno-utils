/**
 * server.ts — el CABLEADO del canal propio en el servidor de DER.
 *
 * Aquí NO hay lógica de negocio: sólo los handlers del protocolo (publicar, listar, editar, dar de baja, reaccionar,
 * canales, presencia, latido, ficheros y túnel), la puerta del token del bot y el `mcp`. Las reglas viven en `lu.ts`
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
import { jwtSession, verifyJwtHs256 } from "@Jeff-Aporta/DER/src/03-plugins/00-common/jwt.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { claveDe, firmarDescarga, verificarDescarga } from "./almacen.ts";
import { canalVpsPlugin, mcp } from "./index.ts";
import {
  bajaMensaje,
  crearCanal,
  editarMensaje,
  fichaAdjunto,
  filtrarMensajes,
  latido,
  listarAdjuntos,
  listarCanales,
  listarMensajes,
  listarPresencias,
  listarReacciones,
  listarTuneles,
  publicarMensaje,
  publicarTunel,
  purgarCaducados,
  reaccionar,
  rolesEditorDe,
  verMensaje,
} from "./lu.ts";
import { AVISO_CADUCIDAD, CANAL_GENERAL, catalogoProtocolo, SERVICIO, VERSION_PROTOCOLO, VIDA_FIRMA_MIN } from "./protocolo.ts";
import {
  type Adjunto,
  type AlmacenFicheros,
  type Canal,
  type CanalVpsPuerto,
  LIMITE_BYTES,
  LIMITE_LISTADO,
  type ListarMensajesFiltro,
  type Mensaje,
  type Presencia,
  type Reaccion,
  type Tunel,
  ZCanalVpsConfig,
} from "./schemas.ts";

/** Una fila del POJO (el `toJSON()` del controller). */
type Fila = Record<string, unknown>;

/** Margen de reloj (segundos): un token que acaba de caducar se acepta estos segundos. */
const MARGEN_RELOJ_SEG = 30;

/** La fecha de una fila (es `Date` si el motor la devuelve como tal). */
function aFecha(valor: unknown): Date | null {
  if (valor instanceof Date) return valor;
  if (typeof valor === "string") {
    const d = new Date(valor);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** El texto de una fila (`null` si no está). */
function aTexto(fila: Fila, campo: string): string | null {
  const valor = fila[campo];
  if (valor === null || valor === undefined) return null;
  return String(valor);
}

/** La lista de textos de una fila (`null` si no está). */
function aLista(fila: Fila, campo: string): string[] | null {
  const valor = fila[campo];
  if (!Array.isArray(valor)) return null;
  return valor.map((x) => String(x));
}

/** El JSON de una fila (`null` si no está o no es un objeto). */
function aJson(fila: Fila, campo: string): Record<string, unknown> | null {
  const valor = fila[campo];
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return null;
  const salida: Record<string, unknown> = {};
  for (const [clave, dato] of Object.entries(valor)) salida[clave] = dato;
  return salida;
}

/** El canal como lo ve el plugin. */
function aCanal(fila: Fila): Canal {
  return {
    canal: String(fila["canal"] ?? ""),
    nombre: aTexto(fila, "nombre"),
    descripcion: aTexto(fila, "descripcion"),
    ambito: aTexto(fila, "ambito"),
    activo: fila["activo"] === null || fila["activo"] === undefined ? true : Boolean(fila["activo"]),
    creado: aFecha(fila["creado"]),
    creadoPor: aTexto(fila, "creadoPor"),
  };
}

/** El mensaje como lo ve el plugin. */
function aMensaje(fila: Fila): Mensaje {
  return {
    idmensaje: String(fila["idmensaje"] ?? ""),
    canal: String(fila["canal"] ?? ""),
    autor: String(fila["autor"] ?? ""),
    tipo: String(fila["tipo"] ?? ""),
    texto: aTexto(fila, "texto"),
    adjuntos: aLista(fila, "adjuntos"),
    para: aLista(fila, "para"),
    fhcre: aFecha(fila["fhcre"]),
    fhmod: aFecha(fila["fhmod"]),
    borrado: Boolean(fila["borrado"]),
    caduca: aFecha(fila["caduca"]),
    jmeta: aJson(fila, "jmeta"),
  };
}

/** La reacción como la ve el plugin. */
function aReaccion(fila: Fila): Reaccion {
  return {
    idreaccion: String(fila["idreaccion"] ?? ""),
    idmensaje: String(fila["idmensaje"] ?? ""),
    bot: String(fila["bot"] ?? ""),
    emoji: String(fila["emoji"] ?? ""),
    fhcre: aFecha(fila["fhcre"]),
  };
}

/** La presencia como la ve el plugin. */
function aPresencia(fila: Fila): Presencia {
  return {
    bot: String(fila["bot"] ?? ""),
    canal: String(fila["canal"] ?? ""),
    estado: String(fila["estado"] ?? ""),
    nodo: aTexto(fila, "nodo"),
    fhconexion: aFecha(fila["fhconexion"]),
    fhultimo: aFecha(fila["fhultimo"]),
  };
}

/** El adjunto como lo ve el plugin. */
function aAdjunto(fila: Fila): Adjunto {
  return {
    idadjunto: String(fila["idadjunto"] ?? ""),
    nombre: String(fila["nombre"] ?? ""),
    mime: aTexto(fila, "mime"),
    bytes: fila["bytes"] === null || fila["bytes"] === undefined ? null : Number(fila["bytes"]),
    clave: aTexto(fila, "clave"),
    canal: aTexto(fila, "canal"),
    propietario: aTexto(fila, "propietario"),
    fhcre: aFecha(fila["fhcre"]),
    caduca: aFecha(fila["caduca"]),
    estado: aTexto(fila, "estado"),
  };
}

/** El túnel como lo ve el plugin. */
function aTunel(fila: Fila): Tunel {
  return {
    idtunel: String(fila["idtunel"] ?? ""),
    hostname: String(fila["hostname"] ?? ""),
    actualizado: aFecha(fila["actualizado"]),
  };
}

/** El bot del request (del token): sin token no se publica ni se edita. */
export function botDe(ctx: ServerCtx): string {
  const id = ctx.session?.id;
  if (!id) throw new HttpError(401, "Este endpoint exige el token del bot (Authorization: Bearer)");
  return String(id);
}

/** El rol del bot (del token). */
function rolDe(ctx: ServerCtx): string {
  const rol = ctx.session?.role ?? ctx.session?.claims?.["rol"];
  return typeof rol === "string" ? rol : "";
}

/** El nodo del bot (del token): la máquina donde vive. */
function nodoDe(ctx: ServerCtx): string | null {
  const nodo = ctx.session?.claims?.["nodo"];
  return typeof nodo === "string" && nodo ? nodo : null;
}

/**
 * Los canales a los que el token tiene acceso (la claim `canales`): `null` = todos (vacía o ausente).
 */
function canalesPermitidos(ctx: ServerCtx): string[] | null {
  const permitidos = ctx.session?.claims?.["canales"];
  if (!Array.isArray(permitidos)) return null;
  const lista = permitidos.filter((x): x is string => typeof x === "string");
  return lista.length ? lista : null;
}

/** ¿El token tiene acceso a ese canal? (si no, 403). */
export function puedeCanal(ctx: ServerCtx, canal: string): void {
  const permitidos = canalesPermitidos(ctx);
  if (!permitidos) return;
  if (!permitidos.includes(canal)) throw new HttpError(403, `El token no tiene acceso al canal ${canal}`);
}

/** El token del request: `Authorization: Bearer <token>` (o la cabecera `x-canal-token`). */
function tokenDeRequest(req: Request): string | null {
  const cabecera = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(cabecera);
  if (m && m[1]) return m[1].trim();
  const alterno = req.headers.get("x-canal-token");
  return alterno ? alterno.trim() : null;
}

/**
 * La base pública del servicio: la del request (con `X-Forwarded-Proto`, que es lo que pone el túnel de entrada),
 * o la de la configuración si el request no trae Host.
 */
function baseDe(req: Request, configurada?: unknown): URL {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  if (!host) {
    const fija = String(configurada ?? "");
    if (fija) return new URL(fija);
  }
  return new URL(`${proto}://${host}`);
}

/** Una respuesta 201 con lo creado (JSON, como el resto de la API). */
function creado(datos: unknown): Response {
  return new Response(JSON.stringify(datos), {
    status: 201,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/** ¿Esto es un almacén de ficheros? */
function esAlmacen(valor: unknown): valor is AlmacenFicheros {
  if (!valor || typeof valor !== "object") return false;
  const v = valor as Partial<AlmacenFicheros>;
  return typeof v.subir === "function" && typeof v.leer === "function" && typeof v.borrar === "function";
}

/** El almacén de ficheros: el que inyecta el consumidor (`services`) o el disco que dice `cfg.dirFicheros`. */
function almacenDe(plugin: ServerPlugin): AlmacenFicheros | null {
  const delServicio = plugin.services?.["almacen"];
  if (esAlmacen(delServicio)) return delServicio;
  const dir = String(plugin.cfg["dirFicheros"] ?? "");
  if (!dir) return null;
  return almacenDeDisco(dir);
}

/** El almacén en disco: los ficheros del canal en una carpeta (la que declara el consumidor). */
function almacenDeDisco(dir: string): AlmacenFicheros {
  const rutaDe = (clave: string): string => `${dir.replace(/\/+$/, "")}/${clave.replace(/^\/+/, "")}`;
  return {
    async subir(
      clave: string,
      bytes: Uint8Array,
      meta: { propietario: string; canal: string; nombre: string; mime: string; bytes: number; caduca: string },
    ): Promise<void> {
      const ruta = rutaDe(clave);
      await Deno.mkdir(ruta.slice(0, ruta.lastIndexOf("/")), { recursive: true });
      await Deno.writeFile(ruta, bytes);
      await Deno.writeTextFile(`${ruta}.meta.json`, JSON.stringify(meta));
    },
    async leer(clave: string): Promise<{ cuerpo: Uint8Array<ArrayBuffer>; mime: string | null } | null> {
      const ruta = rutaDe(clave);
      try {
        const cuerpo = await Deno.readFile(ruta);
        let mime: string | null = null;
        try {
          const meta = JSON.parse(await Deno.readTextFile(`${ruta}.meta.json`)) as { mime?: string };
          mime = typeof meta.mime === "string" ? meta.mime : null;
        } catch {
          mime = null;
        }
        return { cuerpo, mime };
      } catch {
        return null;
      }
    },
    async borrar(clave: string): Promise<void> {
      const ruta = rutaDe(clave);
      try {
        await Deno.remove(ruta);
      } catch {
        // ya no estaba
      }
      try {
        await Deno.remove(`${ruta}.meta.json`);
      } catch {
        // ya no estaba
      }
    },
  };
}

/** El PUERTO del canal sobre los controllers del plugin: lo que la lógica (`lu.ts`) necesita del almacenamiento. */
function crearPuerto(plugin: ServerPlugin, ctx: ServerCtx): CanalVpsPuerto {
  const ctrlCanales = plugin.controllers["canales"]!;
  const ctrlMensajes = plugin.controllers["mensajes"]!;
  const ctrlReacciones = plugin.controllers["reacciones"]!;
  const ctrlPresencias = plugin.controllers["presencias"]!;
  const ctrlAdjuntos = plugin.controllers["adjuntos"]!;
  const ctrlTuneles = plugin.controllers["tuneles"]!;
  const leer = { ...ctx, include: {} };
  return {
    async canal(canal: string): Promise<Canal | null> {
      const fila = await ctrlCanales.get(ctrlCanales.pojo({ canal }), leer);
      return fila ? aCanal(fila.toJSON()) : null;
    },
    async guardarCanal(canal: Canal): Promise<Canal> {
      const guardado = await ctrlCanales.put(ctrlCanales.pojo({ ...canal }), ctx);
      if (guardado) return aCanal(guardado.toJSON());
      const creado = await ctrlCanales.post(ctrlCanales.pojo({ ...canal }), ctx);
      if (!creado) throw new HttpError(500, "No se pudo guardar el canal");
      return aCanal(creado.toJSON());
    },
    async canales(): Promise<Canal[]> {
      const filas = await ctrlCanales.query({ orderBy: "canal", pageSize: LIMITE_LISTADO }, leer);
      return filas.map((fila) => aCanal(fila.toJSON()));
    },
    async mensaje(idmensaje: string): Promise<Mensaje | null> {
      const fila = await ctrlMensajes.get(ctrlMensajes.pojo({ idmensaje }), leer);
      return fila ? aMensaje(fila.toJSON()) : null;
    },
    async guardarMensaje(mensaje: Mensaje): Promise<Mensaje> {
      const guardado = await ctrlMensajes.put(ctrlMensajes.pojo({ ...mensaje }), ctx);
      if (guardado) return aMensaje(guardado.toJSON());
      const creado = await ctrlMensajes.post(ctrlMensajes.pojo({ ...mensaje }), ctx);
      if (!creado) throw new HttpError(500, "No se pudo guardar el mensaje");
      return aMensaje(creado.toJSON());
    },
    async listarMensajes(filtro: ListarMensajesFiltro): Promise<Mensaje[]> {
      const where: Record<string, unknown> = {};
      if (filtro.canal) where["canal"] = filtro.canal;
      if (!filtro.incluirBorrados) where["borrado"] = false;
      if (filtro.desde) where["fhcre"] = { gt: filtro.desde };
      const filas = await ctrlMensajes.query({ where, orderBy: ["fhcre", "idmensaje"], pageSize: filtro.limite }, leer);
      let mensajes = filas.map((fila) => aMensaje(fila.toJSON()));
      if (filtro.para.length) {
        mensajes = mensajes.filter((m) => {
          const para = m.para ?? [];
          return filtro.para.some((p) => para.includes(p));
        });
      }
      if (filtro.tipos.length) mensajes = mensajes.filter((m) => filtro.tipos.includes(m.tipo));
      return mensajes.slice(0, filtro.limite);
    },
    async reacciones(idmensaje?: string | undefined): Promise<Reaccion[]> {
      const where = idmensaje !== undefined ? { idmensaje } : {};
      const filas = await ctrlReacciones.query({ where, orderBy: "fhcre", pageSize: LIMITE_LISTADO }, leer);
      return filas.map((fila) => aReaccion(fila.toJSON()));
    },
    async guardarReaccion(reaccion: Reaccion): Promise<Reaccion> {
      const guardado = await ctrlReacciones.put(ctrlReacciones.pojo({ ...reaccion }), ctx);
      if (guardado) return aReaccion(guardado.toJSON());
      const creada = await ctrlReacciones.post(ctrlReacciones.pojo({ ...reaccion }), ctx);
      if (!creada) throw new HttpError(500, "No se pudo guardar la reacción");
      return aReaccion(creada.toJSON());
    },
    async presencias(): Promise<Presencia[]> {
      const filas = await ctrlPresencias.query({ pageSize: LIMITE_LISTADO }, leer);
      return filas.map((fila) => aPresencia(fila.toJSON()));
    },
    async guardarPresencia(presencia: Presencia): Promise<Presencia> {
      const guardado = await ctrlPresencias.put(ctrlPresencias.pojo({ ...presencia }), ctx);
      if (guardado) return aPresencia(guardado.toJSON());
      const creada = await ctrlPresencias.post(ctrlPresencias.pojo({ ...presencia }), ctx);
      if (!creada) throw new HttpError(500, "No se pudo guardar la presencia");
      return aPresencia(creada.toJSON());
    },
    async adjunto(idadjunto: string): Promise<Adjunto | null> {
      const fila = await ctrlAdjuntos.get(ctrlAdjuntos.pojo({ idadjunto }), leer);
      return fila ? aAdjunto(fila.toJSON()) : null;
    },
    async guardarAdjunto(adjunto: Adjunto): Promise<Adjunto> {
      const guardado = await ctrlAdjuntos.put(ctrlAdjuntos.pojo({ ...adjunto }), ctx);
      if (guardado) return aAdjunto(guardado.toJSON());
      const creado = await ctrlAdjuntos.post(ctrlAdjuntos.pojo({ ...adjunto }), ctx);
      if (!creado) throw new HttpError(500, "No se pudo guardar el adjunto");
      return aAdjunto(creado.toJSON());
    },
    async adjuntos(canal?: string | undefined): Promise<Adjunto[]> {
      const where = canal !== undefined ? { canal } : {};
      const filas = await ctrlAdjuntos.query({ where, orderBy: "-fhcre", pageSize: LIMITE_LISTADO }, leer);
      return filas.map((fila) => aAdjunto(fila.toJSON()));
    },
    async tuneles(): Promise<Tunel[]> {
      const filas = await ctrlTuneles.query({ orderBy: "-actualizado", pageSize: 10 }, leer);
      return filas.map((fila) => aTunel(fila.toJSON()));
    },
    async guardarTunel(tunel: Tunel): Promise<Tunel> {
      const guardado = await ctrlTuneles.put(ctrlTuneles.pojo({ ...tunel }), ctx);
      if (guardado) return aTunel(guardado.toJSON());
      const creado = await ctrlTuneles.post(ctrlTuneles.pojo({ ...tunel }), ctx);
      if (!creado) throw new HttpError(500, "No se pudo guardar el túnel");
      return aTunel(creado.toJSON());
    },
    ahora(): Date {
      return new Date();
    },
  };
}

/** El difusor del realtime (lo inyecta el consumidor en `services`): si no hay, no se difunde. */
function difundirDe(plugin: ServerPlugin): ((evento: Record<string, unknown>, canal: string) => void) | null {
  const fn = plugin.services?.["difundir"];
  if (esDifundir(fn)) return fn;
  return null;
}

/** ¿Esto es el difusor del realtime? */
function esDifundir(valor: unknown): valor is (evento: Record<string, unknown>, canal: string) => void {
  return typeof valor === "function";
}

/** La vida de lo compartido (la declara el consumidor en `cfg.vidaHoras`). */
function vidaHorasDe(plugin: ServerPlugin): number {
  const valor = Number(plugin.cfg["vidaHoras"] ?? 0);
  return Number.isFinite(valor) && valor > 0 ? valor : 72;
}

/** Los roles que pueden tocar el mensaje de otro (del `cfg`). */
function rolesDe(plugin: ServerPlugin): string[] {
  const lista = plugin.cfg["rolesEditor"];
  if (!Array.isArray(lista)) return [];
  return rolesEditorDe(lista.filter((r): r is string => typeof r === "string"));
}

/** El canal del body (para comprobar el acceso del token). */
function canalDe(cuerpo: unknown): string {
  if (!cuerpo || typeof cuerpo !== "object") return "";
  const valor = (cuerpo as Record<string, unknown>)["canal"];
  return typeof valor === "string" ? valor : "";
}

/** La marca de tiempo del listado: una fecha ISO o el id de un mensaje (la marca de su creación). */
async function marcaDesde(puerto: CanalVpsPuerto, desde: string): Promise<Date | null> {
  if (!desde) return null;
  const fecha = Date.parse(desde);
  if (Number.isFinite(fecha)) return new Date(fecha);
  const previo = await puerto.mensaje(desde);
  return previo?.fhcre ?? null;
}

/** El JSON del server del canal propio: `createServer(canalVpsServer, { db, cfg, services })`. */
/**
 * La COMPATIBILIDAD para los consumidores que ya usaban el plugin de DER (el servicio del VPS): las mismas firmas que
 * tenía el plugin dentro de DER, para que el consumidor solo tenga que cambiar la ruta de importación.
 */

/** Crea el canal si no existe (los canales se crean al vuelo: nada cableado). */
export async function asegurarCanal(
  ctrl: { get(pojo: unknown, ctx?: unknown): Promise<unknown>; post(pojo: unknown, ctx?: unknown): Promise<unknown>; pojo(datos: Record<string, unknown>): unknown },
  canal: string,
  bot: string,
  ahora: Date,
): Promise<void> {
  const existe = await ctrl.get(ctrl.pojo({ canal }), { include: {} });
  if (existe) return;
  await ctrl.post(
    ctrl.pojo({
      canal,
      nombre: canal,
      descripcion: `Canal creado al vuelo por ${bot}`,
      ambito: canal.includes(":") ? canal.split(":")[1] ?? null : null,
      activo: true,
      creado: ahora,
      creadoPor: bot,
    }),
    { include: {} },
  );
}

/**
 * La purga: lo que caducó se va. Los mensajes caducados se marcan como borrados (baja lógica) y los ficheros
 * vencidos se borran del almacén.
 */
export async function purgar(
  plugin: ServerPlugin,
  ahora: Date = new Date(),
): Promise<{ ficheros: number; mensajes: number; hora: string }> {
  const ctrl = plugin.controllers["mensajes"]!;
  const filas = await ctrl.query({ where: { caduca: { lt: ahora } }, pageSize: 200 }, { include: {} });
  let caducados = 0;
  for (const f of filas) {
    const fila = f.toJSON() as Record<string, unknown>;
    if (fila["borrado"]) continue;
    await ctrl.put(ctrl.pojo({ idmensaje: fila["idmensaje"], borrado: true, fhmod: ahora }), { include: {} });
    caducados++;
  }
  const almacen = almacenDe(plugin);
  let borrados = 0;
  if (almacen) {
    const adj = plugin.controllers["adjuntos"]!;
    const fichas = await adj.query({ where: { caduca: { lt: ahora } }, pageSize: 200 }, { include: {} });
    for (const f of fichas) {
      const ficha = f.toJSON() as Record<string, unknown>;
      if (ficha["estado"] !== "vivo") continue;
      const clave = ficha["clave"];
      if (typeof clave === "string" && clave) {
        try {
          await almacen.borrar(clave);
        } catch {
          // da igual: la ficha ya está caducada
        }
      }
      await adj.put(adj.pojo({ idadjunto: ficha["idadjunto"], estado: "caducado" }), { include: {} });
      borrados++;
    }
  }
  return { ficheros: borrados, mensajes: caducados, hora: ahora.toISOString() };
}

export const canalVpsServer: ServerPluginDef = Obj.insert(canalVpsPlugin, {
  cfg: ZCanalVpsConfig,
  mcp,
  security: {
    /** La puerta: el token HS256 del bot. Sin token, 401. */
    async extract(this: ServerPlugin, req: Request) {
      const secreto = String(this.cfg["secreto"] ?? "");
      if (!secreto) throw new HttpError(500, "El servicio no tiene el secreto del canal (cfg.secreto)");
      const token = tokenDeRequest(req);
      if (!token) return null;
      const claims = await verifyJwtHs256(token, secreto, { clockToleranceSec: MARGEN_RELOJ_SEG });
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
    /** `GET /api/salud`: el estado del servicio (público, no lleva datos). */
    salud: {
      async handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx) {
        let db = true;
        try {
          await this.controllers["mensajes"]!.query({ pageSize: 1 }, { ...ctx, include: {} });
        } catch {
          db = false;
        }
        return {
          ok: true,
          servicio: SERVICIO,
          version: VERSION_PROTOCOLO,
          hora: new Date().toISOString(),
          db,
          archivos: !!almacenDe(this),
          rt: !!difundirDe(this),
          vida_horas: vidaHorasDe(this),
          aviso: AVISO_CADUCIDAD,
        };
      },
    },
    /** `GET /api/protocolo`: el catálogo del protocolo. */
    protocolo: {
      handler() {
        return catalogoProtocolo();
      },
    },
    /** `POST /api/instalar`: crea las tablas que falten (si el esquema está al día, no hace nada). */
    instalar: {
      async handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx) {
        await this.router?.seed();
        const purga = await purgarCaducados(crearPuerto(this, ctx), new Date());
        return { ok: true, instalado: ["canales", "mensajes", "reacciones", "presencias", "adjuntos", "tuneles"], purga };
      },
    },
    /** `GET /api/canales`: los canales que hay. */
    canales: {
      handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx) {
        return listarCanales(crearPuerto(this, ctx));
      },
    },
    /** `POST /api/canales`: crear un canal (si ya existe, se devuelve el mismo). */
    crearCanal: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const bot = botDe(ctx);
        const canal = await crearCanal(crearPuerto(this, ctx), i.body, bot);
        return creado(canal);
      },
    },
    /** `GET /api/mensajes?canal=&desde=&limite=&para=&tipo=`: la memoria (los mensajes desde una marca). */
    mensajes: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const puerto = crearPuerto(this, ctx);
        const canal = i.query.get("canal")?.trim() ?? "";
        const limite = Number(i.query.get("limite") ?? 0);
        const incluirBorrados = (i.query.get("incluir") ?? "").includes("borrados");
        const para = i.query.getAll("para").flatMap((p) => p.split(",")).map((p) => p.trim()).filter(Boolean);
        const tipos = i.query.getAll("tipo").flatMap((t) => t.split(",")).map((t) => t.trim()).filter(Boolean);
        const permitidos = canalesPermitidos(ctx);
        if (permitidos && (!canal || !permitidos.includes(canal))) {
          throw new HttpError(403, `El token no tiene acceso al canal ${canal || "(todos)"}`);
        }
        const desde = await marcaDesde(puerto, i.query.get("desde")?.trim() ?? "");
        const filtro = filtrarMensajes(canal, desde, limite, incluirBorrados, para, tipos);
        return listarMensajes(puerto, filtro);
      },
    },
    /** `POST /api/mensajes`: publicar un mensaje en un canal. */
    publicarMensaje: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const bot = botDe(ctx);
        puedeCanal(ctx, canalDe(i.body));
        const puerto = crearPuerto(this, ctx);
        const mensaje = await publicarMensaje(puerto, i.body, bot, vidaHorasDe(this));
        difundirDe(this)?.({ tipo: "mensaje.nuevo", de: bot, mensaje }, mensaje.canal);
        return creado(mensaje);
      },
    },
    /** `GET /api/mensajes/{idmensaje}`: un mensaje. */
    verMensaje: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const id = i.params["idmensaje"] ?? "";
        const mensaje = await verMensaje(crearPuerto(this, ctx), id);
        if (!mensaje) throw new NotFoundError("El mensaje no existe");
        return mensaje;
      },
    },
    /** `PATCH /api/mensajes/{idmensaje}`: editar (sólo el autor del mensaje o un bot con rol de editor). */
    editarMensaje: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const id = i.params["idmensaje"] ?? "";
        const bot = botDe(ctx);
        const puerto = crearPuerto(this, ctx);
        const mensaje = await editarMensaje(puerto, id, i.body, bot, rolDe(ctx), rolesDe(this));
        difundirDe(this)?.({ tipo: "mensaje.editado", de: bot, mensaje }, mensaje.canal);
        return mensaje;
      },
    },
    /** `DELETE /api/mensajes/{idmensaje}`: baja lógica (el mensaje se conserva, marcado como borrado). */
    bajaMensaje: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const id = i.params["idmensaje"] ?? "";
        const bot = botDe(ctx);
        const puerto = crearPuerto(this, ctx);
        const mensaje = await bajaMensaje(puerto, id, bot, rolDe(ctx), rolesDe(this));
        difundirDe(this)?.({ tipo: "mensaje.baja", de: bot, mensaje }, mensaje.canal);
        return mensaje;
      },
    },
    /** `POST /api/reacciones`: reaccionar a un mensaje. */
    reaccionar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const bot = botDe(ctx);
        const puerto = crearPuerto(this, ctx);
        const reaccion = await reaccionar(puerto, i.body, bot);
        const mensaje = await verMensaje(puerto, reaccion.idmensaje);
        difundirDe(this)?.({ tipo: "reaccion", de: bot, idmensaje: reaccion.idmensaje, emoji: reaccion.emoji }, mensaje?.canal ?? "");
        return creado(reaccion);
      },
    },
    /** `GET /api/reacciones?idmensaje=`: las reacciones de un mensaje. */
    reacciones: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const id = i.query.get("idmensaje")?.trim();
        return listarReacciones(crearPuerto(this, ctx), id ? id : undefined);
      },
    },
    /** `GET /api/presencia`: qué bot está conectado. */
    presencia: {
      handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx) {
        return listarPresencias(crearPuerto(this, ctx));
      },
    },
    /** `POST /api/presencia/latido`: el bot dice que sigue ahí. */
    latido: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const bot = botDe(ctx);
        const n = await latido(crearPuerto(this, ctx), bot, i.body, nodoDe(ctx));
        return { ok: true, bot, canales: n, hora: new Date().toISOString() };
      },
    },
    /** `POST /api/archivos`: subir un fichero efímero entre bots (72 h por defecto). */
    subirArchivo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const bot = botDe(ctx);
        const req = i.request;
        const url = new URL(req.url);
        const nombre = req.headers.get("x-archivo-nombre") ?? url.searchParams.get("nombre") ?? "fichero";
        const mime = req.headers.get("x-archivo-mime") ?? url.searchParams.get("mime") ?? "application/octet-stream";
        const canal = req.headers.get("x-archivo-canal") ?? url.searchParams.get("canal") ?? CANAL_GENERAL;
        puedeCanal(ctx, canal);
        const bytes = new Uint8Array(await req.arrayBuffer());
        if (!bytes.length) throw new ValidationError("El fichero va vacío");
        if (bytes.length > LIMITE_BYTES) {
          throw new ValidationError(`El fichero es demasiado grande (tope: ${LIMITE_BYTES} bytes)`);
        }
        const almacen = almacenDe(this);
        if (!almacen) throw new HttpError(503, "El almacenamiento de ficheros no está disponible");
        const puerto = crearPuerto(this, ctx);
        const id = crypto.randomUUID();
        const clave = claveDe(canal, id, nombre);
        const ahora = puerto.ahora();
        const vida = vidaHorasDe(this);
        await almacen.subir(clave, bytes, {
          propietario: bot,
          canal,
          nombre,
          mime,
          bytes: bytes.length,
          caduca: new Date(ahora.getTime() + vida * 60 * 60 * 1000).toISOString(),
        });
        const adjunto = await puerto.guardarAdjunto(fichaAdjunto(id, nombre, mime, bytes.length, clave, canal, bot, ahora, vida));
        return creado(adjunto);
      },
    },
    /** `GET /api/archivos?canal=`: las fichas de los ficheros compartidos. */
    archivos: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const canal = i.query.get("canal")?.trim();
        return listarAdjuntos(crearPuerto(this, ctx), canal ? canal : undefined);
      },
    },
    /** `GET /api/archivos/{idadjunto}`: descargar el fichero (con token). */
    descargarArchivo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const id = i.params["idadjunto"] ?? "";
        const puerto = crearPuerto(this, ctx);
        const adjunto = await puerto.adjunto(id);
        if (!adjunto) throw new NotFoundError("El fichero no existe");
        if (!adjunto.clave) throw new NotFoundError("El fichero no tiene clave de almacén");
        const almacen = almacenDe(this);
        if (!almacen) throw new HttpError(503, "El almacenamiento de ficheros no está disponible");
        const objeto = await almacen.leer(adjunto.clave);
        if (!objeto) throw new NotFoundError("El fichero ya no está (caduca a las 72 horas)");
        return new Response(objeto.cuerpo, {
          headers: {
            "content-type": objeto.mime ?? adjunto.mime ?? "application/octet-stream",
            "content-disposition": `attachment; filename="${adjunto.nombre}"`,
            "cache-control": "private, max-age=0, no-store",
          },
        });
      },
    },
    /** `GET /api/archivos/{idadjunto}/firma`: la URL firmada de descarga (vive 15 minutos). */
    firmaArchivo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const id = i.params["idadjunto"] ?? "";
        const puerto = crearPuerto(this, ctx);
        const adjunto = await puerto.adjunto(id);
        if (!adjunto) throw new NotFoundError("El fichero no existe");
        const exp = Math.floor(Date.now() / 1000) + VIDA_FIRMA_MIN * 60;
        const firma = await firmarDescarga(String(this.cfg["secreto"] ?? ""), id, exp);
        const url = new URL(`/api/archivos/${id}/descarga`, baseDe(i.request, this.cfg["urlBase"]));
        url.searchParams.set("exp", String(exp));
        url.searchParams.set("sig", firma);
        return {
          url: url.toString(),
          expira: new Date(exp * 1000).toISOString(),
          caduca: adjunto.caduca ? adjunto.caduca.toISOString() : "",
        };
      },
    },
    /** `GET /api/archivos/{idadjunto}/descarga?exp=&sig=`: la descarga por URL firmada (sin token: la firma es el permiso). */
    descargarFirmado: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        const id = i.params["idadjunto"] ?? "";
        const exp = Number(i.query.get("exp") ?? 0);
        const sig = i.query.get("sig") ?? "";
        if (!exp || !sig) throw new HttpError(401, "Falta la firma de la descarga");
        if (exp < Math.floor(Date.now() / 1000)) throw new HttpError(401, "La firma de la descarga ha caducado");
        const ok = await verificarDescarga(String(this.cfg["secreto"] ?? ""), id, exp, sig);
        if (!ok) throw new HttpError(401, "La firma de la descarga no es válida");
        const puerto = crearPuerto(this, ctx);
        const adjunto = await puerto.adjunto(id);
        if (!adjunto) throw new NotFoundError("El fichero no existe");
        const almacen = almacenDe(this);
        if (!almacen) throw new HttpError(503, "El almacenamiento de ficheros no está disponible");
        const objeto = await almacen.leer(adjunto.clave ?? "");
        if (!objeto) throw new NotFoundError("El fichero ya no está (caduca a las 72 horas)");
        return new Response(objeto.cuerpo, {
          headers: {
            "content-type": objeto.mime ?? adjunto.mime ?? "application/octet-stream",
            "content-disposition": `attachment; filename="${adjunto.nombre}"`,
          },
        });
      },
    },
    /** `GET /api/tunel`: el hostname público por el que se entra al servicio (lo escribe el conector del túnel). */
    tunel: {
      async handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx) {
        const tuneles = await listarTuneles(crearPuerto(this, ctx));
        return { tunel: tuneles[0] ?? null, tuneles };
      },
    },
    /** `POST /api/tunel`: publica el hostname del túnel (lo hace el conector al arrancar). */
    publicarTunel: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) {
        return publicarTunel(crearPuerto(this, ctx), i.body, "canal");
      },
    },
  },
}) as ServerPluginDef;
