import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DiaryChoices, DiaryMeal, DiaryPortion } from '../../api/models/diary.i';
import { provideRouter } from '@angular/router';
import { EatenUsualMeal } from '../../api/models/usual-meal.i';
import { ToastService } from '../../services/toast.service';
import { makeChoices, makeFavorite, makeUsualMeal } from '../../testing';
import { DishPickerComponent } from './dish-picker.component';

describe('DishPickerComponent', () => {
    let fixture: ComponentFixture<DishPickerComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];
    let portions: DiaryPortion[];
    let meals: DiaryMeal[];
    let usual: EatenUsualMeal[];

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 11, 26, 13, 0));
    });
    afterEach(() => vi.useRealTimers());

    async function answer(choices: DiaryChoices = makeChoices(), person = 1): Promise<void> {
        await fixture.whenStable();
        http.expectOne(`/api/diary/${person}/choices`).flush(choices);
        await fixture.whenStable();
    }

    async function show(choices?: DiaryChoices): Promise<void> {
        TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
        http = TestBed.inject(HttpTestingController);
        toasts = [];
        portions = [];
        meals = [];
        usual = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(DishPickerComponent);
        fixture.componentRef.setInput('memberId', 1);
        fixture.componentInstance.portion.subscribe(portion => portions.push(portion));
        fixture.componentInstance.repeated.subscribe(meal => meals.push(meal));
        fixture.componentInstance.usual.subscribe(meal => usual.push(meal));
        page = fixture.nativeElement;
        await answer(choices);
    }

    async function click(selector: string, index = 0): Promise<void> {
        page.querySelectorAll<HTMLElement>(selector)[index].click();
        await fixture.whenStable();
    }

    async function enter(selector: string, value: string): Promise<void> {
        const field = page.querySelector<HTMLInputElement>(selector)!;
        field.value = value;
        field.dispatchEvent(new Event('input'));
        await fixture.whenStable();
    }

    const names = () => [...page.querySelectorAll('.choice .name')].map(name => name.textContent);

    it('adds the usual number of portions of a recipe', async () => {
        await show();
        expect(page.querySelector('.choice')?.textContent).toContain('200 kcal a portion');
        await click('.choice');
        expect(page.querySelector('.count')?.textContent).toBe('2');
        expect(page.querySelector('.sum')?.textContent).toContain('400 kcal');
        await click('.more');
        expect(page.querySelector('.sum')?.textContent).toContain('500 kcal');
        await click('.add-btn');
        expect(portions).toEqual([{ recipeId: 7, count: 2.5, meal: 'lunch' }]);
    });

    it('starts at one portion and never offers more than the dish makes', async () => {
        const choices = makeChoices();
        Object.assign(choices.recipes[0], { count: null, servings: 1 });
        await show(choices);
        await click('.choice');
        expect(page.querySelector('.count')?.textContent).toBe('1');
        expect(page.querySelector<HTMLButtonElement>('.more')!.disabled).toBe(true);
        await click('.less');
        expect(page.querySelector('.count')?.textContent).toBe('0.5');
        expect(page.querySelector<HTMLButtonElement>('.less')!.disabled).toBe(true);
    });

    it('adds an earlier meal as it was', async () => {
        await show();
        await click('.choice', 3);
        await click('.add-btn');
        expect(meals).toEqual([{
            meal: 'breakfast', title: 'Porridge', items: [{ name: 'Oats', grams: 60, grams_source: 'own' }],
        }]);
    });

    it('adds a usual meal with the amounts of today', async () => {
        await show({ ...makeChoices(), usual: [makeUsualMeal()] });
        expect(names()[0]).toBe('Meatballs with rice');
        expect(page.querySelector('.choice')?.textContent).toContain('580 kcal');
        await click('.choice');
        expect(page.querySelector('.sum')?.textContent).toContain('580 kcal');
        await click('.less');
        await enter('.grams', '100');
        expect(page.querySelector('.sum')?.textContent).toContain('420 kcal');
        await click('.add-btn');
        expect(usual).toEqual([{ id: 4, meal: 'lunch', count: 1.5, grams: [100] }]);
    });

    it('leaves out a food without grams, but not everything', async () => {
        const coffee = makeUsualMeal({ title: 'Coffee', recipe: null, calories: 180 });
        coffee.items.push({ ...coffee.items[0], name: 'Milk' });
        await show({ ...makeChoices(), usual: [coffee] });
        await click('.choice');
        expect(page.querySelector('app-stepper')).toBeNull();
        await enter('.grams', '');
        await click('.add-btn');
        expect(usual).toEqual([{ id: 4, meal: 'lunch', count: null, grams: [0, 150] }]);
        page.querySelectorAll<HTMLInputElement>('.grams').forEach(field => {
            field.value = '0';
            field.dispatchEvent(new Event('input'));
        });
        await fixture.whenStable();
        expect(page.querySelector<HTMLButtonElement>('.add-btn')!.disabled).toBe(true);
    });

    it('does not add a usual meal whose recipe was deleted', async () => {
        const meal = makeUsualMeal({ calories: null });
        Object.assign(meal.recipe!, { missing: true, dish_kcal: null });
        await show({ ...makeChoices(), usual: [meal] });
        await click('.choice');
        expect(page.querySelector('.add-btn')).toBeNull();
        expect(page.querySelector('.details a')?.getAttribute('href')).toBe('/usual-meals');
    });

    it('finds dishes by a part of the name', async () => {
        await show();
        expect(names()).toEqual(['Chicken for the week', 'Borscht', 'New soup', 'Porridge']);
        await enter('.search', ' SOUP');
        expect(names()).toEqual(['New soup']);
        await enter('.search', 'pizza');
        expect(names()).toEqual([]);
        expect(page.textContent).toContain('Nothing found');
    });

    it('shows a long list in parts', async () => {
        const choices = makeChoices();
        choices.recipes = Array.from({ length: 9 }, (_, n) => ({ ...choices.recipes[0], recipe_id: n + 1, title: `Dish ${n}` }));
        choices.meals = [];
        await show(choices);
        expect(names()).toHaveLength(6);
        await click('.show-all');
        expect(names()).toHaveLength(9);
        expect(page.querySelector('.show-all')).toBeNull();
    });

    it('asks once how many portions a recipe makes', async () => {
        await show();
        await click('.choice', 1);
        expect(page.querySelector('.add-btn')).toBeNull();
        await enter('.servings', '6');
        await click('.save-servings');
        const request = http.expectOne({ method: 'PUT', url: '/api/recipes/favorites/8/servings' });
        expect(request.request.body).toEqual({ servings: 6 });
        request.flush(makeFavorite());
        const choices = makeChoices();
        choices.recipes[1].servings = 6;
        await answer(choices);
        expect(page.querySelector('.sum')?.textContent).toContain('100 kcal');
    });

    it('calculates the calories only when asked', async () => {
        await show();
        await click('.choice', 2);
        http.expectNone({ method: 'POST' });
        await click('.calculate');
        http.expectOne({ method: 'POST', url: '/api/recipes/favorites/9/nutrition' }).flush(makeFavorite());
        const choices = makeChoices();
        choices.recipes[2].dish_kcal = 900;
        await answer(choices);
        expect(page.querySelector('.sum')?.textContent).toContain('225 kcal');
    });

    it('says when the calories could not be calculated', async () => {
        await show();
        await click('.choice', 2);
        await click('.calculate');
        http.expectOne({ method: 'POST' }).flush('', { status: 500, statusText: 'Error' });
        await fixture.whenStable();
        expect(toasts).toEqual(['Could not calculate the calories. Try again in a moment.']);
        expect(page.querySelector<HTMLButtonElement>('.calculate')!.disabled).toBe(false);
    });

    it('starts again for another person', async () => {
        await show();
        await click('.choice');
        await click('.more');
        fixture.componentRef.setInput('memberId', 2);
        await answer(makeChoices(), 2);
        expect(page.querySelector('.count')).toBeNull();
        await click('.choice');
        expect(page.querySelector('.count')?.textContent).toBe('2');
    });

    it('explains an empty list', async () => {
        await show({ usual: [], recipes: [], meals: [] });
        expect(page.textContent).toContain('No saved recipes or earlier meals yet.');
    });
});
