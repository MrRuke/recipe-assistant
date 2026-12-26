import { Component, inject, signal } from '@angular/core';
import { ToastService, ToastType } from '../../services/toast.service';

@Component({
    selector: 'app-toast',
    template: `
    @if (message()) {
      <div [class]="'toast ' + type()" role="status">
        <svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          @switch (type()) {
            @case ('success') { <path d="M20 6L9 17L4 12"/> }
            @case ('error') { <path d="M18 6L6 18M6 6l12 12"/> }
            @default { <circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/> }
          }
        </svg>
        <div class="toast-message">{{ message() }}</div>
      </div>
    }
  `,
    styleUrls: ['./toast.component.css']
})
export class ToastComponent {
    private toastService = inject(ToastService);
    message = signal<string | null>(null);
    type = signal<ToastType>('info');
    private hideTimer?: ReturnType<typeof setTimeout>;

    constructor() {
        this.toastService.getToast$().subscribe(toast => {
            this.message.set(toast.msg);
            this.type.set(toast.type);
            clearTimeout(this.hideTimer);
            this.hideTimer = setTimeout(() => this.message.set(null), toast.duration);
        });
    }
}
