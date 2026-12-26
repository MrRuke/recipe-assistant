import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { SessionService } from '../../services/session.service';

const REASONS: Record<number, Text> = {
    401: 'Wrong name or password',
    429: 'Too many tries. Wait a minute.',
};

/** Shown in place of the app until someone logs in. */
@Component({
    selector: 'app-login',
    templateUrl: './login.component.html',
    styleUrls: ['../../forms.css', './login.component.css'],
})
export class LoginComponent {
    protected session = inject(SessionService);
    protected t = inject(LanguageService).t;
    protected busy = signal(false);
    protected problem = signal<Text | null>(null);

    protected logIn(name: string, password: string): void {
        if (this.busy() || !name.trim() || !password) return;
        this.busy.set(true);
        this.problem.set(null);
        this.session.logIn(name.trim(), password).subscribe({
            error: (err: HttpErrorResponse) => {
                this.busy.set(false);
                this.problem.set(REASONS[err.status] ?? 'Could not log in. Try again in a moment.');
            },
        });
    }
}
