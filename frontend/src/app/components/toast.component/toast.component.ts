import { Component, inject, signal } from '@angular/core';
import { ToastService } from '../../services/toast.service';

@Component({
    selector: 'app-toast',
    template: `
    @if (message()) {
      <div class="toast">{{ message() }}</div>
    }
  `,
    styleUrls: ['./toast.component.css']
})
export class ToastComponent {
    private toastService = inject(ToastService);
    message = signal<string | null>(null);
    private hideTimer?: ReturnType<typeof setTimeout>;

    constructor() {
        this.toastService.getToast$().subscribe(toast => {
            this.message.set(toast.msg);
            clearTimeout(this.hideTimer);
            this.hideTimer = setTimeout(() => this.message.set(null), toast.duration);
        });
    }
}
