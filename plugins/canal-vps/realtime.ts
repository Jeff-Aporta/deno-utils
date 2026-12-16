/**
 * realtime.ts — la SALA de tiempo real del canal propio: los bots se suscriben por WebSocket (`/rt`) y reciben, al
 * instante, los mensajes nuevos, las reacciones y el latido con la presencia.
 *
 * Es el equivalente del Durable Object `CanalRT` del Worker: mismo contrato (mismos eventos, mismos filtros) pero
 * en memoria del proceso. El plugin no sabe de WebSockets: el servicio le entrega un `RoomSocket` (el `enviar` y el
 * `cerrar` de su socket).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/canal.md
 */
import { LIFETIME_HOURS, PROTOCOL_VERSION } from "./protocol.ts";
import type { RoomNotices, RoomPresence, RoomSocket, SocketAttachment } from "./schemas.ts";

/**
 * La sala: un conjunto de sockets, cada uno con su bot, sus canales y su filtro.
 *
 * - Al entrar, el bot recibe `sala.estado` (sus canales, quien hay conectado, la hora y las 72 h de vida).
 * - Cada mensaje nuevo se difunde a los suscritos de ese canal (y que lo quieren, segun su filtro).
 * - El bot puede pedir el latido (`{"tipo":"latido"}`) o cambiar de canales en caliente (`{"tipo":"suscribir"}`).
 */
export class ChannelRoom {
  readonly #sockets = new Map<RoomSocket, SocketAttachment>();
  readonly #avisos: RoomNotices;

  constructor(avisos: RoomNotices = {}) {
    this.#avisos = avisos;
  }

  /** Entra un bot: se le manda el estado de la sala y se marca su presencia. */
  async enter(socket: RoomSocket, datos: Omit<SocketAttachment, "desde">): Promise<void> {
    const adjunto: SocketAttachment = { ...datos, desde: new Date().toISOString() };
    this.#sockets.set(socket, adjunto);
    this.#send(socket, {
      tipo: "sala.estado",
      de: "sala",
      ts: new Date().toISOString(),
      version: PROTOCOL_VERSION,
      yo: datos.bot,
      nodo: datos.nodo,
      canales: datos.canales,
      filtro: datos.filtro,
      vida_horas: LIFETIME_HOURS,
      conectados: this.presence(),
    });
    await this.#avisos.alEntrar?.(datos.bot, datos.canales, datos.nodo);
  }

  /** Sale un bot: si era el ultimo socket suyo, su presencia pasa a desconectado. */
  async leave(socket: RoomSocket): Promise<void> {
    const a = this.#sockets.get(socket);
    if (!a) return;
    this.#sockets.delete(socket);
    if (!a.bot) return;
    for (const otro of this.#sockets.values()) {
      if (otro.bot === a.bot) return;
    }
    await this.#avisos.alSalir?.(a.bot, a.canales, a.nodo);
  }

  /** Un evento del bot: el latido o el cambio de suscripcion. */
  async event(socket: RoomSocket, datos: string): Promise<void> {
    const a = this.#sockets.get(socket);
    if (!a) return;
    if (datos.length > 64 * 1024) {
      this.#error(socket, "Evento demasiado grande (max. 64 KB)");
      return;
    }
    let ev: Record<string, unknown>;
    try {
      ev = JSON.parse(datos) as Record<string, unknown>;
    } catch {
      this.#error(socket, "JSON invalido");
      return;
    }
    const tipo = String(ev["tipo"] ?? "");
    if (tipo === "latido" || tipo === "ping") {
      this.#send(socket, {
        tipo: "latido",
        de: "sala",
        ts: new Date().toISOString(),
        presence: this.presence(),
      });
      await this.#avisos.alEntrar?.(a.bot, a.canales, a.nodo);
      return;
    }
    if (tipo === "suscribir") {
      const raw = ev["canales"];
      const canales = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : a.canales;
      const filtro = typeof ev["filtro"] === "string" ? String(ev["filtro"]) : a.filtro;
      this.#sockets.set(socket, { ...a, canales, filtro });
      this.#send(socket, {
        tipo: "sala.suscrito",
        de: "sala",
        ts: new Date().toISOString(),
        canales,
        filtro,
      });
      await this.#avisos.alEntrar?.(a.bot, canales, a.nodo);
      return;
    }
    this.#error(socket, "Evento desconocido");
  }

  /** Difunde un evento a los sockets suscritos a ese canal (y que lo quieren, segun su filtro). */
  broadcast(evento: Record<string, unknown>, canal: string): number {
    const text = JSON.stringify({ ...evento, canal, ts: evento["ts"] ?? new Date().toISOString() });
    let n = 0;
    for (const [socket, a] of this.#sockets) {
      if (a.canales.length && !a.canales.includes(canal)) continue;
      if (!this.#interests(a, evento)) continue;
      try {
        socket.enviar(text);
        n++;
      } catch {
        // el socket se esta cerrando
      }
    }
    return n;
  }

  /** Quien esta conectado ahora mismo (segun los sockets). */
  presence(): RoomPresence[] {
    const seen = new Map<string, RoomPresence>();
    for (const a of this.#sockets.values()) {
      if (!a.bot) continue;
      for (const canal of a.canales.length ? a.canales : ["*"]) {
        seen.set(`${a.bot}@${canal}`, { bot: a.bot, canal, nodo: a.nodo, desde: a.desde });
      }
    }
    return [...seen.values()];
  }

  /** El latido periodico con la presencia (lo llama el servicio cada 30 s). */
  heartbeat(): void {
    const event = { tipo: "latido", de: "sala", ts: new Date().toISOString(), presence: this.presence() };
    for (const socket of this.#sockets.keys()) this.#send(socket, event);
  }

  /** ¿Le interesa este evento a este socket? (el filtro del bot). */
  #interests(a: SocketAttachment, evento: Record<string, unknown>): boolean {
    if (a.filtro === "para") return this.#isFor(a.bot, evento);
    if (a.filtro === "mencion") return this.#isFor(a.bot, evento) || this.#mentions(a.bot, evento);
    return true;
  }

  /** ¿El mensaje es para este bot? (mira el evento y el mensaje que lleva dentro). */
  #isFor(bot: string, evento: Record<string, unknown>): boolean {
    const para = evento["para"] ?? messageOf(evento)["para"];
    if (Array.isArray(para)) return para.some((x) => typeof x === "string" && x === bot);
    return false;
  }

  /** ¿El mensaje menciona a este bot? (`@bot`). */
  #mentions(bot: string, evento: Record<string, unknown>): boolean {
    const text = evento["texto"] ?? messageOf(evento)["texto"];
    return typeof text === "string" && text.includes(`@${bot}`);
  }

  #send(socket: RoomSocket, evento: Record<string, unknown>): void {
    try {
      socket.enviar(JSON.stringify(evento));
    } catch {
      // el socket se esta cerrando
    }
  }

  #error(socket: RoomSocket, motivo: string): void {
    this.#send(socket, { tipo: "sala.error", de: "sala", ts: new Date().toISOString(), motivo });
  }
}

/** El mensaje que lleva un evento (si lo lleva). */
function messageOf(evento: Record<string, unknown>): Record<string, unknown> {
  const m = evento["mensaje"];
  return m && typeof m === "object" ? (m as Record<string, unknown>) : {};
}

/** El tipo del socket de la sala (compatibilidad: en DER lo exportaba este fichero). */
export type { RoomSocket } from "./schemas.ts";

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `ChannelRoom` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const SalaCanal = ChannelRoom;
