// free-ai/state.mjs — el estado de enfriamiento de las llaves.
//
// Una llave que falla (429/402/5xx o cuota) entra en enfriamiento: se salta hasta que se enfría.
// El estado es un objeto { id: { hasta, paso } } y se puede guardar en un fichero (configurable)
// para que varios procesos del mismo nodo no machaquen la misma llave.
//
// Escalón del enfriamiento: 20 s → 60 s → 3 min → 5 min (tope). Si la respuesta trae `retry-after`,
// ese manda.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const MAX_MS = 300000; // 5 minutos
const FIRST_STEP_MS = 20000; // 20 segundos

/** El identificador de una llave (proveedor + cola de la llave). NUNCA la llave entera. */
export const keyId = (p) => `${p.prov}:${String(p.key ?? "").slice(-6)}`;

/** Un estado en memoria (sin fichero). */
export function inMemoryState() {
  let data = {};
  let turn = 0;
  return {
    read: () => data,
    write: (next) => {
      data = next ?? {};
    },
    until: (id) => data[id]?.hasta ?? 0,
    step: (id) => data[id]?.paso ?? 0,
    /** El siguiente número de rotación (reparte la carga entre las llaves libres). */
    next: () => turn++,
    cool: (id, ms) => {
      const previous = data[id];
      const step = ms ?? Math.min(MAX_MS, previous?.paso ? previous.paso * 3 : FIRST_STEP_MS);
      data[id] = { hasta: Date.now() + step, paso: step };
      return step;
    },
    heal: (id) => {
      if (data[id]) delete data[id];
    },
    isFree: (id) => (data[id]?.hasta ?? 0) < Date.now(),
    // `libre` es el nombre viejo: sigue dos olas (el plan de idioma del 11-dic-2026).
    libre: (id) => (data[id]?.hasta ?? 0) < Date.now(),
  };
}

/** Un estado que además se guarda en un fichero JSON (para compartirlo entre procesos). */
export function fileState(path) {
  const base = inMemoryState();
  const load = () => {
    try {
      base.write(JSON.parse(readFileSync(path, "utf8")));
    } catch {
      base.write({});
    }
  };
  const persist = () => {
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify(base.read()));
    } catch { /* sin disco: se sigue en memoria */ }
  };
  load();
  return {
    read: base.read,
    write: (next) => {
      base.write(next);
      persist();
    },
    until: base.until,
    step: base.step,
    next: base.next,
    cool: (id, ms) => {
      const p = base.cool(id, ms);
      persist();
      return p;
    },
    heal: (id) => {
      base.heal(id);
      persist();
    },
    isFree: base.isFree,
    // `libre` es el nombre viejo: sigue dos olas (el plan de idioma del 11-dic-2026).
    libre: base.isFree,
  };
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
  if (path) return fileState(path);
  return inMemoryState();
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
