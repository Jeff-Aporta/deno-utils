// free-ai/state.mjs — el estado de enfriamiento de las LLAVES y de los MODELOS.
//
// QUÉ GUARDA
//   - La LLAVE en enfriamiento (401/402/403 o el límite diario de la cuenta): hasta su reinicio.
//   - El MODELO en enfriamiento (404/5xx/429 del proveedor/tiempo agotado/respuesta vacía): 5 min y cada
//     fallo seguido lo dobla (5, 10, 20, 40 min…) hasta un tope de 6 h. Una respuesta válida lo deja a cero.
//
// El estado es un objeto { id: { until, step, failures, lastSuccess } } y se puede guardar en un fichero del
// nodo con escritura ATÓMICA (temporal + renombrar) para que todos los procesos lo respeten y para que
// sobreviva a un reinicio. La SONDA (una sola llamada cuando vence una pausa) se reclama con un fichero
// exclusivo (`wx`): dos procesos a la vez hacen UNA sola petición de prueba.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

/** El primer paso del enfriamiento de una LLAVE (y su tope): 20 s → 60 s → 3 min → 5 min. */
const KEY_FIRST_STEP_MS = 20000;
const KEY_MAX_MS = 300000;
/** El primer paso del enfriamiento de un MODELO (5 min) y su tope (6 h). */
const MODEL_FIRST_STEP_MS = 300000;
const MODEL_MAX_MS = 21600000;
/** Cada fallo seguido dobla la pausa del modelo. */
const MODEL_FACTOR = 2;
/** Cuánto vive la reserva de una sonda si el proceso se muere en mitad (2 min). */
const PROBE_TTL_MS = 120000;

/** El identificador de una llave (proveedor + cola de la llave). NUNCA la llave entera. */
export const keyId = (p) => `${p.prov}:${String(p.key ?? "").slice(-6)}`;

/** El identificador del estado de un MODELO (no se confunde con el de una llave). */
export const modelId = (prov, modelo) => `model:${prov}:${modelo}`;

/** Un nombre de fichero seguro para el fichero de la sonda. */
function safeName(id) {
  return String(id).replace(/[^a-zA-Z0-9._-]+/g, "_");
}

/** Escribe un fichero de forma atómica (temporal + renombrar). */
function writeAtomic(path, content) {
  const dir = dirname(path);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const temp = join(dir, `.${basename(path)}.${process?.pid ?? "tmp"}.tmp`);
  try {
    writeFileSync(temp, content);
    renameSync(temp, path);
  } catch (e) {
    try {
      rmSync(temp, { force: true });
    } catch { /* nada que limpiar */ }
    throw e;
  }
}

/** El almacén en memoria (sin fichero): lo usa un solo proceso. */
function memoryStore() {
  let data = {};
  const claims = new Map();
  return {
    read: () => data,
    write: (next) => {
      data = next ?? {};
    },
    /** La sonda la reclama un proceso y solo ese. */
    claim: (id, owner, ttlMs) => {
      const current = claims.get(id);
      if (current && current.until > Date.now() && current.owner !== owner) return false;
      claims.set(id, { owner, until: Date.now() + ttlMs });
      return true;
    },
    /** Se suelta la sonda (el proceso ya sabe el resultado). */
    release: (id, owner) => {
      const current = claims.get(id);
      if (current && current.owner === owner) claims.delete(id);
    },
  };
}

