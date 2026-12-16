// tests/utilities.test.mjs — QUÉ hacen las utilidades transversales del repo.
//
//   - retry: espera creciente, Retry-After y el último error
//   - atomic: escribir sin dejar un fichero a medias
//   - telegram: trocear y enviar (con fetch simulado)
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { retry, retryAfterMs, waitUntil } from "../retry.mjs";
import { writeAtomic, writeJsonAtomic } from "../atomic.mjs";
import { sendTelegram, splitText } from "../telegram.mjs";

test("reintenta hasta que la operación funciona", async () => {
  let intentos = 0;
  const r = await retry(async () => {
    intentos++;
    if (intentos < 3) throw new Error("todavía no");
    return "bien";
  }, { intentos: 5, espera: async () => {} });
  assert.equal(r, "bien");
  assert.equal(intentos, 3);
});

test("si todos los intentos fallan, lanza el último error", async () => {
  await assert.rejects(
    () =>
      retry(async () => {
        throw new Error("el último");
      }, { intentos: 3, espera: async () => {} }),
    /el último/,
  );
});

test("la espera entre intentos crece y respeta el Retry-After", async () => {
  const esperas = [];
  await assert.rejects(() =>
    retry(async () => {
      const e = new Error("x");
      e.respuesta = { headers: { get: () => "7" } };
      throw e;
    }, { intentos: 3, espera: async (ms) => esperas.push(ms) })
  );
  assert.ok(esperas.length === 2);
  assert.equal(esperas[0], 7000, "el Retry-After manda");
});

test("el Retry-After se lee en segundos", () => {
  assert.equal(retryAfterMs({ headers: { get: () => "5" } }), 5000);
  assert.equal(retryAfterMs({ headers: { get: () => null } }), null);
});

test("waitUntil devuelve en cuanto la condición es cierta", async () => {
  let n = 0;
  const r = await waitUntil(async () => (++n >= 3 ? "ya" : null), { intentos: 10, esperaFn: async () => {} });
  assert.equal(r, "ya");
});

test("writeAtomic deja el fichero con el contenido entero (y sin temporales)", () => {
  const dir = mkdtempSync(join(tmpdir(), "deno-utils-fich-"));
  const destino = join(dir, "salida.txt");
  writeAtomic(destino, "contenido completo");
  assert.equal(readFileSync(destino, "utf8"), "contenido completo");
  assert.deepEqual(readdirSync(dir), ["salida.txt"], "no debe quedar ningún temporal");
});

test("writeAtomic crea la carpeta si no existe", () => {
  const dir = mkdtempSync(join(tmpdir(), "deno-utils-fich-"));
  const destino = join(dir, "nueva", "salida.json");
  writeJsonAtomic(destino, { ok: true });
  assert.ok(existsSync(destino));
  assert.deepEqual(JSON.parse(readFileSync(destino, "utf8")), { ok: true });
});

test("un texto largo se trocea y cada trozo se envía", async () => {
  const largos = [];
  const r = await sendTelegram({
    token: "token-de-prueba",
    chatId: 1,
    texto: "x".repeat(9000),
    fetch: async (url, op) => {
      largos.push(JSON.parse(op.body).text.length);
      return { ok: true, json: async () => ({ ok: true }) };
    },
  });
  assert.equal(r.ok, true);
  assert.equal(largos.length, 3);
  assert.ok(largos.every((n) => n <= 3900));
});

test("sin token o sin chat, el error lo dice claro", async () => {
  await assert.rejects(() => sendTelegram({ texto: "hola" }), /token/);
  await assert.rejects(() => sendTelegram({ token: "t", texto: "hola" }), /chat/);
});

test("splitText no parte palabras si puede", () => {
  const trozos = splitText("palabra ".repeat(1000).trim(), 100);
  assert.ok(trozos.length > 1);
  for (const t of trozos) assert.ok(t.length <= 100);
});
