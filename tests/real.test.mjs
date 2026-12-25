// tests/real.test.mjs — la prueba REAL con llaves (se salta sola si no hay llaves).
//
// No falla nunca por falta de llaves: si este nodo no tiene llaves, la prueba se marca como saltada.
// Las llaves de este nodo llegan por el ENTORNO o por los ficheros que declare en IA_GRATIS_ARCHIVOS
// (aquí no hay ninguna ruta del sistema: este repo es público).
import { test } from "node:test";
import assert from "node:assert/strict";
import { completeFree, keys, transcribeFree } from "../free-ai/mod.mjs";

/** Los ficheros de llaves que declara ESTE nodo (los que el consumidor pone en IA_GRATIS_ARCHIVOS). */
const FICHEROS = String(process.env.IA_GRATIS_ARCHIVOS ?? "")
  .split(/[;\n]/)
  .map((x) => x.trim())
  .filter(Boolean);

/** Si este nodo tiene llaves de Groq para probar de verdad. */
const hayLlaves = () => keys({ archivos: FICHEROS }).groq.length > 0;

test(
  "real: una completación de lenguaje con las llaves del nodo",
  { skip: !hayLlaves() && "sin llaves de Groq en este nodo" },
  async () => {
    const r = await completeFree(
      [{ role: "user", content: 'Responde solo con un JSON: {"ok":true}' }],
      { json: true, maxTokens: 100, archivos: FICHEROS },
    );
    assert.equal(r.ok, true);
    assert.ok(r._modelo, "debe decir qué modelo respondió");
  },
);

test("real: la transcripción con las llaves del nodo", { skip: !hayLlaves() && "sin llaves de Groq en este nodo" }, async () => {
  // Un WAV de silencio mínimo: comprueba el camino de la petición, no la calidad de la transcripción.
  const wav = Buffer.alloc(44 + 800);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + 800, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(800, 40);
  const r = await transcribeFree(wav, { nombre: "prueba.wav", tipo: "audio/wav", archivos: FICHEROS });
  assert.equal(typeof r.texto, "string");
  assert.ok(r._modelo.startsWith("groq/"));
});
