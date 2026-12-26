import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { SessionService } from '../../services/session.service';
import { ToastService } from '../../services/toast.service';

const SHORTEST_PASSWORD = 10;

/** The login of whoever is using this device. */
@Component({
    selector: 'app-account',
    templateUrl: './account.component.html',
    styleUrls: ['../../forms.css', './account.component.css'],
})
export class AccountComponent {
    private toastService = inject(ToastService);

    protected session = inject(SessionService);
    protected t = inject(LanguageService).t;
    protected changing = signal(false);
    protected busy = signal(false);

    protected changePassword(current: string, next: string, again: string): void {
        if (this.busy()) return;
        if (next.length < SHORTEST_PASSWORD) return this.complain('Use at least 10 characters');
        if (next !== again) return this.complain('The two new passwords differ');
        this.busy.set(true);
        this.session.changePassword(current, next).subscribe({
            next: () => {
                this.busy.set(false);
                this.changing.set(false);
                this.toastService.show(
                    this.t('Password changed. Your other devices have to log in again.'), 'success');
            },
            error: (err: HttpErrorResponse) => {
                this.busy.set(false);
                this.complain(err.status === 403 ? 'The current password is wrong'
                    : err.status === 429 ? 'Too many tries. Wait a minute.' : 'Could not change the password');
            },
        });
    }

    protected logOut(): void {
        this.session.logOut().subscribe({ error: () => this.complain('Could not log out') });
    }

    private complain(problem: Text): void {
        this.toastService.show(this.t(problem), 'error');
    }
}
