
## Deferred from: code review (2026-12-29)

- Cuentas, commit 1be7939: dos administradores que se dan de baja mutuamente al mismo tiempo podrían dejar el sistema sin administradores activos (`apps/api/src/modules/accounts/routes.ts:31-43`). Sin confirmar: PGlite serializa las transacciones. Comprobar con dos peticiones simultáneas contra un PostgreSQL de servidor antes de producción. Recuperación: `admin:create`.

## Deferred from: code review (2026-12-29)

- Un adeudo anterior con la misma fecha de inicio que un periodo regular puede ordenarse distinto en `transfer-form.ts` y en `routes.ts` (ambos ordenan solo por `period_start`) y responder 409 «El adeudo cambió». Plausible: falta comprobarlo en ejecución; un segundo criterio por `id` en ambos lados lo resolvería.
