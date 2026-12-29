---
id: 3
type: story
title: "El guardia valida el acceso"
parent: epic-control-acceso-qr
covers: [E01-REQ-07, E01-REQ-08, E01-REQ-09]
invariants: [INV-1, INV-3]
context: [DESIGN.md, _bmad-output/arquitectura/solution-design-control-acceso.md]
after: [2]
refined: false
hitl: false
risk: high
---

# El guardia valida el acceso

## Description
Pantalla del guardia para escanear o teclear un código, ver el resultado y registrar entrada o salida.

## Requirements
- **E01-REQ-07:** WHEN el guardia envía un código, la API shall responder autorizado, aún no vigente, vencido, revocado, fuera de horario o desconocido.
- **E01-REQ-07:** La API shall registrar cada validación en la bitácora.
- **E01-REQ-08:** WHEN el guardia confirma una entrada, la API shall revalidar el pase antes de registrarla.
- **E01-REQ-08:** IF existe una entrada sin salida, THEN la API shall permitir la salida aunque el pase ya no esté vigente.
- **E01-REQ-09:** IF la cámara no está disponible, THEN la aplicación shall ofrecer teclear el código.

## Verification
| Condición | Resultado esperado |
| --- | --- |
| Cada uno de los seis resultados | Mensaje correcto y registro en bitácora |
| Entrada con pase revocado | Rechazada |
| Cámara denegada | Captura manual disponible |

Verify: validar en la aplicación un pase vigente y uno revocado.
