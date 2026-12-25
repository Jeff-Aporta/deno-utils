/**
 * agents/scripts/migrate-channel.ts — la MIGRACIÓN del canal (tablas) para el consumidor que ya tenía los plugins dentro de DER.
 *
 * Qué hace:
 *   1. Aplica los renombres de tabla de DER (los del canal entre otros): las tablas viejas (`der_canal_*`,
 *      `com_canal_*`, `com_canal_vps_*`) pasan a sus nombres nuevos (`canal_ref_*` del plugin de referencia y
 *      `canal_*` del plugin canónico, los mismos del Worker `estudio-canal`).
 *   2. REGISTRA el estado previo (tabla vieja, tabla nueva y cuántas filas tenía) en `sis_migracion_estado`.
 *   3. Con `--revert` deshace lo hecho (vuelve a renombrar al revés), sin pisar nada.
 *
 * Es idempotente: si la tabla vieja no existe, no hace nada; si la nueva ya existe, no la pisa.
 *
 * Uso:
 *   deno run -A agents/scripts/migrate-channel.ts --db <ruta.sqlite>
 *   deno run -A agents/scripts/migrate-channel.ts --db <ruta.sqlite> --revert
 *   deno run -A agents/scripts/migrate-channel.ts --db <ruta.sqlite> --state
 *
 * Sale con 0 si todo va bien, 1 si hay un error.
 */
import { aplicarRenombres, estadoMigraciones, revertirRenombres } from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";

/** Lo que el script imprime (JSON) y lo que devuelve. */
type Result = {
  db: string;
  renames: string[];
  reverted: string[];
  state: { id: string; fecha: string; de: string; a: string; filas: number }[];
};

/** Los argumentos de la línea de órdenes. */
function parseArgs(argv: string[]): { db: string; revert: boolean; stateOnly: boolean } {
  const args = argv.slice(2);
  const db = args[args.indexOf("--db") + 1] ?? "";
  // `--revertir` y `--estado` son los nombres viejos (deprecated): siguen funcionando.
  return {
    db,
    revert: args.includes("--revert") || args.includes("--revertir"),
    stateOnly: args.includes("--state") || args.includes("--estado"),
  };
}

/** Los argumentos pedidos. */
function help(): string {
  return [
    "migrate-channel.ts --db <ruta.sqlite> [--revert] [--state]",
    "",
    "  --db <ruta>   la base SQLite del consumidor (obligatorio)",
    "  --revert      deshace los renombres registrados (vuelve al estado previo)",
    "  --state       solo muestra el estado previo registrado",
  ].join("\n");
}

/** El punto de entrada. */
async function main(): Promise<number> {
  const args = parseArgs(Deno.args);
  if (!args.db) {
    console.error(help());
    return 1;
  }
  const db = sqliteDatabase(args.db);
  try {
    const renames = args.stateOnly ? [] : args.revert ? [] : await aplicarRenombres(db.kysely);
    const reverted = args.revert ? await revertirRenombres(db.kysely) : [];
    const result: Result = { db: args.db, renames, reverted, state: await estadoMigraciones(db.kysely) };
    console.log(JSON.stringify(result, null, 2));
    return 0;
  } finally {
    await db.destroy();
  }
}

if (import.meta.main) {
  const code = await main();
  Deno.exit(code);
}
