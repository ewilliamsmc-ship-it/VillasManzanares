import { Component } from '@angular/core';
import { Page } from '../../shared/page';

@Component({
  selector: 'app-admin-home',
  imports: [Page],
  template: `
    <app-page title="Mesa Directiva">
      <p class="card">El panel de administración llegará en una siguiente fase.</p>
    </app-page>
  `,
})
export class AdminHome {}