/** El almacén en un fichero (compartido por todos los procesos del nodo). */
function fileStore(path) {
  const probePath = (id) => `${path}.${safeName(id)}.probe`;
  return {
    path,
    read: () => {
      try {
        return JSON.parse(readFileSync(path, "utf8"));
      } catch {
        return {};
      }
    },
    write: (next) => {
      try {
        writeAtomic(path, JSON.stringify(next ?? {}, null, 2) + "\n");
      } catch { /* sin disco: se sigue en memoria */ }
    },
    /** La sonda la reclama un proceso y solo ese (el fichero se crea en exclusiva). */
    claim: (id, owner, ttlMs) => {
      const file = probePath(id);
      const write = () => {
        const fd = openSync(file, "wx");
        try {
          writeFileSync(fd, JSON.stringify({ owner, until: Date.now() + ttlMs }));
        } finally {
          closeSync(fd);
        }
        return true;
      };
      try {
        return write();
      } catch (e) {
        if (e?.code !== "EEXIST") return false;
      }
      // Ya había una sonda: si está caducada se libera y se vuelve a intentar.
      try {
        const current = JSON.parse(readFileSync(file, "utf8"));
        if ((current?.until ?? 0) > Date.now()) return false;
      } catch { /* sonda ilegible: se considera caducada */ }
      try {
        unlinkSync(file);
      } catch { /* otro proceso la quitó antes */ }
      try {
        return write();
      } catch {
        return false;
      }
    },
    /** Se suelta la sonda (el proceso ya sabe el resultado). */
    release: (id, owner) => {
      const file = probePath(id);
      try {
        const current = JSON.parse(readFileSync(file, "utf8"));
        if (current?.owner && current.owner !== owner) return;
      } catch { /* sonda ilegible: se libera */ }
      try {
        unlinkSync(file);
      } catch { /* ya no está */ }
    },
  };
}

/**
 * Un estado en memoria (sin fichero).
 * @param {object} [options]
 * @param {number} [options.modelFirstStepMs=300000] El primer paso del enfriamiento de un modelo (5 min).
 * @param {number} [options.modelMaxMs=21600000] El tope del enfriamiento de un modelo (6 h).
 */
export function inMemoryState(options = {}) {
  return buildState(memoryStore(), options);
}

/**
 * Un estado que además se guarda en un fichero JSON (para compartirlo entre procesos).
 * @param {string} path La ruta del fichero del nodo.
 * @param {object} [options] Las de `inMemoryState`.
 */
export function fileState(path, options = {}) {
  return buildState(fileStore(path), options);
}

/**
 * El estado a usar: el que le pase el consumidor (fichero o memoria).
 * @param {object|string} [options] `{ estado }` ya construido, o la ruta del fichero, o nada (memoria).
 */
export function stateFor(options = {}) {
  if (options && typeof options.read === "function") return options;
  // Compatibilidad: un estado construido con los nombres viejos (los del 11-dic-2026) sigue valiendo.
  if (options && typeof options.leer === "function") return adaptLegacyState(options);
  if (typeof options === "string") return fileState(options);
  const path = options?.path ?? options?.ruta;
  if (path) return fileState(path, options);
  return inMemoryState(options);
}

/** Adapta un estado con los nombres antiguos (`leer`, `enfriar`…) al contrato actual. */
function adaptLegacyState(old) {
  return {
    read: () => old.leer(),
    write: (next) => old.guardar(next),
    until: (id) => old.hasta(id),
    step: (id) => old.paso(id),
    next: () => old.siguiente(),
    cool: (id, ms) => old.enfriar(id, ms),
    heal: (id) => old.sana(id),
    isFree: (id) => old.libre(id),
    libre: (id) => old.libre(id),
    coolModel: (id, ms) => old.enfriar(id, ms),
    healModel: (id) => old.sana(id),
    modelUntil: (id) => old.hasta(id),
    modelFailures: (id) => old.paso(id),
    modelLastSuccess: (id) => 0,
    noteSuccess: () => {},
    claimProbe: () => true,
    releaseProbe: () => {},
  };
}

