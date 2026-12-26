import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, Observable, Subject, switchMap, take, tap, throwError } from 'rxjs';

type SessionState = 'checking' | 'in' | 'out' | 'no-accounts' | 'unreachable';

/** Who is logged in. The session itself is a cookie that scripts cannot read. */
@Injectable({ providedIn: 'root' })
export class SessionService {
    private http = inject(HttpClient);

    readonly state = signal<SessionState>('checking');
    /** Stays set when a session ends by itself, so that the open page is kept. */
    readonly user = signal<string | null>(null);
    private entered = new Subject<void>();

    check(): void {
        this.state.set('checking');
        this.http.get<{ name: string }>('/api/auth/me').subscribe({
            next: ({ name }) => this.enter(name),
            error: (err: HttpErrorResponse) => {
                if (err.status !== 401) this.state.set('unreachable');
                else this.state.set(err.error?.detail === 'No accounts yet' ? 'no-accounts' : 'out');
            },
        });
    }

    logIn(name: string, password: string): Observable<{ name: string }> {
        return this.http.post<{ name: string }>('/api/auth/login', { name, password })
            .pipe(tap(user => this.enter(user.name)));
    }

    logOut(): Observable<unknown> {
        return this.http.post('/api/auth/logout', {}).pipe(tap(() => {
            this.user.set(null);
            this.state.set('out');
        }));
    }

    changePassword(current: string, next: string): Observable<unknown> {
        return this.http.post('/api/auth/password', { current, new: next });
    }

    /** The session ended. Emits once somebody has logged in again. */
    lapse(): Observable<void> {
        this.state.set('out');
        return this.entered.pipe(take(1));
    }

    private enter(name: string): void {
        this.user.set(name);
        this.state.set('in');
        this.entered.next();
    }
}

/** Holds a request refused for want of a login, and sends it again after logging in. */
export const askToLogIn: HttpInterceptorFn = (request, next) => {
    const session = inject(SessionService);
    return next(request).pipe(catchError((err: HttpErrorResponse) =>
        err.status === 401 && !['/api/auth/me', '/api/auth/login'].includes(request.url)
            ? session.lapse().pipe(switchMap(() => next(request)))
            : throwError(() => err)));
};
