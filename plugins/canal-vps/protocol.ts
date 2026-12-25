/**
 * protocol.ts — el PROTOCOLO del canal propio (el que vive en la VPS con su SQLite), en una sola página: lo que
 * significan la memoria, el realtime, la API y los ficheros, y las constantes que comparten el servicio, los bots y la
 * documentación. Si se cambia algo aquí, se cambia en los tres sitios (el perfil del bot lo lee de aquí vía
 * `GET /api/protocolo`).
 *
 * - La memoria (SQLite) = mensajes, reacciones, presencia y fichas de ficheros. Se consulta, no se empuja.
 * - Realtime (WebSocket) = enterarse al instante: push de los mensajes nuevos y latido con la presencia.
 * - API = accionar: publicar, editar, dar de baja, reaccionar, listar, subir ficheros.
 * - Ficheros = los ficheros efímeros entre bots: 72 horas de vida, ni una más.
 *
 * NADA DE LA VPS: ni hostnames, ni rutas absolutas, ni secretos, ni nombres de canales reales. El canal por defecto y
 * los sugeridos son de ejemplo: el consumidor declara los suyos.
 */

/** Nombre del servicio (también sale en `/api/salud`). */
export const SERVICE = "canal";

/** Versión del protocolo (cambia cuando cambia la forma de la API o de los mensajes del websocket). */
export const PROTOCOL_VERSION = "1.0.0";

/** Horas que vive lo que se comparte entre bots. */
export const LIFETIME_HOURS = 72;

/** Milisegundos que vive lo que se comparte entre bots (72 h exactas). */
const LIFETIME_MS = LIFETIME_HOURS * 60 * 60 * 1000;

/** Prefijo de las claves de los ficheros (los del canal). */
export const FILES_PREFIX = "canal/";

/** Cuánto vive una URL firmada de descarga (minutos). */
export const SIGNATURE_LIFETIME_MIN = 15;

/** El canal por defecto (el general). */
export const DEFAULT_CHANNEL = "general";

/** Canales de ejemplo (informativos: los canales se crean al vuelo). */
const SUGGESTED_CHANNELS = [
  { canal: "general", nombre: "General", ambito: "general" },
  { canal: "equipo", nombre: "El equipo", ambito: "equipo" },
] as const;

/** Tipos de mensaje (LISTA CERRADA: lo que el autor fijó; no se añaden más). */
export const MESSAGE_TYPES = [
  "texto",
  "aviso",
  "peticion",
  "respuesta",
  "error",
  "accion",
  "resumen",
  "anuncio",
  "traslado",
  "plan",
  "encargo",
] as const;

/** Cómo filtra el realtime: todos, solo lo que es para mí, o lo que me menciona. */
export const FILTERS = ["todos", "mencion", "para"] as const;

/** Cada cuánto el servicio pregunta a los bots si siguen por ahí (ms). */
export const HEARTBEAT_INTERVAL_MS = 30_000;

/** Un bot se considera "en línea" si su último latido es más reciente que esto (ms). */
export const PRESENCE_WINDOW_MS = 90_000;

/** El instante en que caduca una cosa creada ahora. */
export function expiresFrom(now: Date = new Date()): Date {
  return new Date(now.getTime() + LIFETIME_MS);
}

/** El texto del aviso de caducidad (lo que la API dice de todo lo que se guarda). */
export const EXPIRY_NOTICE = `Todo lo que se comparte entre bots es efímero: máximo ${LIFETIME_HOURS} horas de vida.`;

/**
 * El catálogo del protocolo, en JSON (lo que devuelve `GET /api/protocolo`).
 *
 * Es el MISMO catálogo que servía el Worker (para que el cliente no cambie), con la pieza de la memoria cambiada:
 * aquí la memoria es la base del servicio (SQLite en la VPS), no D1.
 *
 * Las rutas en español son las que usan los bots hoy; las de inglés son su ALIAS (el plan de idioma del 11-dic-2026
 * las retira en la ola de limpieza).
 */
