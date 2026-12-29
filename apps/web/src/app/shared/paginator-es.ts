import { Injectable } from '@angular/core';
import { MatPaginatorIntl } from '@angular/material/paginator';

@Injectable()
export class PaginatorEs extends MatPaginatorIntl {
  override itemsPerPageLabel = 'Por página';
  override nextPageLabel = 'Página siguiente';
  override previousPageLabel = 'Página anterior';
  override getRangeLabel = (page: number, size: number, length: number) =>
    length ? `${page * size + 1} a ${Math.min((page + 1) * size, length)} de ${length}` : '0 de 0';
}