/** El estado que usan las llamadas: la escalera de la llave, la del modelo y la sonda. */
function buildState(store, options = {}) {
  const modelFirstStepMs = options.modelFirstStepMs ?? options.modelCooldownMs ?? MODEL_FIRST_STEP_MS;
  const modelMaxMs = options.modelMaxStepMs ?? options.modelCooldownMaxMs ?? MODEL_MAX_MS;
  const probeTtlMs = options.probeTtlMs ?? PROBE_TTL_MS;
  let turn = 0;

  /** Escribe un cambio sobre el estado que hay AHORA en el almacén (no sobre una copia vieja). */
  const mutate = (id, next) => {
    const data = store.read();
    if (next === null) delete data[id];
    else data[id] = { ...(data[id] ?? {}), ...next };
    store.write(data);
    return data[id];
  };

  return {
    /** Todo el estado (el fichero, si lo hay). */
    read: () => store.read(),
    /** Cambia el estado entero. */
    write: (next) => store.write(next),
    /** Hasta cuándo está en enfriamiento una llave o un modelo. */
    until: (id) => store.read()[id]?.until ?? 0,
    /** El último paso de enfriamiento que se aplicó. */
    step: (id) => store.read()[id]?.step ?? 0,
    /** El siguiente número de rotación (reparte la carga entre las llaves libres). */
    next: () => turn++,
    /** Enfría una LLAVE (escalera de 20 s → 60 s → 3 min → 5 min). */
    cool: (id, ms) => {
      const previous = store.read()[id];
      const step = ms ?? Math.min(KEY_MAX_MS, previous?.step ? previous.step * 3 : KEY_FIRST_STEP_MS);
      mutate(id, { until: Date.now() + step, step });
      return step;
    },
    /** Libera una llave (dejó de fallar). */
    heal: (id) => mutate(id, null),
    /** ¿Está libre esta llave (o este modelo)? */
    isFree: (id) => (store.read()[id]?.until ?? 0) < Date.now(),
    /**
     * Enfría un MODELO: 5 min y cada fallo seguido lo dobla, hasta el tope. Si la respuesta trae `retry-after`
     * mayor, manda ese.
     * @param {string} id El id del modelo (`modelId`).
     * @param {number} [ms] El `retry-after` en ms (si es mayor que la escalera, manda).
     */
    coolModel: (id, ms) => {
      const previous = store.read()[id];
      const failures = (previous?.failures ?? 0) + 1;
      const escalera = Math.min(modelMaxMs, previous?.step ? previous.step * MODEL_FACTOR : modelFirstStepMs);
      const step = Math.max(escalera, Number(ms) || 0);
      mutate(id, { until: Date.now() + step, step, failures });
      return step;
    },
    /** Un modelo que responde vuelve a cero (y se apunta su último acierto). */
    healModel: (id) => {
      const previous = store.read()[id];
      mutate(id, { until: 0, step: 0, failures: 0, lastSuccess: Date.now() });
      return previous?.lastSuccess ?? 0;
    },
    /** Hasta cuándo está en pausa el modelo. */
    modelUntil: (id) => store.read()[id]?.until ?? 0,
    /** Los fallos seguidos del modelo. */
    modelFailures: (id) => store.read()[id]?.failures ?? 0,
    /** Cuándo fue el último acierto del modelo (0 si nunca). */
    modelLastSuccess: (id) => store.read()[id]?.lastSuccess ?? 0,
    /** Apunta el acierto de un modelo. */
    noteSuccess: (id) => mutate(id, { lastSuccess: Date.now() }),
    /**
     * Reclama la SONDA de un modelo (una sola llamada cuando vence su pausa).
     * @returns {boolean} `true` si este proceso se queda con la sonda.
     */
    claimProbe: (id, owner, ttlMs) => store.claim(id, owner, ttlMs ?? probeTtlMs),
    /** Suelta la sonda (el proceso ya sabe el resultado). */
    releaseProbe: (id, owner) => store.release(id, owner),
    // `libre` es el nombre viejo: sigue dos olas (el plan de idioma del 11-dic-2026).
    libre: (id) => (store.read()[id]?.until ?? 0) < Date.now(),
  };
}

// ===================================================================================== aliases deprecated
// Los nombres viejos se quedan dos olas (el plan de idioma del 11-dic-2026 los retira en la ola de limpieza).

/** @deprecated Renombrado a `keyId` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const idLlave = keyId;
/** @deprecated Renombrado a `inMemoryState` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const estadoEnMemoria = inMemoryState;
/** @deprecated Renombrado a `fileState` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const estadoEnFichero = fileState;
/** @deprecated Renombrado a `stateFor` (migración de idioma, 11-dic-2026). Se retira tras la Ola 5. No usar en código nuevo. */
export const estadoDe = stateFor;
