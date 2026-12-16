// agents/scripts/vendorizar.mjs — ALIAS de `vendorize.mjs` (deprecated, se retira en dos olas).
//
// Los consumidores que aún llaman a este nombre siguen funcionando: el script delega en el nuevo.
import { vendorize } from "./vendorize.mjs";

export * from "./vendorize.mjs";
export { vendorize as vendorizar } from "./vendorize.mjs";

// Solo si se ejecuta directamente.
if (typeof process !== "undefined" && process.argv?.[1] && /vendorizar\.mjs$/.test(process.argv[1])) {
  const [consumer, sha, modules] = process.argv.slice(2);
  try {
    const m = vendorize(consumer, sha, modules);
    console.log(`✔ vendored ${m.modules.join(", ")}@${m.sha} in ${consumer}/vendor/deno-utils (${m.files.length} files)`);
  } catch (e) {
    console.error("✖ " + e.message);
    process.exitCode = 1;
  }
}
