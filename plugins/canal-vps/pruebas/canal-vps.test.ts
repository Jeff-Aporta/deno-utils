/**
 * Pruebas del plugin `canal-vps` (el canal propio): publicación, listado desde una marca, edición, baja lógica,
 * reacciones y presencia.
 *
 * Se monta el plugin sobre SQLite en memoria, con el servidor y el router de DER, y se entra con el token del bot
 * (JWT HS256), que es la puerta del canal.
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { SecurityHooks } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createRouter, createServer, type Router } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { signJwtHs256 } from "@Jeff-Aporta/DER/src/03-plugins/00-common/jwt.ts";
import type { JwtHs256Claims } from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";
import { canalVpsServer } from "../server.ts";
import type { Mensaje, PresenciaVista, Reaccion } from "../schemas.ts";

/** El secreto de las pruebas (el JWT HS256 pide 32 caracteres o más). */
const SECRETO = "secreto-de-prueba-del-canal-vps-0123456789";

/** API del canal sobre SQLite en memoria. */
async function montar() {
  registry.secure(null);
  const db = sqliteDatabase();
  const canal = createServer(canalVpsServer, { db, cfg: { secreto: SECRETO }, services: {} });
  const router = createRouter([], { basePath: "/api", plugins: [canal] });
  const puertas: SecurityHooks = {};
  if (canal.security.extract) puertas.extract = canal.security.extract;
  if (canal.security.protected) puertas.protected = canal.security.protected;
  registry.secure(puertas);
  await router.seed();
  const cerrar = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar };
}

/** El token del bot (el que viaja en `Authorization`). */
function token(bot: string, canales?: string[]): Promise<string> {
  const claims: JwtHs256Claims = { sub: bot };
  if (canales) claims["canales"] = canales;
  return signJwtHs256(claims, SECRETO, { expiresIn: 3600 });
}

/** Llamada JSON al router. */
async function call(router: Router, method: string, path: string, opts: { body?: unknown; bot?: string } = {}) {
  const headers: Record<string, string> = {};
  if (opts.bot) headers["authorization"] = `Bearer ${await token(opts.bot)}`;
  const res = await router.fetch(
    new Request(`http://t/api/${path}`, {
      method,
      headers,
      ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }),
    }),
  );
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : undefined };
}

Deno.test("canal-vps: publica un mensaje (autor, canal, tipo y caducidad) y lo lista", async () => {
  const { router, cerrar } = await montar();
  const publicado = await call(router, "POST", "mensajes", {
    bot: "bot:ana",
    body: { canal: "general", texto: "listo", tipo: "aviso" },
  });
  assertEquals(publicado.status, 201, JSON.stringify(publicado.data));
  const mensaje = publicado.data as Mensaje;
  assertEquals(mensaje.autor, "bot:ana");
  assertEquals(mensaje.canal, "general");
  assertEquals(mensaje.tipo, "aviso");
  assertEquals(mensaje.texto, "listo");
  assertEquals(mensaje.borrado, false);
  assert(mensaje.caduca !== null, "el mensaje caduca");
  const lista = await call(router, "GET", "mensajes?canal=general", { bot: "bot:ana" });
  assertEquals(lista.status, 200, JSON.stringify(lista.data));
  assertEquals((lista.data as Mensaje[]).length, 1);
  const canales = await call(router, "GET", "canales", { bot: "bot:ana" });
  assertEquals((canales.data as { canal: string }[])[0]?.canal, "general");
  await cerrar();
});

Deno.test("canal-vps: editar cambia el texto y la baja es lógica (el mensaje no se lista)", async () => {
  const { router, cerrar } = await montar();
  const publicado = await call(router, "POST", "mensajes", { bot: "bot:ana", body: { canal: "general", texto: "primero" } });
  const id = (publicado.data as Mensaje).idmensaje;
  const editado = await call(router, "PATCH", `mensajes/${id}`, { bot: "bot:ana", body: { texto: "segundo" } });
  assertEquals(editado.status, 200, JSON.stringify(editado.data));
  assertEquals((editado.data as Mensaje).texto, "segundo");
  const baja = await call(router, "DELETE", `mensajes/${id}`, { bot: "bot:ana" });
  assertEquals(baja.status, 200, JSON.stringify(baja.data));
  assertEquals((baja.data as Mensaje).borrado, true);
  const lista = await call(router, "GET", "mensajes?canal=general", { bot: "bot:ana" });
  assertEquals((lista.data as Mensaje[]).length, 0, "el mensaje dado de baja no se lista");
  await cerrar();
});

Deno.test("canal-vps: reaccionar a un mensaje", async () => {
  const { router, cerrar } = await montar();
  const publicado = await call(router, "POST", "mensajes", { bot: "bot:ana", body: { canal: "general", texto: "hola" } });
  const id = (publicado.data as Mensaje).idmensaje;
  const reaccion = await call(router, "POST", "reacciones", { bot: "bot:ana", body: { idmensaje: id, emoji: "ok" } });
  assertEquals(reaccion.status, 201, JSON.stringify(reaccion.data));
  assertEquals((reaccion.data as Reaccion).bot, "bot:ana");
  assertEquals((reaccion.data as Reaccion).emoji, "ok");
  const lista = await call(router, "GET", `reacciones?idmensaje=${id}`, { bot: "bot:ana" });
  assertEquals((lista.data as Reaccion[]).length, 1);
  await cerrar();
});

Deno.test("canal-vps: el latido deja al bot presente y en línea", async () => {
  const { router, cerrar } = await montar();
  const latido = await call(router, "POST", "presencia/latido", { bot: "bot:ana", body: { canales: ["general"] } });
  assertEquals(latido.status, 200, JSON.stringify(latido.data));
  assertEquals((latido.data as { bot: string }).bot, "bot:ana");
  const presencia = await call(router, "GET", "presencia", { bot: "bot:ana" });
  assertEquals(presencia.status, 200, JSON.stringify(presencia.data));
  const filas = presencia.data as PresenciaVista[];
  assertEquals(filas.length, 1);
  assertEquals(filas[0]?.bot, "bot:ana");
  assertEquals(filas[0]?.canal, "general");
  assertEquals(filas[0]?.en_linea, true);
  await cerrar();
});

Deno.test("canal-vps: sin token no se publica (la puerta del canal)", async () => {
  const { router, cerrar } = await montar();
  const anonimo = await call(router, "POST", "mensajes", { body: { canal: "general", texto: "hola" } });
  assertEquals(anonimo.status, 401);
  await cerrar();
});
