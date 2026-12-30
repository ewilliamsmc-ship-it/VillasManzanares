---
title: "Villas Manzanares: diseño de solución"
template: solution-design
version: 1.0.0
status: draft
created: 2026-12-29
updated: 2026-12-29
sources: [../../requerimientos.md, ../../DESIGN.md]
---

# Villas Manzanares: diseño de solución

## Resumen ejecutivo
Una sola aplicación web progresiva (Angular) y una API (Node + Express) sobre PostgreSQL con Row-Level Security (RLS). En local se usa PGlite, un PostgreSQL embebido, sin instalar servicios. El primer entregable con código es el control de acceso por QR. Los demás módulos quedan modelados en la base de datos.

**Se pide aprobar:** el esquema, la estructura de carpetas y las reglas de acceso de este documento, y resolver las [preguntas abiertas](#preguntas-abiertas).

## Problema y restricciones
La privada necesita controlar visitas, cuotas, avisos e incidencias. Lo usan la mesa directiva, los vecinos y los guardias, sobre todo desde el celular.

- **INV-1:** la vigencia de un pase la decide solo el servidor.
- **INV-2:** un vecino no puede leer datos de otra casa; lo garantiza la base de datos, no solo la API.
- **INV-3:** todo intento de validación queda registrado.
- **INV-4:** el QR no contiene datos personales.
- **Fuera de alcance:** pantallas y API de finanzas, avisos, encuestas, incidencias, rondines y registro manual con fotos; escáner sin conexión; despliegue.

## Opciones consideradas

| Opción | Ventajas | Costos y riesgos |
| --- | --- | --- |
| Seguir como hoy (registro en caseta) | Sin costo | Sin trazabilidad ni caducidad de pases |
| Backend como servicio (p. ej. Supabase) | Autenticación y almacenamiento ya resueltos | Depende de un proveedor; requiere cuenta o Docker para desarrollar |
| **API propia + PostgreSQL (elegida)** | Stack pedido en los requerimientos; portable; corre en local sin servicios | Hay que construir autenticación y sesiones |
| QR con token firmado (JWT) sin consulta | Podría validarse sin conexión | Revocar no surte efecto hasta que expire; expone datos en el QR |

## Solución propuesta

```mermaid
flowchart LR
  V[Vecino PWA] --> API
  G[Guardia PWA] --> API
  subgraph Servidor
    API[API Express] -->|rol app_user + usuario de la sesión| DB[(PostgreSQL / PGlite)]
  end
```

### Stack
Angular 22 con `@angular/service-worker`, Angular Material, Tailwind CSS 4, Express 5, TypeScript (la versión que admita Angular), PGlite 0.6 en local y `pg` en producción, `zod`, `jose` (sesión JWT), `qrcode`, `@zxing/browser` y Vitest. Las contraseñas usan `scrypt` de Node, sin dependencias nativas.

### Estructura de carpetas
```
apps/
  web/src/app/
    core/                 sesión, interceptor, guards por rol
    features/auth/        inicio de sesión
    features/resident-passes/
    features/guard-scanner/
    shared/               componentes comunes
  api/
    src/config/           variables de entorno
    src/db/               cliente (PGlite | pg), transacción con usuario
    src/modules/auth/
    src/modules/passes/   rutas, servicio, token
    src/modules/access/   reglas de vigencia, bitácora
    db/migrations/        SQL numerado (esquema y RLS)
    db/seed/              usuarios de prueba
    test/
packages/shared/          contratos zod y tipos
```
Es un monorepo con npm workspaces.

### Esquema de base de datos
Todas las tablas tienen `id uuid` (PK, `gen_random_uuid()`) y `created_at timestamptz`, salvo las tablas puente. El dinero es `numeric(10,2)` en MXN.

```mermaid
erDiagram
  users ||--o{ house_members : pertenece
  houses ||--o{ house_members : tiene
  houses ||--o{ visit_passes : autoriza
  visit_passes ||--o{ access_logs : registra
  houses ||--o{ charges : debe
  charges ||--o{ payment_charges : cubre
  payments ||--o{ payment_charges : aplica
  polls ||--o{ poll_options : ofrece
  poll_options ||--o{ votes : recibe
  incidents ||--o{ incident_photos : adjunta
```

| Tabla | Campos clave y restricciones |
| --- | --- |
| `users` | `full_name`, `email`, `phone`, `password_hash`, `password_version`, `role` (`admin`\|`resident`\|`guard`), `is_active`. Correo o teléfono obligatorio; ambos únicos (correo sin distinguir mayúsculas) |
| `houses` | `billed_from`, `label` único, `building` + `apartment` (únicos en conjunto), `notes`, `is_active` |
| `house_members` | PK (`house_id`, `user_id`), `relationship` (`owner`\|`tenant`\|`family`) |
| `visit_passes` | `house_id`, `created_by`, `visitor_name`, `visitor_plate`, `kind` (`temporary`\|`recurring`), `valid_from`, `valid_until`, `weekdays smallint[]` (1 = lunes), `daily_start time`, `daily_end time`, `code_hash` único, `code_version`, `revoked_at`, `revoked_by`. `valid_until > valid_from`; los recurrentes exigen días y horario con inicio < fin |
| `access_logs` | `pass_id` (nulo si el código no existe), `guard_id`, `action` (`validate`\|`entry`\|`exit`), `result` (`granted`\|`not_yet_valid`\|`expired`\|`revoked`\|`outside_schedule`\|`unknown_code`), `occurred_at`. Solo inserción |
| `patrol_logs` | `guard_id`, `checkpoint`, `notes`, `occurred_at` |
| `fees` | `name`, `amount`, `frequency` (`weekly`\|`biweekly`\|`monthly`), `starts_on`, `is_active` |
| `charges` | `house_id`, `fee_id`, `period_start`, `period_end`, `amount`, `due_date`, `status` (`pending`\|`paid`\|`cancelled`). Único (`house_id`, `fee_id`, `period_start`) |
| `payments` | `house_id`, `submitted_by`, `amount`, `method` (`cash`\|`transfer`), `receipt_path`, `status` (`submitted`\|`approved`\|`rejected`), `reviewed_by`, `reviewed_at`, `rejection_reason` |
| `payment_charges` | PK (`payment_id`, `charge_id`), `amount` |
| `ledger_entries` | `kind` (`income`\|`expense`), `category`, `amount`, `description`, `payment_id`, `entry_date`, `recorded_by` |
| `announcements` | `author_id`, `title`, `body`, `published_at`, `expires_at` |
| `polls` | `author_id`, `question`, `opens_at`, `closes_at` |
| `poll_options` | `poll_id`, `label`, `position` |
| `votes` | `poll_id`, `option_id`, `house_id`, `user_id`. Único (`poll_id`, `house_id`): un voto por casa; la opción debe ser de esa encuesta |
| `incidents` | `reported_by`, `house_id`, `category`, `description`, `location_text`, `latitude`, `longitude`, `status` (`pending`\|`in_progress`\|`resolved`), `resolved_at` |
| `incident_photos` | `incident_id`, `file_path` |

### RLS
La API abre cada petición en una transacción, ejecuta `SET LOCAL ROLE app_user` (sin superusuario ni `BYPASSRLS`) y fija `app.user_id`. El rol del usuario se lee de `users`, no se toma del cliente. Sin usuario fijado, no se ve ninguna fila. El inicio de sesión usa una función `SECURITY DEFINER` limitada a buscar por correo o teléfono.

| Tablas | Administrador | Vecino | Guardia |
| --- | --- | --- | --- |
| `users`, `houses`, `house_members` | Todo | Sí mismo y su casa | Lee casas; de usuarios, solo su cuenta |
| `visit_passes` | Todo | Lee, crea y revoca los de su casa | Lee |
| `access_logs` | Lee | Lee los de pases de su casa | Lee e inserta a su nombre |
| `patrol_logs` | Lee | Nada | Lee e inserta a su nombre |
| `fees` | Todo | Lee | Lee |
| `charges`, `payments`, `payment_charges` | Todo | Lee los de su casa; envía pagos | Lee; envía pagos en efectivo o transferencia |
| `ledger_entries` | Todo | Lee (transparencia) | Nada |
| `announcements`, `polls`, `poll_options` | Todo | Lee | Lee avisos |
| `votes` | Lee | Vota por su casa con la encuesta abierta | Nada |
| `incidents`, `incident_photos` | Todo | Crea; lee las de su casa | Crea y lee |

## Integración y flujos de datos

```mermaid
sequenceDiagram
  participant V as Vecino
  participant A as API
  participant G as Guardia
  V->>A: POST /passes
  A-->>V: pase + código (se muestra como QR)
  V-->>G: el visitante presenta el QR
  G->>A: POST /access/validate {code}
  A-->>G: resultado y datos del pase (queda en bitácora)
  G->>A: POST /access/register {passId, direction}
  A-->>G: entrada o salida registrada
```

| Endpoint | Rol | Función |
| --- | --- | --- |
| `POST /auth/login`, `GET /auth/me` | Todos | Sesión |
| `POST /auth/password` | Todos | Cambiar la contraseña propia |
| `GET /accounts/staff`, `POST /accounts/staff` | Admin | Guardias y mesa directiva |
| `POST /accounts/staff/:id/deactivate`, `.../reactivate` | Admin | Baja y reactivación (no la propia) |
| `POST /accounts/:id/password` | Admin | Restablecer la contraseña de otra cuenta |
| `GET /residents`, `POST /residents` | Admin | Tabla y registro de residentes |
| `PUT /residents/:id`, `POST /residents/:id/deactivate`, `.../reactivate` | Admin | Editar, dar de baja y reactivar |
| `/finance/*` | Según rol | Cuota, adeudos, cobros en caseta, aprobación y estado de cuenta |
| `GET /finance/report?month=AAAA-MM` | Admin, vecino | Ingresos, egresos y saldo del mes |
| `POST /finance/opening`, `POST /finance/expenses` | Admin | Saldo al empezar el mes y egresos con foto |
| `GET /finance/expenses/:id/receipt`, `POST .../cancel` | Admin | Comprobante y cancelación |
| `POST /finance/payments` | Admin, guardia, vecino | Efectivo (admin, guardia) o transferencia con foto. Adelantos: solo admin y guardia. Lo del admin queda aprobado |
| `GET /finance/extra-fees`, `POST`, `POST /:id/cancel` | Admin | Cuotas extraordinarias |
| `GET /finance/houses/:id/advance` | Admin, guardia | Periodos que se pueden pagar por adelantado |
| `GET /finance/payments/mine` | Vecino | Estado de sus transferencias |
| `GET /finance/payments/:id/receipt` | Admin | Comprobante de la transferencia |
| `GET /finance/account`, `PUT` | Admin, vecino (leer); admin (cambiar) | Cuenta para transferencias |
| `GET /passes`, `POST /passes` | Vecino | Listar y crear |
| `GET /passes/:id/code` | Vecino | Volver a mostrar el QR |
| `POST /passes/:id/revoke` | Vecino, admin | Revocar |
| `POST /access/validate` | Guardia | Validar un código |
| `POST /access/register` | Guardia | Registrar entrada o salida |

**Código del pase.** Son 16 caracteres Base32 (80 bits), mostrados como `XXXX-XXXX-XXXX-XXXX`, para poder teclearlos si la cámara falla. Se derivan con HMAC de un secreto del servidor, el `id` del pase y `code_version`. La base guarda solo el hash, y el servidor puede volver a generar el código para mostrarlo al vecino.

Un pase también cuenta como revocado si su casa o quien lo creó dejan de estar activos.

**Orden de evaluación:** código desconocido → revocado → aún no vigente → vencido → fuera de día u horario → autorizado. Días y horas se evalúan en `America/Mexico_City`. Los límites de vigencia incluyen el inicio y excluyen el fin.

**Registro.** La entrada vuelve a validar el pase. La salida se permite aunque el pase haya vencido o se haya revocado, siempre que exista una entrada sin salida. Repetir el mismo registro en pocos segundos no crea duplicados.

## Operación y seguridad
- Sesión con JWT de 12 horas; la cuenta desactivada se rechaza en cada petición. Al cambiar o restablecer la contraseña sube `password_version` y los tokens anteriores dejan de valer.
- Límite de intentos en el inicio de sesión y en la validación.
- Secretos (`JWT_SECRET`, `PASS_CODE_SECRET`) en `.env`, fuera de Git. Cambiar `PASS_CODE_SECRET` invalida todos los pases.
- Sin conexión, la PWA abre pero no valida: el guardia ve un aviso claro.
- La cámara del navegador exige HTTPS, salvo en `localhost`.
- Nombres y placas de visitantes son datos personales: falta definir cuánto tiempo se conservan.

## Despliegue gradual y riesgos

| Riesgo | Mitigación |
| --- | --- |
| PGlite difiere de un PostgreSQL de servidor (una sola conexión) | SQL estándar; repetir las pruebas en PostgreSQL antes de producción |
| RLS sin efecto por usar superusuario | `SET LOCAL ROLE` en un único punto y prueba de aislamiento entre casas |
| Falla de internet en caseta | La caseta conserva su registro en papel como respaldo |
| Capturas del QR reenviadas | Vigencia corta, revocación y nombre del visitante visible al guardia |

El despliegue a producción queda fuera de esta fase. Aprueba: el responsable del proyecto (pendiente).

## Costo y esfuerzo
En local no hay costos de infraestructura. Producción requerirá hosting con HTTPS y PostgreSQL; el monto no está estimado.

## Preguntas abiertas
Cada una tiene un valor propuesto que se aplicará si no indicas otro.

1. ¿Un pase temporal permite una sola entrada? **Propuesta:** no; permite entradas ilimitadas dentro de su vigencia.
2. ¿Se bloquea la generación de pases a casas morosas? **Propuesta:** no.
3. ¿Se necesitan horarios que crucen la medianoche (p. ej. 22:00 a 06:00)? **Propuesta:** no en esta versión.
4. ¿Cuánto tiempo se conservan las bitácoras con datos de visitantes? **Propuesta:** definirlo antes de producción.
