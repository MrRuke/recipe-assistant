import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './routes';
import { SessionService } from './services/session.service';

describe('App', () => {
    let fixture: ComponentFixture<App>;
    let http: HttpTestingController;

    async function openAt(url: string, loggedIn = true): Promise<HTMLElement> {
        TestBed.configureTestingModule({
            imports: [App],
            providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
        });
        fixture = TestBed.createComponent(App);
        http = TestBed.inject(HttpTestingController);
        await TestBed.inject(Router).navigateByUrl(url);
        fixture.detectChanges();
        const me = http.expectOne('/api/auth/me');
        if (loggedIn) me.flush({ name: 'Anna' });
        else me.flush({ detail: 'Log in first' }, { status: 401, statusText: 'Unauthorized' });
        await fixture.whenStable();
        return fixture.nativeElement;
    }

    it('shows the title and navigation', async () => {
        const page = await openAt('/');
        expect(page.querySelector('h1')?.textContent).toContain('Culina');
        const tabs = [...page.querySelectorAll('.nav-btn')].map(tab => tab.textContent?.trim());
        expect(tabs).toEqual(['Create recipe', 'My recipes', 'Diary', 'Shopping', 'People']);
    });

    it('switches the language', async () => {
        const page = await openAt('/');
        const selector = page.querySelector<HTMLSelectElement>('.lang-selector')!;
        selector.value = 'ru';
        selector.dispatchEvent(new Event('change'));
        await new Promise(done => setTimeout(done));
        const tabs = [...page.querySelectorAll('.nav-btn')].map(tab => tab.textContent?.trim());
        expect(tabs).toEqual(['Создать рецепт', 'Мои рецепты', 'Дневник', 'Покупки', 'Люди']);
        localStorage.clear();
    });

    it('colours the bar of the phone like the page', async () => {
        const page = await openAt('/');
        const colour = () => document.querySelector<HTMLMetaElement>('meta[name=theme-color]')?.content;
        expect(colour()).toBe('#fdf7f6');
        page.querySelector<HTMLElement>('.header-controls button')!.click();
        expect(colour()).toBe('#241820');
        localStorage.clear();
        document.body.classList.remove('dark-theme');
    });

    async function logIn(page: HTMLElement, name: string, password: string) {
        page.querySelector<HTMLInputElement>('[autocomplete=username]')!.value = name;
        page.querySelector<HTMLInputElement>('[autocomplete=current-password]')!.value = password;
        page.querySelector<HTMLElement>('app-login button')!.click();
        const request = http.expectOne('/api/auth/login');
        expect(request.request.body).toEqual({ name, password });
        return request;
    }

    it('shows nothing but the login until someone logs in', async () => {
        const page = await openAt('/people', false);
        expect(page.querySelector('.nav-btn')).toBeNull();
        expect(page.querySelector('app-people')).toBeNull();
        http.expectNone('/api/household/members');

        (await logIn(page, 'Anna', 'long password')).flush({ name: 'Anna' });
        await fixture.whenStable();
        expect(page.querySelector('app-login')).toBeNull();
        expect(page.querySelector('app-people')).not.toBeNull();
    });

    it('says why logging in failed', async () => {
        const page = await openAt('/', false);
        (await logIn(page, 'Anna', 'wrong')).flush(
            { detail: 'Wrong name or password' }, { status: 401, statusText: 'Unauthorized' });
        await fixture.whenStable();
        expect(page.querySelector('.problem')?.textContent).toContain('Wrong name or password');
        (await logIn(page, 'Anna', 'wrong')).flush('', { status: 502, statusText: 'Bad Gateway' });
        await fixture.whenStable();
        expect(page.querySelector('.problem')?.textContent).toContain('Could not log in');
    });

    it('keeps the page and its unsaved text while asking to log in again', async () => {
        const page = await openAt('/recipes/new');
        const form = page.querySelector('app-recipe-form')!;
        TestBed.inject(SessionService).lapse();
        await fixture.whenStable();
        expect(page.querySelector('app-login')).not.toBeNull();
        expect(page.querySelector('main')!.hidden).toBe(true);
        (await logIn(page, 'Anna', 'long password')).flush({ name: 'Anna' });
        await fixture.whenStable();
        expect(page.querySelector('app-recipe-form')).toBe(form);
        expect(page.querySelector('main')!.hidden).toBe(false);
    });
});
