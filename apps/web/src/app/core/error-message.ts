import { HttpErrorResponse } from '@angular/common/http';

export function errorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0 || error.status === 504) return 'Sin conexión con el servidor. Revisa tu internet.';
    if (error.error?.message) return error.error.message;
  }
  return 'Ocurrió un error. Inténtalo de nuevo.';
}
