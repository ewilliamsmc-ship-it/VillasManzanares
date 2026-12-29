# Cuotas y pagos, primera versión

Pedido del usuario (2026-12-29): "cuotas y pagos".

- El administrador define una cuota de vigilancia: monto, periodicidad (semanal, quincenal, mensual) y fecha de inicio.
- Se genera un cargo por departamento activo y periodo, desde lo posterior entre la fecha de inicio y el registro del departamento.
- El administrador captura adeudos anteriores (monto y fecha); cada uno se paga completo.
- El administrador desactiva departamentos sin residentes activos; sus cargos pendientes se condonan. Registrar a alguien lo reactiva y cobra desde ese día.
- Cambiar el monto solo afecta a los cargos aún no generados. Periodicidad e inicio quedan fijos tras generar cargos.
- El guardia cobra en efectivo periodos completos, del más antiguo al más reciente.
- El administrador aprueba o rechaza cada cobro. Al aprobar, los cargos quedan pagados y se registra el ingreso.
- El administrador ve adeudos por departamento y puede condonar un cargo pendiente.
- El vecino consulta su estado de cuenta.
- Fuera de alcance: comprobantes de transferencia, pagos parciales o adelantados, egresos y reporte de ingresos y egresos, recibos impresos.
