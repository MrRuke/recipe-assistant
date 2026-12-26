import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { askToLogIn, SessionService } from './session.service';

describe('SessionService', () => {
    let http: HttpTestingController;
    let session: SessionService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(withInterceptors([askToLogIn])), provideHttpClientTesting()],
        });
        http = TestBed.inject(HttpTestingController);
        session = TestBed.inject(SessionService);
    });

    const refuse = (url: string, detail = 'Log in first') =>
        http.expectOne(url).flush({ detail }, { status: 401, statusText: 'Unauthorized' });

    it('starts logged in when the browser still has a session', () => {
        session.check();
        expect(session.state()).toBe('checking');
        http.expectOne('/api/auth/me').flush({ name: 'Anna' });
        expect([session.state(), session.user()]).toEqual(['in', 'Anna']);
    });

    it('asks to log in otherwise', () => {
        session.check();
        refuse('/api/auth/me');
        expect([session.state(), session.user()]).toEqual(['out', null]);
    });

    it('notices that there are no accounts yet', () => {
        session.check();
        refuse('/api/auth/me', 'No accounts yet');
        expect(session.state()).toBe('no-accounts');
    });

    it('notices that the app cannot be reached', () => {
        session.check();
        http.expectOne('/api/auth/me').flush('', { status: 504, statusText: 'Gateway Timeout' });
        expect(session.state()).toBe('unreachable');
    });

    it('finishes a request that was refused, after logging in again', () => {
        session.check();
        http.expectOne('/api/auth/me').flush({ name: 'Anna' });
        const answers: unknown[] = [];
        TestBed.inject(HttpClient).post('/api/recipes/save', { title: 'Soup' }).subscribe(a => answers.push(a));
        refuse('/api/recipes/save');
        expect([session.state(), session.user()]).toEqual(['out', 'Anna']);
        expect(answers).toEqual([]);

        session.logIn('Anna', 'long password').subscribe();
        http.expectOne('/api/auth/login').flush({ name: 'Anna' });
        const again = http.expectOne('/api/recipes/save');
        expect(again.request.body).toEqual({ title: 'Soup' });
        again.flush({ id: 1 });
        expect(answers).toEqual([{ id: 1 }]);
        expect(session.state()).toBe('in');
    });

    it('hands a wrong password to the form', () => {
        let status = 0;
        session.logIn('Anna', 'wrong').subscribe({ error: err => status = err.status });
        refuse('/api/auth/login', 'Wrong name or password');
        expect(status).toBe(401);
    });

    it('forgets the person after logging out', () => {
        session.check();
        http.expectOne('/api/auth/me').flush({ name: 'Anna' });
        session.logOut().subscribe();
        http.expectOne('/api/auth/logout').flush({});
        expect([session.state(), session.user()]).toEqual(['out', null]);
    });
});
