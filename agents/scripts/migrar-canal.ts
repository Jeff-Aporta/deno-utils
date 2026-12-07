/**
 * migrar-canal.ts — la MIGRACIÓN del canal (tablas) para el consumidor que ya tenía los plugins dentro de DER.
 *
 * Qué hace:
 *   1. Aplica los renombres de tabla de DER (los del canal entre otros): las tablas viejas (`der_canal_*`,
 *      `com_canal_*`, `com_canal_vps_*`) pasan a sus nombres nuevos (`canal_ref_*` del plugin de referencia y
 *      `canal_*` del plugin canónico, los mismos del Worker `estudio-canal`).
 *   2. REGISTRA el estado previo (tabla vieja, tabla nueva y cuántas filas tenía) en `sis_migracion_estado`.
 *   3. Con `--revertir` deshace lo hecho (vuelve a renombrar al revés), sin pisar nada.
 *
 * Es idempotente: si la tabla vieja no existe, no hace nada; si la nueva ya existe, no la pisa.
 *
 * Uso:
 *   deno run -A agents/scripts/migrar-canal.ts --db <ruta.sqlite>
 *   deno run -A agents/scripts/migrar-canal.ts --db <ruta.sqlite> --revertir
 *   deno run -A agents/scripts/migrar-canal.ts --db <ruta.sqlite> --estado
 *
 * Sale con 0 si todo va bien, 1 si hay un error.
 */
import { aplicarRenombres, estadoMigraciones, revertirRenombres } from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";

/** Lo que el script imprime (JSON) y lo que devuelve. */
type Resultado = { db: string; renombres: string[]; revertidos: string[]; estado: { id: string; fecha: string; de: string; a: string; filas: number }[] };

/** Los argumentos de la línea de órdenes. */
function argumentos(argv: string[]): { db: string; revertir: boolean; soloEstado: boolean } {
  const args = argv.slice(2);
  const db = args[args.indexOf("--db") + 1] ?? "";
  return { db, revertir: args.includes("--revertir"), soloEstado: args.includes("--estado") };
}

/** Los argumentos pedidos. */
function ayuda(): string {
  return [
    "migrar-canal.ts --db <ruta.sqlite> [--revertir] [--estado]",
    "",
    "  --db <ruta>   la base SQLite del consumidor (obligatorio)",
    "  --revertir    deshace los renombres registrados (vuelve al estado previo)",
    "  --estado      solo muestra el estado previo registrado",
  ].join("\n");
}

/** El punto de entrada. */
async function main(): Promise<number> {
  const args = argumentos(Deno.args);
  if (!args.db) {
    console.error(ayuda());
    return 1;
  }
  const db = sqliteDatabase(args.db);
  try {
    const renombres = args.soloEstado ? [] : args.revertir ? [] : await aplicarRenombres(db.kysely);
    const revertidos = args.revertir ? await revertirRenombres(db.kysely) : [];
    const resultado: Resultado = { db: args.db, renombres, revertidos, estado: await estadoMigraciones(db.kysely) };
    console.log(JSON.stringify(resultado, null, 2));
    return 0;
  } finally {
    await db.destroy();
  }
}

if (import.meta.main) {
  const codigo = await main();
  Deno.exit(codigo);
}
