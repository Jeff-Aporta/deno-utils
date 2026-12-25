---
title: Los scripts (las herramientas)
Estado: vigente
Autor: Jeff Aporta
tags: [agents, scripts]
aliases: [scripts]
---

# Los scripts (las herramientas)

Los **scripts** son las herramientas: escaneos, verificadores y pins. Con `--help`, salida JSON y códigos 0/1/2.

> El estándar completo vive en el repo `dsh-homogenize`: `agents/specs/estandar-homogenizacion.md`.

## Los scripts

| Script                                   | Para qué                                                                                                          |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| [secret-scan.mjs](secret-scan.mjs)       | La puerta obligatoria antes de cada push: este repo es PÚBLICO y no puede tener llaves, IPs ni rutas del sistema. |
| [pin.mjs](pin.mjs)                       | Fija (o consulta) el SHA pineado de un módulo.                                                                    |
| [vendorize.mjs](vendorize.mjs)           | Vendoriza un módulo en el repo del consumidor.                                                                    |
| [migrate-channel.ts](migrate-channel.ts) | La migración de las tablas del canal (renombres idempotentes, estado previo registrado y reversión).              |

## Los alias (dos olas)

Los nombres antiguos siguen funcionando **dos olas** (se retiran tras la Ola 5) para no romper a los consumidores:

| Alias                            | Sustituye a                    |
| -------------------------------- | ------------------------------ |
| [vendorizar.mjs](vendorizar.mjs) | [vendorize.mjs](vendorize.mjs) |
