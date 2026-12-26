import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ToastService } from '../../services/toast.service';
import { makeProduct, makeRecipe } from '../../testing';
import { RecipeFormComponent } from './recipe-form.component';

describe('RecipeFormComponent', () => {
    const failure = { status: 500, statusText: 'Error' };
    const draft = {
        title: 'Chicken in cream',
        servings: null,
        prep_time_minutes: 30,
        ingredients: [{ name: 'Chicken', amount: '400 g' }, { name: 'Cream', amount: '' }],
        steps: ['Fry the chicken'],
        notes: 'Less salt',
    };

    let harness: RouterTestingHarness;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];

    async function open(url: string): Promise<void> {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([
                    { path: 'recipes/new', component: RecipeFormComponent },
                    { path: 'recipes/:id/edit', component: RecipeFormComponent },
                    { path: '**', children: [] },
                ]),
                provideHttpClient(),
                provideHttpClientTesting(),
            ],
        });
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        http = TestBed.inject(HttpTestingController);
        harness = await RouterTestingHarness.create();
        await harness.navigateByUrl(url);
        page = harness.routeNativeElement!.parentElement!;
        await settle();
    }

    async function settle(): Promise<void> {
        await harness.fixture.whenStable();
    }

    it('offers our products as ingredients', async () => {
        await open('/recipes/new');
        http.expectOne('/api/products').flush({ products: [makeProduct()] });
        await settle();
        expect(page.querySelector('datalist option')!.getAttribute('value') ?? '').toBe('Light cheese 35%');
        expect(field('ingredient-name').getAttribute('list')).toBe('our-products');
    });

    function field(name: string, index = 0): HTMLInputElement {
        return page.querySelectorAll<HTMLInputElement>(`[data-field="${name}"]`)[index];
    }

    function values(name: string): string[] {
        return [...page.querySelectorAll<HTMLInputElement>(`[data-field="${name}"]`)].map(input => input.value);
    }

    async function type(name: string, value: string, index = 0): Promise<void> {
        field(name, index).value = value;
        field(name, index).dispatchEvent(new Event('input'));
        await settle();
    }

    async function click(selector: string): Promise<void> {
        page.querySelector<HTMLElement>(selector)!.click();
        await settle();
    }

    async function fillFromText(): Promise<void> {
        await type('rough-text', 'fried 400g chicken');
        await click('.fill-btn');
    }

    afterEach(() => vi.restoreAllMocks());

    it('saves a recipe with only a name and one ingredient, dropping blank rows', async () => {
        await open('/recipes/new');
        await type('title', 'Eggs');
        await type('ingredient-name', 'Egg');
        await click('.add-ingredient');
        await click('.add-step');
        await click('.save-btn');

        const request = http.expectOne({ method: 'POST', url: '/api/recipes/own' });
        expect(request.request.body).toEqual({
            title: 'Eggs',
            servings: null,
            prep_time_minutes: null,
            ingredients: [{ name: 'Egg', amount: '' }],
            steps: [],
            notes: '',
        });
        request.flush({});
        await settle();
        expect(toasts).toEqual(['Recipe saved']);
        expect(TestBed.inject(Router).url).toBe('/favorites');
    });

    it.each([
        ['no name', '', 'Egg', '', '', 'Give the recipe a name'],
        ['no ingredient', 'Eggs', '', '', '', 'Add at least one ingredient'],
        ['an amount without an ingredient', 'Eggs', '', '200 g', '', 'Name the ingredient for "200 g"'],
        ['a wrong number of people', 'Eggs', 'Egg', '', '0', 'People and minutes must be whole numbers above zero'],
    ])('explains %s instead of saving', async (_case, title, name, amount, servings, message) => {
        await open('/recipes/new');
        await type('title', title);
        await type('ingredient-name', name);
        await type('ingredient-amount', amount);
        await type('servings', servings);
        await click('.save-btn');

        http.expectNone('/api/recipes/own');
        expect(toasts).toEqual([message]);
    });

    it('creates one recipe when save is pressed twice', async () => {
        await open('/recipes/new');
        await type('title', 'Eggs');
        await type('ingredient-name', 'Egg');
        page.querySelector<HTMLElement>('.save-btn')!.click();
        page.querySelector<HTMLElement>('.save-btn')!.click();
        await settle();
        http.expectOne('/api/recipes/own');
    });

    it('fills the form from rough text without saving', async () => {
        await open('/recipes/new');
        await fillFromText();
        const request = http.expectOne('/api/recipes/parse');
        expect(request.request.body).toEqual({ text: 'fried 400g chicken' });
        request.flush(draft);
        await settle();

        expect(field('title').value).toBe('Chicken in cream');
        expect(field('servings').value).toBe('');
        expect(field('time').value).toBe('30');
        expect(values('ingredient-name')).toEqual(['Chicken', 'Cream']);
        expect(values('ingredient-amount')).toEqual(['400 g', '']);
        expect(values('step')).toEqual(['Fry the chicken']);
        expect(field('notes').value).toBe('Less salt');
        http.expectNone('/api/recipes/own');
    });

    it('keeps the rough text when sorting fails', async () => {
        await open('/recipes/new');
        await fillFromText();
        http.expectOne('/api/recipes/parse').flush('', failure);
        await settle();

        expect(field('rough-text').value).toBe('fried 400g chicken');
        expect(toasts).toEqual(['Could not sort the text. You can still fill in the form yourself.']);
        expect(page.querySelector<HTMLButtonElement>('.fill-btn')!.disabled).toBe(false);
    });

    it('asks before replacing what is already in the form', async () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        await open('/recipes/new');
        await type('title', 'Mine');
        await fillFromText();
        expect(confirm).toHaveBeenCalledOnce();
        http.expectNone('/api/recipes/parse');
        expect(field('title').value).toBe('Mine');
    });

    it('removes an ingredient row', async () => {
        await open('/recipes/new');
        await type('ingredient-name', 'Egg');
        await click('.add-ingredient');
        await type('ingredient-name', 'Milk', 1);
        await click('.remove-ingredient');
        expect(values('ingredient-name')).toEqual(['Milk']);
    });

    describe('editing', () => {
        async function openSaved(): Promise<void> {
            await open('/recipes/7/edit');
            http.expectOne('/api/recipes/favorites').flush({
                favorites: [{ id: 7, original_query: '', recipe_data: makeRecipe('Salmon soup'), created_at: '' }],
            });
            await settle();
        }

        it('loads an older recipe and saves the change', async () => {
            await openSaved();
            expect(field('title').value).toBe('Salmon soup');
            expect(page.querySelector('[data-field="rough-text"]')).toBeNull();

            await type('title', 'Our soup');
            await click('.save-btn');
            const request = http.expectOne({ method: 'PUT', url: '/api/recipes/favorites/7' });
            expect(request.request.body).toEqual({
                title: 'Our soup',
                servings: null,
                prep_time_minutes: 40,
                ingredients: [{ name: 'Salmon', amount: '200g' }],
                steps: ['Boil water'],
                notes: '',
            });
        });

        it('keeps the form when the recipe was deleted meanwhile', async () => {
            await openSaved();
            await type('title', 'Our soup');
            await click('.save-btn');
            http.expectOne('/api/recipes/favorites/7').flush('', { status: 404, statusText: 'Not Found' });
            await settle();

            expect(field('title').value).toBe('Our soup');
            expect(toasts).toEqual(['This recipe no longer exists']);
            expect(page.querySelector<HTMLButtonElement>('.save-btn')!.disabled).toBe(false);
        });

        it('returns to the list when the recipe does not exist', async () => {
            await open('/recipes/8/edit');
            http.expectOne('/api/recipes/favorites').flush({ favorites: [] });
            await settle();
            expect(toasts).toEqual(['This recipe no longer exists']);
            expect(TestBed.inject(Router).url).toBe('/favorites');
        });
    });
});
