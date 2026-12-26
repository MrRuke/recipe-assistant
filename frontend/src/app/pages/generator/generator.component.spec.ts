import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ToastService } from '../../services/toast.service';
import { makeRecipe } from '../../testing';
import { GeneratorComponent } from './generator.component';

describe('GeneratorComponent', () => {
    const failure = { status: 500, statusText: 'Error' };
    let harness: RouterTestingHarness;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];

    async function open(url: string): Promise<void> {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([{ path: '', component: GeneratorComponent }]),
                provideHttpClient(),
                provideHttpClientTesting(),
            ],
        });
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        http = TestBed.inject(HttpTestingController);
        harness = await RouterTestingHarness.create();
        await harness.navigateByUrl(url);
        await harness.fixture.whenStable();
        page = harness.routeNativeElement!.parentElement!;
    }

    async function type(selector: string, value: string): Promise<void> {
        const input = page.querySelector<HTMLInputElement>(selector)!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        await harness.fixture.whenStable();
    }

    async function click(selector: string): Promise<void> {
        page.querySelector<HTMLElement>(selector)!.click();
        await harness.fixture.whenStable();
    }

    async function generate(): Promise<void> {
        await open('/');
        await type('.search-box input', 'soup');
        await click('.search-box button');
        const request = http.expectOne('/api/recipes/generate');
        expect(request.request.body).toEqual({ query: 'soup' });
        request.flush(makeRecipe('Salmon soup'));
        await harness.fixture.whenStable();
        toasts.length = 0;
    }

    it('starts empty', async () => {
        await open('/');
        expect(page.querySelector<HTMLInputElement>('.search-box input')!.value).toBe('');
    });

    it('fills in the query from the catalog without generating', async () => {
        await open('/?q=Milk%20soup');
        expect(page.querySelector<HTMLInputElement>('.search-box input')!.value).toBe('Milk soup');
        http.expectNone('/api/recipes/generate');
    });

    it('fills in an idea without generating', async () => {
        await open('/');
        await click('.idea');
        await harness.fixture.whenStable();
        expect(page.querySelector<HTMLInputElement>('.search-box input')!.value).toBe('A chicken dinner under 400 kcal');
        http.expectNone('/api/recipes/generate');
    });

    it('shows the generated recipe', async () => {
        await generate();
        expect(page.querySelector('.recipe-card h2')?.textContent).toBe('Salmon soup');
    });

    it('keeps the recipe and reports a failed refine', async () => {
        await generate();
        await type('.refine-box input', 'less salt');
        await click('.refine-box button');
        http.expectOne('/api/recipes/refine').flush('', failure);
        await harness.fixture.whenStable();

        expect(page.querySelector('.recipe-card h2')?.textContent).toBe('Salmon soup');
        expect(toasts).toEqual(['Could not update the recipe']);
    });

    it('confirms a save with a toast', async () => {
        await generate();
        await click('.save-btn');
        const request = http.expectOne('/api/recipes/save');
        expect(request.request.body).toEqual({ original_query: 'soup', recipe_data: makeRecipe('Salmon soup') });
        request.flush({});
        await harness.fixture.whenStable();

        expect(toasts).toEqual(['Recipe saved']);
        expect(page.querySelector<HTMLButtonElement>('.save-btn')!.disabled).toBe(true);
    });

    it('allows another try and reports a failed save', async () => {
        await generate();
        await click('.save-btn');
        http.expectOne('/api/recipes/save').flush('', failure);
        await harness.fixture.whenStable();

        expect(toasts).toEqual(['Could not save the recipe']);
        expect(page.querySelector<HTMLButtonElement>('.save-btn')!.disabled).toBe(false);
    });
});
