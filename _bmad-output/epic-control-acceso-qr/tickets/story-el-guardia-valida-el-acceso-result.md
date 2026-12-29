---
title: "El guardia valida el acceso"
ticket: 3
status: built
baseline_revision: "2c110a244d3a9f2c0d25f8d765955e6f0584c190"
---

## Code Review
2026-12-29, nivel medium, un revisor independiente sobre toda la rama.

- Corregido: pases de casas o usuarios inactivos, límite de 100 pases, sesión sin conexión, usuarios de prueba en una base remota, bloqueo de cuentas por terceros, caída del pool de PostgreSQL, datos de contacto visibles al guardia, revocación reversible, fechas con zona, mensajes en inglés y casa sin preseleccionar.
- Pendiente: pruebas automatizadas de la interfaz del guardia (se comprobó con un recorrido manual en el navegador).

## Verification
- `npm test`: 38 pruebas de API y 5 web. `npm run build` sin errores.
- Recorrido en Chrome con cámara simulada: correcto.
- NOT VERIFIED: PostgreSQL de servidor y celular físico.