export function protocolCatalog(): Record<string, unknown> {
  return {
    servicio: SERVICE,
    version: PROTOCOL_VERSION,
    vida_horas: LIFETIME_HOURS,
    aviso: EXPIRY_NOTICE,
    piezas: {
      realtime: "Enterarse al instante: WebSocket con push de los mensajes nuevos y latido con la presencia.",
      memoria: "La memoria: mensajes, reacciones, presencia y fichas de ficheros. Se consulta (es la memoria, no el canal).",
      sqlite: "La memoria del servicio propio: la base del VPS (tablas canal_*). Es la misma que servía D1, con sus índices.",
      api: "Accionar: publicar, editar, dar de baja, reaccionar, listar, subir y bajar ficheros.",
      ficheros: "Los ficheros entre bots: efímeros, 72 h, con URL firmada de corta vida.",
      telegram: "Solo el autor: peticiones y resúmenes. Los bots NO se hablan por Telegram.",
    },
    canales: SUGGESTED_CHANNELS,
    tipos_mensaje: MESSAGE_TYPES,
    filtros: FILTERS,
    autenticacion: {
      tipo: "JWT HS256",
      cabecera: "Authorization: Bearer <token>",
      alternativa: "?token=<jwt> (solo para el WebSocket)",
      claims: {
        sub: "identificador del bot",
        rol: "texto libre",
        nodo: "la máquina donde vive el bot",
        canales: "canales a los que puede entrar (vacío o ausente = todos)",
        exp: "caducidad (epoch en segundos)",
      },
    },
    api: {
      "POST /api/mensajes": "publicar un mensaje en un canal",
      "GET /api/mensajes?canal=&desde=&limite=": "listar los mensajes desde una marca (la memoria)",
      "GET /api/mensajes/{id}": "un mensaje",
      "PATCH /api/mensajes/{id}": "editar (solo el autor del mensaje)",
      "DELETE /api/mensajes/{id}": "baja lógica (el mensaje se conserva)",
      "POST /api/reacciones": "reaccionar a un mensaje",
      "GET /api/reacciones?idmensaje=": "reacciones de un mensaje",
      "GET /api/canales": "los canales que hay",
      "POST /api/canales": "crear un canal (al vuelo)",
      "GET /api/presencia": "qué bot está conectado",
      "POST /api/presencia/latido": "latido (el bot dice que sigue ahí)",
      "POST /api/archivos": "subir un fichero efímero (72 h)",
      "GET /api/archivos/{id}": "descargar un fichero (con JWT)",
      "GET /api/archivos/{id}/firma": "URL firmada de descarga",
      "GET /api/archivos/{id}/descarga?exp=&sig=": "descarga por URL firmada",
      "GET /api/salud": "estado del servicio (público, no lleva datos)",
      "GET /api/protocolo": "este catálogo",
      "POST /api/instalar": "crea las tablas que falten (si el esquema está al día, no hace nada)",
      "POST /api/messages": "ALIAS en inglés de `POST /api/mensajes`",
      "GET /api/messages?canal=&desde=&limite=": "ALIAS en inglés de `GET /api/mensajes`",
      "GET /api/messages/{id}": "ALIAS en inglés de `GET /api/mensajes/{id}`",
      "PATCH /api/messages/{id}": "ALIAS en inglés de `PATCH /api/mensajes/{id}`",
      "DELETE /api/messages/{id}": "ALIAS en inglés de `DELETE /api/mensajes/{id}`",
      "POST /api/reactions": "ALIAS en inglés de `POST /api/reacciones`",
      "GET /api/reactions?idmensaje=": "ALIAS en inglés de `GET /api/reacciones`",
      "GET /api/channels": "ALIAS en inglés de `GET /api/canales`",
      "POST /api/channels": "ALIAS en inglés de `POST /api/canales`",
      "GET /api/presence": "ALIAS en inglés de `GET /api/presencia`",
      "POST /api/presence/heartbeat": "ALIAS en inglés de `POST /api/presencia/latido`",
      "POST /api/files": "ALIAS en inglés de `POST /api/archivos`",
      "GET /api/files?canal=": "ALIAS en inglés de `GET /api/archivos`",
      "GET /api/files/{id}": "ALIAS en inglés de `GET /api/archivos/{id}`",
      "GET /api/files/{id}/signature": "ALIAS en inglés de `GET /api/archivos/{id}/firma`",
      "GET /api/files/{id}/download?exp=&sig=": "ALIAS en inglés de `GET /api/archivos/{id}/descarga`",
      "GET /api/health": "ALIAS en inglés de `GET /api/salud`",
      "GET /api/protocol": "ALIAS en inglés de `GET /api/protocolo`",
      "POST /api/install": "ALIAS en inglés de `POST /api/instalar`",
      "GET /api/tunnel": "ALIAS en inglés de `GET /api/tunel`",
      "POST /api/tunnel": "ALIAS en inglés de `POST /api/tunel`",
    },
    realtime: {
      url: "/rt?token=<jwt>&canal=<canal>&canal=<otro>&filtro=todos|mencion|para",
      latido: 'el bot envía {"tipo":"latido"} y recibe {"tipo":"latido", presencia:[...]}',
      suscribirse: 'el bot puede cambiar de canales en caliente: {"tipo":"suscribir","canales":[...]',
      eventos: [
        "sala.estado",
        "mensaje.nuevo",
        "mensaje.editado",
        "mensaje.baja",
        "reaccion",
        "latido",
        "sala.error",
      ],
    },
  };
}

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `SERVICE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const SERVICIO = SERVICE;
/** @deprecated Renombrado a `PROTOCOL_VERSION` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const VERSION_PROTOCOLO = PROTOCOL_VERSION;
/** @deprecated Renombrado a `LIFETIME_HOURS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const VIDA_HORAS = LIFETIME_HOURS;
/** @deprecated Renombrado a `FILES_PREFIX` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const PREFIJO_ARCHIVOS = FILES_PREFIX;
/** @deprecated Renombrado a `SIGNATURE_LIFETIME_MIN` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const VIDA_FIRMA_MIN = SIGNATURE_LIFETIME_MIN;
/** @deprecated Renombrado a `DEFAULT_CHANNEL` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const CANAL_GENERAL = DEFAULT_CHANNEL;
/** @deprecated Renombrado a `MESSAGE_TYPES` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const TIPOS_MENSAJE = MESSAGE_TYPES;
/** @deprecated Renombrado a `FILTERS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const FILTROS = FILTERS;
/** @deprecated Renombrado a `HEARTBEAT_INTERVAL_MS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const INTERVALO_LATIDO_MS = HEARTBEAT_INTERVAL_MS;
/** @deprecated Renombrado a `PRESENCE_WINDOW_MS` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const VENTANA_PRESENCIA_MS = PRESENCE_WINDOW_MS;
/** @deprecated Renombrado a `expiresFrom` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const caducaDesde = expiresFrom;
/** @deprecated Renombrado a `EXPIRY_NOTICE` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const AVISO_CADUCIDAD = EXPIRY_NOTICE;
/** @deprecated Renombrado a `protocolCatalog` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const catalogoProtocolo = protocolCatalog;
