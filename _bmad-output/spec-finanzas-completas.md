# Finanzas completas

El usuario aprobó estas reglas el 2026-12-29 ("va"). Amplían [cuotas y pagos](spec-cuotas-y-pagos.md). Lo marcado como `[SUPUESTO]` no se le ha preguntado.

## Reglas aprobadas

- No hay recargos por atraso.
- La deuda es del departamento, sea quien sea el que pague.
- Se aceptan pagos adelantados de periodos completos. No se aceptan pagos parciales.
- Además de vigilancia hay cuotas extraordinarias: se abren una vez para todos los departamentos y son opcionales (aclarado el 2026-12-29).
- Solo el administrador captura egresos, con foto del comprobante.
- El saldo de caja se puede capturar cada inicio de mes (cambiado el 2026-12-29; antes era una sola vez).
- `[SUPUESTO]` Se captura solo el mes en curso, se puede corregir durante ese mes y, si no se captura, se arrastra el saldo anterior. Si lo contado difiere de los movimientos, la diferencia se muestra a todos.
- El guardia entrega el efectivo mediante un corte de caja que el administrador confirma.

## Entregas

### 1. Egresos y reporte

- El administrador captura el saldo de caja y los egresos (concepto, monto, fecha, foto).
- Administrador y vecinos ven ingresos, egresos y saldo por mes.
- El reporte que ve el vecino no muestra quién pagó.
- `[SUPUESTO]` Un egreso no se borra: se cancela con un motivo y queda visible.

### 2. Transferencias

- El vecino o el guardia suben la foto del comprobante y eligen los periodos.
- El administrador captura banco, titular y CLABE; el vecino los ve al pagar (aprobado el 2026-12-29).
- Cada cambio de cuenta se conserva con quién y cuándo; el administrador ve el último (aprobado el 2026-12-29).
- El administrador aprueba o rechaza, como con el efectivo. Al aprobar se registra el ingreso.

### 3. Adelantados y cuotas extraordinarias

- El adelanto cubre los siguientes periodos, después de los adeudos.
- Los adelantos se cobran solo en caseta o con el administrador (pedido el 2026-12-29). El vecino no adelanta desde la app.
- El administrador registra pagos y quedan aprobados de una vez. `[SUPUESTO]` No requieren una segunda persona.
- `[SUPUESTO]` Al rechazar un cobro con adelantos, los periodos que aún no empiezan dejan de deberse.
- Los periodos ya iniciados se siguen debiendo al monto del adelanto (aprobado el 2026-12-29).
- `[SUPUESTO]` Se adelantan como máximo 12 periodos, al monto vigente, y un cambio posterior de monto no los afecta.
- La cuota extraordinaria tiene nombre, monto y fecha límite, y alcanza a los departamentos activos en ese momento.
- No son obligatorias: no cuentan como adeudo ni se marcan vencidas, se eligen sueltas al pagar y no impiden adelantar.
- `[SUPUESTO]` Monto fijo, sin pagos parciales. Se pueden pagar después de la fecha límite mientras sigan abiertas.
- `[SUPUESTO]` Cerrarlas impide nuevos pagos; lo pagado no se devuelve. No se cierran con cobros por aprobar.

### 4. Corte de caja

- El corte reúne los cobros en efectivo del guardia que aún no se han entregado.
- El administrador confirma lo recibido. `[SUPUESTO]` Si hay diferencia, se anota el monto y el motivo.

## Reportes (pedido el 2026-12-29)

- Solo el administrador genera reportes: caja del mes y adeudos por departamento, en PDF (impresión) y CSV. Los vecinos siguen viendo las cifras en pantalla.

## Fuera de alcance

Recargos, pagos parciales, pago en línea, facturación y recibos impresos.

## Pendiente antes de producción

Definir dónde se guardan las fotos de comprobantes. En local, una carpeta fuera de Git.
