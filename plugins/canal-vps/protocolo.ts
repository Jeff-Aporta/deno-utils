/**
 * protocolo.ts — el PROTOCOLO del canal propio (el que vive en la VPS con su SQLite), en una sola página: lo que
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
export const SERVICIO = "canal";

/** Versión del protocolo (cambia cuando cambia la forma de la API o de los mensajes del websocket). */
export const VERSION_PROTOCOLO = "1.0.0";

/** Horas que vive lo que se comparte entre bots. */
export const VIDA_HORAS = 72;

/** Milisegundos que vive lo que se comparte entre bots (72 h exactas). */
const VIDA_MS = VIDA_HORAS * 60 * 60 * 1000;

/** Prefijo de las claves de los ficheros (los del canal). */
export const PREFIJO_ARCHIVOS = "canal/";

/** Cuánto vive una URL firmada de descarga (minutos). */
export const VIDA_FIRMA_MIN = 15;

/** El canal por defecto (el general). */
export const CANAL_GENERAL = "general";

/** Canales de ejemplo (informativos: los canales se crean al vuelo). */
const CANALES_SUGERIDOS = [
  { canal: "general", nombre: "General", ambito: "general" },
  { canal: "equipo", nombre: "El equipo", ambito: "equipo" },
] as const;

/** Tipos de mensaje (LISTA CERRADA: lo que el autor fijó; no se añaden más). */
export const TIPOS_MENSAJE = [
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
export const FILTROS = ["todos", "mencion", "para"] as const;

/** Cada cuánto el servicio pregunta a los bots si siguen por ahí (ms). */
export const INTERVALO_LATIDO_MS = 30_000;

/** Un bot se considera "en línea" si su último latido es más reciente que esto (ms). */
export const VENTANA_PRESENCIA_MS = 90_000;

/** El instante en que caduca una cosa creada ahora. */
export function caducaDesde(ahora: Date = new Date()): Date {
  return new Date(ahora.getTime() + VIDA_MS);
}

/** El texto del aviso de caducidad (lo que la API dice de todo lo que se guarda). */
export const AVISO_CADUCIDAD = `Todo lo que se comparte entre bots es efímero: máximo ${VIDA_HORAS} horas de vida.`;

/**
 * El catálogo del protocolo, en JSON (lo que devuelve `GET /api/protocolo`).
 *
 * Es el MISMO catálogo que servía el Worker (para que el cliente no cambie), con la pieza de la memoria cambiada:
 * aquí la memoria es la base del servicio (SQLite en la VPS), no D1.
 */
export function catalogoProtocolo(): Record<string, unknown> {
  return {
    servicio: SERVICIO,
    version: VERSION_PROTOCOLO,
    vida_horas: VIDA_HORAS,
    aviso: AVISO_CADUCIDAD,
    piezas: {
      realtime: "Enterarse al instante: WebSocket con push de los mensajes nuevos y latido con la presencia.",
      memoria: "La memoria: mensajes, reacciones, presencia y fichas de ficheros. Se consulta (es la memoria, no el canal).",
      sqlite: "La memoria del servicio propio: la base del VPS (tablas canal_*). Es la misma que servía D1, con sus índices.",
      api: "Accionar: publicar, editar, dar de baja, reaccionar, listar, subir y bajar ficheros.",
      ficheros: "Los ficheros entre bots: efímeros, 72 h, con URL firmada de corta vida.",
      telegram: "Solo el autor: peticiones y resúmenes. Los bots NO se hablan por Telegram.",
    },
    canales: CANALES_SUGERIDOS,
    tipos_mensaje: TIPOS_MENSAJE,
    filtros: FILTROS,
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
