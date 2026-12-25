// ia-gratis/cli.mjs — ALIAS @deprecated (autor, 11-dic-2026).
//
// El CLI se renombró a `free-ai/cli.mjs`: este fichero es el CAMINO VIEJO (el que siguen
// invocando los consumidores). Llama al CLI nuevo.
// SE RETIRA en la ola de limpieza del plan de idioma (`dsh-agentes/agents/specs/plan-idioma-codigo.md`, Ola 6).
import { main } from "../free-ai/cli.mjs";
import { pathToFileURL } from "node:url";

const executed = (() => {
  try {
    const arg = process?.argv?.[1];
    if (!arg) return false;
    return import.meta.url === pathToFileURL(arg).href;
  } catch {
    return false;
  }
})();

if (executed) {
  process.exitCode = await main(process.argv.slice(2));
}
