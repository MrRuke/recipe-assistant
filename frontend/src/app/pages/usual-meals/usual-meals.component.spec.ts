import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToastService } from '../../services/toast.service';
import { makeEntry, makeFavorite, makeUsualMeal } from '../../testing';
import { UsualMealsComponent } from './usual-meals.component';

describe('UsualMealsComponent', () => {
    let fixture: ComponentFixture<UsualMealsComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];
    // 847 kcal in 4 portions.
    const soup = makeFavorite({ recipe_data: { ...makeFavorite().recipe_data, servings: 4 } });

    async function show(meals = [makeUsualMeal()]): Promise<void> {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        http = TestBed.inject(HttpTestingController);
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(UsualMealsComponent);
        page = fixture.nativeElement;
        await fixture.whenStable();
        http.expectOne('/api/usual-meals').flush({ usual_meals: meals });
        await fixture.whenStable();
    }
    afterEach(() => vi.restoreAllMocks());

    async function click(selector: string): Promise<void> {
        page.querySelector<HTMLElement>(selector)!.click();
        await fixture.whenStable();
    }

    async function enter(selector: string, value: string, event = 'input'): Promise<void> {
        const field = page.querySelector<HTMLInputElement>(selector)!;
        field.value = value;
        field.dispatchEvent(new Event(event));
        await fixture.whenStable();
    }

    async function openForm(button = '.add-usual', recipes = [soup]): Promise<void> {
        await click(button);
        http.expectOne('/api/recipes/favorites').flush({ favorites: recipes });
        await fixture.whenStable();
    }

    async function read(title = 'Side'): Promise<void> {
        await enter('textarea', 'rice');
        await click('.read-btn');
        http.expectOne('/api/diary/read').flush({ title, items: makeEntry().items.slice(0, 1) });
        await fixture.whenStable();
    }

    it('lists the meals with what is in them', async () => {
        await show();
        const row = page.querySelector('.usual')!.textContent;
        expect(row).toContain('Meatballs with rice');
        expect(row).toContain('580 kcal');
        expect(row).toContain('Meatballs × 2');
        expect(row).toContain('Rice 150 g');
    });

    it('says when the recipe of a meal was deleted', async () => {
        const meal = makeUsualMeal({ calories: null });
        meal.recipe!.missing = true;
        await show([meal]);
        expect(page.querySelector('.usual')!.textContent).toContain('Its recipe was deleted');
    });

    it('prepares a recipe with its sides', async () => {
        await show([]);
        await openForm();
        await enter('.recipe', '7', 'change');
        await click('.more');
        await read();
        expect(page.querySelector('.total')?.textContent).toContain(String(Math.round(847 * 1.5 / 4 + 832)));
        expect(page.querySelector('.meal')).toBeNull();
        await click('.save-btn');
        const request = http.expectOne({ method: 'POST', url: '/api/usual-meals' });
        expect(request.request.body).toEqual({
            title: 'Salmon soup + Side', recipe_id: 7, count: 1.5,
            items: [{ name: 'Salmon', grams: 400, grams_source: 'amount' }],
        });
        request.flush(makeUsualMeal());
        await fixture.whenStable();
        http.expectOne('/api/usual-meals').flush({ usual_meals: [makeUsualMeal()] });
        await fixture.whenStable();
        expect(page.querySelector('app-meal-entry')).toBeNull();
        expect(page.querySelectorAll('.usual')).toHaveLength(1);
    });

    it('prepares foods without a recipe', async () => {
        await show([]);
        await openForm();
        await read('Coffee');
        await click('.save-btn');
        expect(http.expectOne({ method: 'POST' }).request.body).toMatchObject({ title: 'Coffee', recipe_id: null, count: null });
    });

    it('prepares a recipe alone', async () => {
        await show([]);
        await openForm();
        await enter('.recipe', '7', 'change');
        await click('.save-btn');
        expect(http.expectOne({ method: 'POST' }).request.body).toEqual({
            title: 'Salmon soup', recipe_id: 7, count: 1, items: [],
        });
    });

    it('completes a recipe that cannot be counted yet', async () => {
        await show([]);
        await openForm('.add-usual', [makeFavorite({ nutrition: null })]);
        await enter('.recipe', '7', 'change');
        expect(page.querySelector('.save-btn')).toBeNull();
        await click('.calculate');
        http.expectOne({ method: 'POST', url: '/api/recipes/favorites/7/nutrition' }).flush(makeFavorite());
        await fixture.whenStable();
        await enter('.servings', '4');
        await click('.save-servings');
        http.expectOne({ method: 'PUT', url: '/api/recipes/favorites/7/servings' }).flush(soup);
        await fixture.whenStable();
        expect(page.querySelector('.count')?.textContent).toBe('1');
        expect(page.querySelector('.save-btn')).not.toBeNull();
    });

    it('changes a meal', async () => {
        await show();
        await openForm('.edit-usual');
        expect(page.querySelector<HTMLInputElement>('.meal-title')!.value).toBe('Meatballs with rice');
        expect(page.querySelector('.count')?.textContent).toBe('2');
        await enter('.meal-title', 'Dinner');
        await enter('.grams', '120', 'change');
        await click('.save-btn');
        const request = http.expectOne({ method: 'PUT', url: '/api/usual-meals/4' });
        expect(request.request.body).toEqual({
            title: 'Dinner', recipe_id: 7, count: 2, items: [{ name: 'Rice', grams: 120, grams_source: 'own' }],
        });
        request.flush('', { status: 409, statusText: 'Conflict' });
        await fixture.whenStable();
        expect(toasts).toEqual(['There is already a usual meal with this name']);
        expect(page.querySelector<HTMLInputElement>('.meal-title')!.value).toBe('Dinner');
    });

    it('starts without the recipe when that was deleted', async () => {
        const meal = makeUsualMeal();
        meal.recipe!.missing = true;
        await show([meal]);
        await openForm('.edit-usual', []);
        await click('.save-btn');
        expect(http.expectOne({ method: 'PUT' }).request.body).toMatchObject({ recipe_id: null, count: null });
    });

    it('removes a meal only after a question', async () => {
        await show();
        const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
        await click('.delete-usual');
        http.expectNone({ method: 'DELETE' });
        ask.mockReturnValue(true);
        await click('.delete-usual');
        http.expectOne({ method: 'DELETE', url: '/api/usual-meals/4' }).flush({});
        await fixture.whenStable();
        http.expectOne('/api/usual-meals').flush({ usual_meals: [] });
        await fixture.whenStable();
        expect(page.textContent).toContain('No usual meals yet.');
    });
});
