---
title: Los scripts (las herramientas)
Estado: vigente
Autor: Jeff Aporta
tags: [agents, scripts]
aliases: [scripts]
---

# Los scripts (las herramientas)

Los **scripts** son las herramientas: escaneos, verificadores y pins. Con `--ayuda`, salida JSON y códigos 0/1/2.

> El estándar completo: [estandar-homogenizacion.md](../specs/estandar-homogenizacion.md).

## Los scripts

| Script | Para qué |
|---|---|
| [escaneo-secretos.mjs](escaneo-secretos.mjs) | La puerta obligatoria antes de cada push: este repo es PÚBLICO y no puede tener llaves, IPs ni rutas del sistema. |
| [pin.mjs](pin.mjs) | Fija (o consulta) el SHA pineado de un módulo. |
| [vendorizar.mjs](vendorizar.mjs) | Vendoriza un módulo en el repo del consumidor. |
| [migrar-canal.ts](migrar-canal.ts) | La migración de las tablas del canal (renombres idempotentes, estado previo registrado y reversión). |
