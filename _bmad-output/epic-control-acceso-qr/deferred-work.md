
## Deferred from: code review (2026-12-29)

- Cuentas, commit 1be7939: dos administradores que se dan de baja mutuamente al mismo tiempo podrían dejar el sistema sin administradores activos (`apps/api/src/modules/accounts/routes.ts:31-43`). Sin confirmar: PGlite serializa las transacciones. Comprobar con dos peticiones simultáneas contra un PostgreSQL de servidor antes de producción. Recuperación: `admin:create`.

## Deferred from: code review (2026-12-29)

- Resuelto con las cuotas extraordinarias: el orden de los adeudos con la misma fecha ahora desempata por `id` en el servidor y en `transfer-form.ts`.

## Deferred from: code review (2026-12-29, extraordinarias)

- Resuelto: abrir y cerrar una cuota extraordinaria toman `lockHouses`. Sigue sin prueba concurrente en PostgreSQL real.
