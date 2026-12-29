# Finanzas completas

El usuario aprobó estas reglas el 2026-12-29 ("va"). Amplían [cuotas y pagos](spec-cuotas-y-pagos.md). Lo marcado como `[SUPUESTO]` no se le ha preguntado.

## Reglas aprobadas

- No hay recargos por atraso.
- La deuda es del departamento, sea quien sea el que pague.
- Se aceptan pagos adelantados de periodos completos. No se aceptan pagos parciales.
- Además de vigilancia hay cuotas extraordinarias: un cargo único a todos los departamentos.
- Solo el administrador captura egresos, con foto del comprobante.
- La caja arranca con un saldo inicial que se captura una sola vez.
- El guardia entrega el efectivo mediante un corte de caja que el administrador confirma.

## Entregas

### 1. Egresos y reporte

- El administrador captura el saldo inicial y los egresos (concepto, monto, fecha, foto).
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

### 4. Corte de caja

- El corte reúne los cobros en efectivo del guardia que aún no se han entregado.
- El administrador confirma lo recibido. `[SUPUESTO]` Si hay diferencia, se anota el monto y el motivo.

## Fuera de alcance

Recargos, pagos parciales, pago en línea, facturación y recibos impresos.

## Pendiente antes de producción

Definir dónde se guardan las fotos de comprobantes. En local, una carpeta fuera de Git.
