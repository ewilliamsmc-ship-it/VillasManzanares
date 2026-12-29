---
id: 1
type: story
title: "Cada persona entra con su rol"
parent: epic-control-acceso-qr
covers: [E01-REQ-01, E01-REQ-02]
invariants: [INV-2]
context: [DESIGN.md, _bmad-output/arquitectura/solution-design-control-acceso.md]
after: []
refined: false
hitl: false
risk: high
---

# Cada persona entra con su rol

## Description
Crea la base del proyecto (web, API, esquema completo con RLS y usuarios de prueba) y el inicio de sesión con correo o teléfono.

## Requirements
- **E01-REQ-01:** WHEN las credenciales son válidas, la API shall devolver una sesión con el rol de la persona.
- **E01-REQ-01:** WHEN la sesión inicia, la aplicación shall abrir la pantalla del rol.
- **E01-REQ-02:** IF las credenciales son inválidas o la cuenta está inactiva, THEN la API shall responder 401 con un mensaje genérico.
- **E01-REQ-02:** IF se repiten intentos fallidos, THEN la API shall limitar temporalmente nuevos intentos.

## Verification
| Condición | Resultado esperado |
| --- | --- |
| Correo o teléfono correcto | Sesión con el rol |
| Contraseña incorrecta o cuenta inactiva | 401 |
| Consulta como `app_user` sin usuario fijado | Cero filas |

Verify: iniciar sesión como vecino y como guardia con los usuarios de prueba.
