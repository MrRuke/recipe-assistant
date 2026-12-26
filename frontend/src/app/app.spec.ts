import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './routes';

describe('App', () => {
    async function openAt(url: string): Promise<HTMLElement> {
        TestBed.configureTestingModule({
            imports: [App],
            providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
        });
        const fixture = TestBed.createComponent(App);
        await TestBed.inject(Router).navigateByUrl(url);
        await fixture.whenStable();
        return fixture.nativeElement;
    }

    it('shows the title and navigation', async () => {
        const page = await openAt('/');
        expect(page.querySelector('h1')?.textContent).toContain('AI Recipe Assistant');
        const tabs = [...page.querySelectorAll('.nav-btn')].map(tab => tab.textContent?.trim());
        expect(tabs).toEqual(['Create recipe', 'My recipes', 'People', 'Catalog']);
    });

    it('switches the language', async () => {
        const page = await openAt('/');
        const selector = page.querySelector<HTMLSelectElement>('.lang-selector')!;
        selector.value = 'ru';
        selector.dispatchEvent(new Event('change'));
        await new Promise(done => setTimeout(done));
        const tabs = [...page.querySelectorAll('.nav-btn')].map(tab => tab.textContent?.trim());
        expect(tabs).toEqual(['Создать рецепт', 'Мои рецепты', 'Люди', 'Каталог']);
        localStorage.clear();
    });

    it('highlights "Create recipe" when opened with a prefilled query', async () => {
        const page = await openAt('/?q=Soup');
        expect(page.querySelector('.nav-btn.active')?.textContent).toContain('Create recipe');
    });
});
