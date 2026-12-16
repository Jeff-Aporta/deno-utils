// plugins/canal-vps/protocolo.ts — ALIAS @deprecated (autor, 11-dic-2026).
//
// El catálogo del protocolo se renombró a `protocol.ts`: este fichero es el CAMINO VIEJO (el que siguen
// importando los consumidores por CDN con el SHA pineado). Reexporta el módulo nuevo.
// SE RETIRA en la ola de limpieza del plan de idioma (`dsh-agentes/agents/specs/plan-idioma-codigo.md`, Ola 6).
export * from "./protocol.ts";
