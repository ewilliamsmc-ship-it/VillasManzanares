Actúa como un arquitecto de software senior y desarrollador Full-Stack. Necesito crear una aplicación web progresiva (PWA) para el control y administración de una colonia, fraccionamiento o privada vecinal.

### 1. Roles de Usuario
- **Administrador / Mesa Directiva:** Control total, gestión de finanzas, alta/baja de vecinos, envío de comunicados y auditoría de accesos.
- **Residente (Vecino):** Generación de códigos QR para visitas, consulta de estado de cuenta, reporte de incidencias, quejas, sugerencias o avisos.
- **Guardia / Caseta de Vigilancia:** Escáner de códigos QR, registro manual de visitas/proveedores (foto de identificación y placas), bitácora de rondines.

### 2. Módulos Principales (MVP)
1. **Control de Acceso (QR):** Generación de pases temporales o recurrentes con fecha/hora de expiración. El guardia escanea el QR y valida si el acceso está vigente.
2. **Gestión de Cuotas y Finanzas:** Registro de pagos semanal, quincenal o mensual, subida de comprobantes de transferencia por parte del vecino o caseta, validación por el administrador y reporte transparente de ingresos/egresos de la colonia.
3. **Muro de Avisos y Encuestas:** Comunicados oficiales (cortes de agua, juntas) y votaciones rápidas para toma de decisiones vecinales.
4. **Reporte de Incidencias y Mantenimiento:** Tickets con fotografía y ubicación para reportar luminarias fundidas, fugas o robos, con estatus (Pendiente, En proceso, Resuelto).

### 3. Requerimientos Técnicos Sugeridos
- **Frontend:** [Angular] con diseño responsivo (Mobile-First, ya que guardias y vecinos lo usarán desde el celular) y Tailwind CSS.
- **Backend / Base de datos:** [Node.js + PostgreSQL] con autenticación por correo/teléfono y control de acceso basado en roles (RLS).

### Tu tarea inicial:
1. Diseña el esquema de la base de datos (tablas, relaciones y campos clave).
2. Define la estructura de carpetas del proyecto.
3. Genera el código completo del módulo de **Generación y Validación de Códigos QR para visitas** (tanto la vista del vecino como la del guardia).
