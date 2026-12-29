---
type: epic
title: "Control de acceso QR"
okrs: []
invariants: [INV-1, INV-2, INV-3, INV-4]
sources: [requerimientos.md, _bmad-output/arquitectura/solution-design-control-acceso.md]
companions: [_bmad-output/arquitectura/solution-design-control-acceso.md, DESIGN.md]
refined: true
risk: high
---

# Control de acceso QR

## Description
Los vecinos generan pases con QR para sus visitas y el guardia los valida en la caseta, con registro de cada intento.

## Outcome
Un guardia sabe en el momento si una visita está autorizada, y cada casa controla y revoca sus propios pases.

## Invariants
- **INV-1 — Vigencia en el servidor:** El servidor shall decidir la vigencia de cada pase.
- **INV-2 — Aislamiento:** La base de datos shall impedir que un vecino lea datos de otra casa.
- **INV-3 — Bitácora:** El sistema shall registrar todo intento de validación.
- **INV-4 — QR sin datos:** El código QR shall contener solo un código opaco.

## Requirements
- **E01-REQ-01 — Sesión:** WHEN una persona envía correo o teléfono y contraseña válidos, el sistema shall abrir una sesión con su rol.
- **E01-REQ-02 — Acceso denegado:** IF las credenciales son inválidas o la cuenta está inactiva, THEN el sistema shall rechazar el inicio de sesión.
- **E01-REQ-03 — Pase temporal:** WHEN un vecino indica visitante, inicio y expiración, el sistema shall crear un pase con código QR.
- **E01-REQ-04 — Pase recurrente:** WHEN un vecino indica días, horario y vigencia, el sistema shall crear un pase recurrente.
- **E01-REQ-05 — Consulta:** El sistema shall mostrar al vecino los pases de su casa con estado, QR y opción de compartir.
- **E01-REQ-06 — Revocación:** WHEN un vecino revoca un pase de su casa, el sistema shall rechazar las validaciones posteriores.
- **E01-REQ-07 — Validación:** WHEN un guardia escanea o teclea un código, el sistema shall mostrar el resultado y los datos del pase.
- **E01-REQ-08 — Movimientos:** WHEN un guardia confirma una entrada o salida, el sistema shall registrarla.
- **E01-REQ-09 — Cámara no disponible:** IF la cámara no está disponible, THEN el sistema shall permitir teclear el código.

## Story Coverage Matrix
| Story | Requirements | Invariants |
| --- | --- | --- |
| S1 | E01-REQ-01, 02 | INV-2 |
| S2 | E01-REQ-03 a 06 | INV-2, INV-4 |
| S3 | E01-REQ-07 a 09 | INV-1, INV-3 |

## Done when
- Un vecino crea un pase y un guardia lo valida y registra la entrada en la aplicación.
- Las pruebas cubren pase vigente, aún no vigente, vencido, revocado, fuera de horario y código desconocido.
- Una prueba demuestra que un vecino no puede leer pases de otra casa.

## Boundaries
- Non-goal: finanzas, avisos, encuestas, incidencias, rondines, registro manual con fotos, escáner sin conexión y despliegue.

## References
- architecture — _bmad-output/arquitectura/solution-design-control-acceso.md
- design — DESIGN.md

## Notes
- Decision: 2026-12-29, flujo con BMad, PGlite en local y contraseña para iniciar sesión (usuario).
- Decision: 2026-12-29 (aprobado por el usuario), pase temporal con entradas ilimitadas dentro de su vigencia.
- Decision: 2026-12-29 (aprobado por el usuario), no se bloquean pases a casas morosas.
- Decision: 2026-12-29 (aprobado por el usuario), los horarios recurrentes no cruzan la medianoche.
