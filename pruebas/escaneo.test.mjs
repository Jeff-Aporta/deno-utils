// pruebas/escaneo.test.mjs — la puerta del repo: nada de secretos ni de datos del sistema.
//
// deno-utils es PÚBLICO. Esta prueba recorre TODO el repo y falla si encuentra una llave,
// una IP, un host, una ruta absoluta de la máquina o una ruta de secretos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escanear } from '../agents/scripts/escaneo-secretos.mjs';

test('el repo no tiene secretos ni datos del sistema', () => {
  const hallazgos = escanear();
  const lista = hallazgos.map((h) => `${h.fichero}:${h.linea} · ${h.que} · ${h.trozo}`).join('\n');
  assert.equal(hallazgos.length, 0, `deno-utils es PÚBLICO: hay que quitar esto:\n${lista}`);
});
