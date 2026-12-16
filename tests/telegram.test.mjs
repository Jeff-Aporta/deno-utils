// tests/telegram.test.mjs — QUÉ hace la capa de Telegram (el transporte compartido).
//
// Lo que se comprueba (el QUÉ, no el cómo):
//   1. Un mensaje sale al chat de destino y devuelve el id que dio Telegram.
//   2. Un texto largo sale troceado (Telegram corta en 4096).
//   3. Si Telegram falla, el envío se reintenta y sale.
//   4. El token NO sale nunca en un error.
//   5. Un fichero local se sube al canal (multipart).
//   6. Editar, borrar y llamar a un método cualquiera funcionan.
//   7. El `extra` nunca puede cambiar el destino.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callTelegramMethod, deleteTelegramMessage, editTelegramMessage, sendTelegramMessage, splitTarget } from "../telegram.mjs";

/** Un fetch falso que responde como Telegram (y guarda lo que le pidieron). */
function fetchFalso(responder = () => ({ ok: true, message_id: 77 })) {
  const llamadas = [];
  const fn = async (url, op = {}) => {
    llamadas.push({ url, op });
    const r = responder(llamadas.length) ?? {};
    const cuerpo = r.cuerpo ?? { ok: true, result: { message_id: r.message_id ?? 77, ...(r.extra ?? {}) } };
    return {
      ok: r.ok ?? true,
      status: r.status ?? 200,
      text: async () => JSON.stringify(cuerpo),
      json: async () => cuerpo,
    };
  };
  fn.llamadas = llamadas;
  return fn;
}

/** La espera de los reintentos: en las pruebas, inmediata. */
const espera = async () => {};

test("un mensaje sale al chat de destino y devuelve el id que dio Telegram", async () => {
  const f = fetchFalso();
  const r = await sendTelegramMessage({
    token: "123:ABC",
    chatId: "8707019767",
    texto: "hola",
    fetch: f,
    espera,
  });
  assert.equal(r.id_externo, "77");
  assert.equal(f.llamadas.length, 1);
  assert.match(f.llamadas[0].url, /\/bot123:ABC\/sendMessage$/);
  const cuerpo = JSON.parse(f.llamadas[0].op.body);
  assert.equal(cuerpo.chat_id, "8707019767");
  assert.equal(cuerpo.text, "hola");
});

test("un texto largo sale troceado (Telegram no acepta 4096)", async () => {
  const f = fetchFalso();
  const r = await sendTelegramMessage({
    token: "t",
    chatId: "1",
    texto: "palabra ".repeat(1200),
    fetch: f,
    espera,
  });
  assert.ok(f.llamadas.length > 1, "un texto largo tiene que salir en varios trozos");
  for (const c of f.llamadas) {
    assert.ok(JSON.parse(c.op.body).text.length <= 3900, "un trozo es demasiado largo");
  }
  assert.ok(r.id_externo, "debe devolver el id del mensaje");
});

test("si Telegram falla, el envío se reintenta y sale", async () => {
  const f = fetchFalso((n) => (n === 1 ? { ok: false, status: 500, cuerpo: { ok: false, description: "boom" } } : {}));
  const r = await sendTelegramMessage({ token: "t", chatId: "1", texto: "hola", fetch: f, espera });
  assert.equal(r.id_externo, "77");
  assert.equal(f.llamadas.length, 2, "debe reintentar una vez");
});

test("el token no sale nunca en un error", async () => {
  const secreto = "123456:SECRETO";
  const f = fetchFalso(() => ({
    ok: false,
    status: 401,
    cuerpo: { ok: false, description: `token ${secreto} inválido` },
  }));
  await assert.rejects(
    () => sendTelegramMessage({ token: secreto, chatId: "1", texto: "hola", fetch: f, espera, intentos: 1 }),
    (e) => {
      assert.ok(!String(e.message).includes(secreto), `el token se filtró: ${e.message}`);
      assert.match(e.message, /Telegram rechazó/);
      return true;
    },
  );
});

test("un fichero local se sube al canal (multipart)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "deno-utils-tg-"));
  try {
    const archivo = join(dir, "factura.pdf");
    writeFileSync(archivo, "contenido");
    const f = fetchFalso();
    const r = await sendTelegramMessage({
      token: "t",
      chatId: "1",
      texto: "la factura",
      tipo: "documento",
      archivo,
      fetch: f,
      espera,
    });
    assert.equal(r.id_externo, "77");
    assert.match(f.llamadas[0].url, /\/sendDocument$/);
    assert.ok(f.llamadas[0].op.body instanceof FormData, "la subida tiene que ir en multipart");
    assert.ok(f.llamadas[0].op.body.get("document"), "el fichero no viaja en el campo `document`");
    const parte = f.llamadas[0].op.body.get("document");
    assert.equal(parte.name, "factura.pdf", 'el fichero tiene que ir con su nombre (no "blob")');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("editar un mensaje llama a editMessageText y devuelve su id", async () => {
  const f = fetchFalso(() => ({ cuerpo: { ok: true, result: { message_id: 42 } } }));
  const r = await editTelegramMessage({ token: "t", chatId: "1", mensaje_id: 42, texto: "corregido", fetch: f, espera });
  assert.equal(r.id_externo, "42");
  assert.match(f.llamadas[0].url, /\/editMessageText$/);
  assert.equal(JSON.parse(f.llamadas[0].op.body).text, "corregido");
});

test("borrar un mensaje llama a deleteMessage", async () => {
  const f = fetchFalso(() => ({ cuerpo: { ok: true, result: true } }));
  const r = await deleteTelegramMessage({ token: "t", chatId: "1", mensaje_id: 42, fetch: f, espera });
  assert.equal(r.resultado, true);
  assert.match(f.llamadas[0].url, /\/deleteMessage$/);
});

test("un método que no es un envío devuelve lo que dice Telegram", async () => {
  const f = fetchFalso(() => ({ cuerpo: { ok: true, result: { id: 9, username: "bot" } } }));
  const r = await callTelegramMethod({ token: "t", metodo: "getMe", fetch: f, espera });
  assert.equal(r.resultado.username, "bot");
  assert.match(f.llamadas[0].url, /\/getMe$/);
});

test("el extra nunca puede cambiar el destino", async () => {
  const f = fetchFalso();
  await sendTelegramMessage({
    token: "t",
    chatId: "1",
    texto: "hola",
    extra: { chat_id: "999", parse_mode: "HTML" },
    fetch: f,
    espera,
  });
  const cuerpo = JSON.parse(f.llamadas[0].op.body);
  assert.equal(cuerpo.chat_id, "1");
  assert.equal(cuerpo.parse_mode, "HTML");
});

test("el destino puede traer el tema detrás de `:`", () => {
  assert.deepEqual(splitTarget("8707019767:12"), ["8707019767", "12"]);
  assert.deepEqual(splitTarget("8707019767:12", "99"), ["8707019767", "99"]);
  assert.deepEqual(splitTarget("8707019767"), ["8707019767", null]);
});
