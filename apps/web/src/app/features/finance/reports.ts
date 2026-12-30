import { ChangeDetectorRef, Component, computed, Directive, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import type { CashReport, HouseBalance } from '@vm/shared';
import { formatDay, formatMoney, localInput } from '../../core/format';

export const monthName = (month: string) =>
  new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
const today = () => formatDay(localInput(new Date()).slice(0, 10));
const sum = (amounts: number[]) => amounts.reduce((cents, a) => cents + Math.round(a * 100), 0) / 100;

export function cashRows(report: CashReport): (string | number)[][] {
  return [
    ['Villas Manzanares', `Reporte de caja de ${monthName(report.month)}`],
    ['Al empezar el mes', report.balanceStart ?? ''],
    ['Ingresos', report.incomeTotal],
    ['Egresos', report.expenseTotal],
    ['Saldo', report.balanceEnd ?? ''],
    ...(report.captured && report.captured.calculated !== null
      ? [['Según movimientos, al empezar el mes debía haber', report.captured.calculated]]
      : []),
    [],
    ['Ingreso', 'Pagos', 'Total'],
    ...report.income.map((line) => [line.category, line.count, line.total]),
    [],
    // Lo cancelado va en otra columna para que sumar «Monto» dé los egresos.
    ['Fecha', 'Egreso', 'Categoría', 'Monto', 'Monto cancelado', 'Motivo'],
    ...report.expenses.map((e) => [
      e.date, e.concept, e.category, e.cancelReason ? '' : e.amount, e.cancelReason ? e.amount : '', e.cancelReason ?? '',
    ]),
  ];
}

/** Solo quienes deben; las cuotas opcionales no cuentan. */
export const debtors = (houses: HouseBalance[]) => houses.filter((h) => h.pendingCount > 0);

export function debtRows(houses: HouseBalance[]): (string | number)[][] {
  const list = debtors(houses);
  return [
    ['Departamento', 'Residentes', 'Periodos por pagar', 'Vencidos', 'Monto vencido', 'Monto por pagar'],
    ...list.map((h) => [h.label, h.residents ?? '', h.pendingCount, h.overdueCount, h.overdueTotal, h.pendingTotal]),
    ['Total', '', '', '', sum(list.map((h) => h.overdueTotal)), sum(list.map((h) => h.pendingTotal))],
  ];
}

@Component({
  selector: 'app-report-actions',
  imports: [MatButtonModule],
  template: `
    <section class="card space-y-2">
      <h2 class="font-bold">{{ title() }}</h2>
      <button type="button" matButton="outlined" class="w-full" (click)="print()">Imprimir o guardar PDF</button>
      <button type="button" matButton="outlined" class="w-full" (click)="excel.emit()">Descargar para Excel</button>
    </section>
  `,
})
export class ReportActions {
  readonly title = input.required<string>();
  readonly excel = output<void>();
  protected print(): void {
    window.print();
  }
}

/** La fecha se toma al imprimir, no al abrir la pantalla. */
@Directive({ host: { '(window:beforeprint)': 'stamp()' } })
abstract class PrintedSheet {
  private readonly changes = inject(ChangeDetectorRef);
  protected readonly generated = signal(today());
  protected stamp(): void {
    this.generated.set(today());
    // La hoja se captura en cuanto termina este evento.
    this.changes.detectChanges();
  }
}

/** Hoja que solo aparece al imprimir. */
@Component({
  selector: 'app-cash-sheet',
  styles: 'td, th { padding: 2px 6px; vertical-align: top }',
  template: `
    @if (report(); as data) {
      <h2 class="text-xl font-bold">Villas Manzanares · Reporte de caja de {{ month() }}</h2>
      <p class="text-sm">Generado el {{ generated() }}</p>
      <table class="mt-3 w-full">
        <tr><td>Al empezar el mes</td><td class="text-right">{{ amount(data.balanceStart) }}</td></tr>
        <tr><td>+ Ingresos</td><td class="text-right">{{ money(data.incomeTotal) }}</td></tr>
        <tr><td>− Egresos</td><td class="text-right">{{ money(data.expenseTotal) }}</td></tr>
        <tr class="font-bold"><td>Saldo</td><td class="text-right">{{ amount(data.balanceEnd) }}</td></tr>
      </table>
      @if (data.captured && data.captured.calculated !== null && data.captured.calculated !== data.captured.amount) {
        <p>Según los movimientos, al empezar el mes debía haber {{ money(data.captured.calculated) }}.</p>
      }
      <h3 class="mt-4 font-bold">Ingresos</h3>
      <table class="w-full">
        @for (line of data.income; track line.category) {
          <tr><td>{{ line.category }}</td><td>{{ line.count }} {{ line.count === 1 ? 'pago' : 'pagos' }}</td>
            <td class="text-right">{{ money(line.total) }}</td></tr>
        } @empty { <tr><td>Sin ingresos.</td></tr> }
      </table>
      <h3 class="mt-4 font-bold">Egresos</h3>
      <table class="w-full">
        @for (expense of data.expenses; track expense.id) {
          <tr><td class="whitespace-nowrap">{{ day(expense.date) }}</td>
            <td>{{ expense.concept }} ({{ expense.category }})
              @if (expense.cancelReason) { <br />Cancelado: {{ expense.cancelReason }} }</td>
            <td class="text-right" [class.line-through]="expense.cancelReason">{{ money(expense.amount) }}</td></tr>
        } @empty { <tr><td>Sin egresos.</td></tr> }
      </table>
    }
  `,
})
export class CashSheet extends PrintedSheet {
  readonly report = input.required<CashReport | null>();
  protected readonly month = computed(() => monthName(this.report()!.month));
  protected readonly money = formatMoney;
  protected readonly day = formatDay;
  protected amount(value: number | null) {
    return value === null ? '—' : formatMoney(value);
  }
}

@Component({
  selector: 'app-debt-sheet',
  styles: 'td, th { padding: 2px 6px; vertical-align: top }',
  template: `
    <h2 class="text-xl font-bold">Villas Manzanares · Adeudos por departamento</h2>
    <p class="text-sm">Generado el {{ generated() }}. No incluye cuotas opcionales; los cobros en revisión no se cuentan.</p>
    <table class="mt-3 w-full">
      <tr class="text-left"><th>Departamento</th><th>Residentes</th><th class="text-right">Vencido</th><th class="text-right">Por pagar</th></tr>
      @for (house of list(); track house.id) {
        <tr><td>{{ house.label }}</td><td>{{ house.residents ?? 'Sin residentes' }}</td>
          <td class="text-right">{{ money(house.overdueTotal) }}</td><td class="text-right">{{ money(house.pendingTotal) }}</td></tr>
      } @empty { <tr><td colspan="4">Nadie tiene adeudos.</td></tr> }
      <tr class="font-bold"><td colspan="2">Total</td>
        <td class="text-right">{{ money(overdue()) }}</td><td class="text-right">{{ money(pending()) }}</td></tr>
    </table>
  `,
})
export class DebtSheet extends PrintedSheet {
  readonly houses = input.required<HouseBalance[]>();
  protected readonly list = computed(() => debtors(this.houses()));
  protected readonly overdue = computed(() => sum(this.list().map((h) => h.overdueTotal)));
  protected readonly pending = computed(() => sum(this.list().map((h) => h.pendingTotal)));
  protected readonly money = formatMoney;
}
