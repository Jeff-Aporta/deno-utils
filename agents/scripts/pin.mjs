// agentes/scripts/pin.mjs — el SHA que se está usando ahora, y el que hay en cada consumidor.
//
//   node agentes/scripts/pin.mjs            → el pin de este repo
//   node agentes/scripts/pin.mjs --consumidores <carpeta> [...]  → el pin de cada consumidor
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const RAIZ = join(fileURLToPath(import.meta.url), '..', '..', '..');

/** El SHA del HEAD de este repo. */
export function shaActual() {
  return execFileSync('git', ['-C', RAIZ, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}

/** El pin declarado en un consumidor (vendor/deno-utils/vendor.json). */
export function pinDe(consumidor) {
  const manifiesto = join(consumidor, 'vendor', 'deno-utils', 'vendor.json');
  if (!existsSync(manifiesto)) return null;
  try { return JSON.parse(readFileSync(manifiesto, 'utf8')); } catch { return null; }
}

/** El pin de varios consumidores, con la diferencia respecto al actual. */
export function pinesDe(consumidores) {
  const actual = shaActual();
  return consumidores.map((c) => {
    const p = pinDe(c);
    return {
      consumidor: c,
      sha: p?.sha ?? null,
      alDia: p?.sha === actual,
      atras: p?.sha ? actual.slice(0, 8) + ' vs ' + p.sha.slice(0, 8) : 'sin vendorizar',
    };
  });
}

// Solo si se ejecuta directamente.
if (typeof process !== 'undefined' && process.argv?.[1] && /pin\.mjs$/.test(process.argv[1])) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--consumidores');
  if (i >= 0) {
    for (const c of args.slice(i + 1)) {
      const p = pinesDe([c])[0];
      console.log(`${p.alDia ? '✔' : '✖'} ${p.consumidor}: ${p.sha ?? 'sin pin'} (${p.atras})`);
    }
  } else {
    console.log(shaActual());
  }
}
void relative;
