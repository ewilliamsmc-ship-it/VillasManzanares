---
id: 2
type: story
title: "El vecino genera y revoca pases QR"
parent: epic-control-acceso-qr
covers: [E01-REQ-03, E01-REQ-04, E01-REQ-05, E01-REQ-06]
invariants: [INV-2, INV-4]
context: [DESIGN.md, _bmad-output/arquitectura/solution-design-control-acceso.md]
after: [1]
refined: false
hitl: false
risk: medium
---

# El vecino genera y revoca pases QR

## Description
Pantalla del vecino para crear, listar, mostrar, compartir y revocar pases de su casa.

## Requirements
- **E01-REQ-03:** WHEN el vecino envía un pase temporal válido, la API shall crearlo con un código único.
- **E01-REQ-03:** IF la expiración no es posterior al inicio, THEN la API shall rechazar el pase.
- **E01-REQ-04:** WHEN el vecino envía días, horario y vigencia, la API shall crear un pase recurrente.
- **E01-REQ-05:** La aplicación shall mostrar estado, QR, código en texto y opción de compartir de cada pase.
- **E01-REQ-06:** WHEN el vecino revoca un pase de su casa, la API shall marcarlo como revocado.

## Verification
| Condición | Resultado esperado |
| --- | --- |
| Temporal y recurrente válidos | Aparecen en la lista con QR |
| Expiración anterior al inicio | Error y no se crea |
| Vecino de otra casa consulta o revoca | 404 |

Verify: crear un pase, mostrar su QR y revocarlo.
