# Villas Manzanares

PWA para administrar la privada. Incluye control de acceso por QR, registro de residentes, cuentas del equipo, cobro de cuotas en efectivo o por transferencia y caja con egresos; el resto de los módulos está modelado en la base de datos.

## Requisitos
Node.js 24.15 o superior. No hace falta instalar PostgreSQL: en local se usa PGlite.

## Arranque
```bash
npm install
npm run setup      # crea apps/api/.env y los usuarios de prueba (solo la primera vez)
npm run dev:api    # terminal 1: http://localhost:3000
npm run dev:web    # terminal 2: http://localhost:4200
```

PGlite admite un solo proceso: detén la API antes de ejecutar `npm run setup` otra vez.

Tras actualizar el código, `npm run dev:api` aplica las migraciones nuevas.

## Usuarios de prueba
Contraseña de todos: `Manzanares2026!`

| Rol | Correo | Teléfono |
| --- | --- | --- |
| Administrador | admin@villas.test | 5500000001 |
| Guardia | guardia@villas.test | 5500000002 |
| Vecino (Edificio A, 101) | vecino1@villas.test | 5500000003 |
| Vecino (Edificio A, 102) | vecino2@villas.test | 5500000004 |

Son solo para desarrollo y se eliminan al liberar el sistema.

## Cuentas
- **Primer administrador:** en una base sin los usuarios de prueba, `npm run admin:create` pide nombre, correo, teléfono y contraseña. Si falta `apps/api/.env`, lo crea con secretos nuevos. La contraseña se ve al teclearla. Con PGlite, detén antes la API.
- **Guardias y mesa directiva:** el administrador los agrega, da de baja y reactiva en «Equipo». No puede darse de baja a sí mismo.
- **Contraseñas:** cada persona cambia la suya en «Cambiar contraseña». Si la olvidó, el administrador le asigna una nueva. En ambos casos se cierran sus otras sesiones.

## Cuotas
1. El administrador configura el monto, la periodicidad y desde cuándo se cobra.
2. Cada departamento debe desde el periodo en que se registra. Lo anterior se captura como «adeudo anterior», y un departamento vacío puede desactivarse.
3. El guardia registra el efectivo y el administrador lo aprueba o rechaza.
4. El vecino (o el guardia) también puede subir la foto de una transferencia; el administrador la revisa antes de aprobarla.
5. El administrador también registra pagos, en «Cuotas» → «Registrar un pago»; quedan aprobados de una vez.
6. Los pagos por adelantado se hacen en caseta o con la mesa directiva, no desde la app del vecino: periodos completos, después de todo lo que se debe, hasta 12 a la vez y al monto vigente. Si se rechaza el cobro, lo que aún no empieza deja de deberse y lo ya iniciado se debe al monto del adelanto.

**Cuotas extraordinarias:** son opcionales. En «Cuotas» el administrador captura nombre, monto y fecha límite, y queda abierta para cada departamento activo. No cuenta como adeudo, se marca aparte al pagar y en la caja aparece como ingreso separado. Al cerrarla ya no se puede pagar; lo pagado no se devuelve.

Todavía no hay corte de caja.

El administrador captura en «Cuotas» el banco, titular y CLABE; el vecino los ve al pagar por transferencia. Cada cambio de cuenta queda guardado con quién y cuándo.

## Caja
- El administrador captura el saldo que había al empezar el mes (obligatorio la primera vez; después, cuando quiera contarlo). Si no lo captura, se arrastra el anterior; si difiere de los movimientos, la diferencia queda a la vista. Además registra egresos con foto del comprobante. Un egreso no se borra: se cancela con un motivo.
- Los vecinos ven en «Finanzas» los ingresos, egresos y saldo de cada mes, sin saber quién pagó. Las fotos solo las ve el administrador.
- **Reportes:** solo la mesa directiva genera el reporte de caja del mes (en «Caja») y el de adeudos por departamento (en «Cuotas»), para imprimir o guardar en PDF, o para Excel.
- Las fotos se guardan en `apps/api/.uploads` (o en `UPLOADS_DIR`). Hay que respaldarlas junto con la base.

## Probar la cámara desde un celular
El navegador solo permite usar la cámara en `localhost` o con HTTPS. Con el celular en la misma red:

```bash
npm run start -w web -- --host 0.0.0.0 --ssl
```

Abre `https://IP-DE-TU-EQUIPO:4200` y acepta el aviso del certificado temporal. Hazlo solo en una red de confianza: expone la aplicación con los usuarios de prueba.

## Pruebas y compilación
```bash
npm test
npm run build
```

## Antes de producción
- Usar un PostgreSQL de servidor (`DATABASE_URL`) y repetir ahí las pruebas.
- Partir de una base vacía: `npm install` y `npm run admin:create`, sin ejecutar `npm run setup`. Así no existen los usuarios de prueba y los secretos son nuevos. No reutilizar un `apps/api/.env` de desarrollo.
- Servir `apps/web/dist/web/browser` con HTTPS y dirigir `/api` a la API.
- Si hay un proxy delante de la API, configurar `trust proxy` para que el límite de intentos use la IP real.
- Definir cuánto tiempo se conservan los datos de visitantes.

## Documentos
- [Requerimientos](requerimientos.md)
- [Diseño de solución](_bmad-output/arquitectura/solution-design-control-acceso.md)
- [Guía de diseño](DESIGN.md)
