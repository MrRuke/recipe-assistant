import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ToastService } from '../../services/toast.service';
import { PortionedRecipe } from '../../api/models/all.i';
import { Member, Portions } from '../../api/models/nutrition.i';
import { makeFavorite, makeMember, makeNutrition, makeRecipe } from '../../testing';
import { GeneratorComponent } from './generator.component';
import { toDay } from '../../services/day';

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

    async function choose(selector: string, value: string): Promise<void> {
        const field = page.querySelector<HTMLSelectElement>(selector)!;
        field.value = value;
        field.dispatchEvent(new Event('change'));
        await harness.fixture.whenStable();
    }

    async function click(selector: string): Promise<void> {
        page.querySelector<HTMLElement>(selector)!.click();
        await harness.fixture.whenStable();
    }

    const people = [makeMember(1, 'Anna'), makeMember(2, 'Boris')];
    const portions: Portions = {
        cooked: { grams: 700, estimated: true },
        portions: [{
            member_id: 1, name: 'Anna', target_kcal: 350, percent: 33, grams: null, today: null,
            macros: { calories: 349, protein_g: 40, fat_g: 20, carbs_g: 10 },
        }],
        leftover: null,
    };

    async function start(members: Member[] = people): Promise<void> {
        await open('/');
        http.expectOne('/api/household/members').flush({ members });
        await harness.fixture.whenStable();
    }

    function answer(changes: Partial<PortionedRecipe> = {}): PortionedRecipe {
        return { recipe_data: makeRecipe('Salmon soup'), nutrition: makeNutrition(), portions, ...changes };
    }

    async function generate(changes: Partial<PortionedRecipe> = {}): Promise<void> {
        await start();
        await type('.search-box textarea', 'soup');
        await click('.search-box button');
        const request = http.expectOne('/api/recipes/generate');
        expect(request.request.body).toEqual({ query: 'soup', member_ids: [1, 2], meal: 'dinner', day: toDay() });
        request.flush(answer(changes));
        await harness.fixture.whenStable();
        toasts.length = 0;
    }

    it('invites to add people when there are none, and still writes recipes', async () => {
        await start([]);
        expect(page.querySelector('.for-whom a')?.getAttribute('href')).toBe('/people');
        await type('.search-box textarea', 'soup');
        await click('.search-box button');
        expect(http.expectOne('/api/recipes/generate').request.body.member_ids).toEqual([]);
    });

    it('asks for the chosen people and meal', async () => {
        await start();
        await click('.person input');
        await choose('.meal', 'lunch');
        await type('.search-box textarea', 'soup');
        await click('.search-box button');
        expect(http.expectOne('/api/recipes/generate').request.body)
            .toEqual({ query: 'soup', member_ids: [2], meal: 'lunch', day: toDay() });
    });

    it('can write a recipe for another day', async () => {
        await start();
        await click('.fit input');
        await type('.search-box textarea', 'soup');
        await click('.search-box button');
        expect(http.expectOne('/api/recipes/generate').request.body.day).toBeNull();
    });

    it('fills in an idea without generating', async () => {
        await start();
        await click('.idea');
        expect(page.querySelector<HTMLTextAreaElement>('.search-box textarea')!.value).toBe('Chicken with vegetables');
        http.expectNone('/api/recipes/generate');
    });

    it('shows the recipe with calculated calories and each portion', async () => {
        await generate();
        expect(page.querySelector('.recipe-card h2')?.textContent).toBe('Salmon soup');
        expect(page.querySelector('.calories')?.textContent).toContain('847 kcal in the whole dish');
        expect(page.querySelector('.portion')?.textContent).toContain('Anna');
        expect(page.querySelector('.portion')?.textContent).toContain('349 kcal');
        expect(page.querySelector('.not-counted')).toBeNull();
        expect(page.querySelector('.ate-btn')).toBeNull();
    });

    it('explains when the calories could not be counted', async () => {
        await generate({ nutrition: null, portions: null });
        expect(page.querySelector('.calories')?.textContent).toContain('AI estimate');
        expect(page.querySelector('.portion')).toBeNull();
        expect(page.querySelector('.not-counted')).not.toBeNull();
    });

    it('changes the recipe for the people chosen now', async () => {
        await generate();
        await choose('.meal', 'lunch');
        await type('.refine-box textarea', 'less salt');
        await click('.refine-box button');
        const request = http.expectOne('/api/recipes/refine');
        expect(request.request.body).toEqual({
            current_recipe: makeRecipe('Salmon soup'), refinement: 'less salt',
            query: 'soup', member_ids: [1, 2], meal: 'lunch', day: toDay(),
        });
        request.flush(answer({ recipe_data: makeRecipe('Mild soup') }));
        await harness.fixture.whenStable();
        expect(page.querySelector('.recipe-card h2')?.textContent).toBe('Mild soup');
    });

    it('keeps the recipe and reports a failed refine', async () => {
        await generate();
        await type('.refine-box textarea', 'less salt');
        await click('.refine-box button');
        http.expectOne('/api/recipes/refine').flush('', failure);
        await harness.fixture.whenStable();

        expect(page.querySelector('.recipe-card h2')?.textContent).toBe('Salmon soup');
        expect(toasts).toEqual(['Could not update the recipe']);
    });

    it('opens the saved recipe in place, for the same people and meal', async () => {
        await start();
        await click('.person input');
        await choose('.meal', 'lunch');
        await type('.search-box textarea', 'soup');
        await click('.search-box button');
        http.expectOne('/api/recipes/generate').flush(answer());
        await harness.fixture.whenStable();
        toasts.length = 0;

        await click('.save-btn');
        const request = http.expectOne('/api/recipes/save');
        expect(request.request.body).toEqual({ original_query: 'soup', recipe_data: makeRecipe('Salmon soup') });
        request.flush(makeFavorite());
        await harness.fixture.whenStable();
        http.expectOne('/api/household/members').flush({ members: people });
        await harness.fixture.whenStable();

        expect(toasts).toEqual(['Recipe saved']);
        expect(page.querySelector('.save-btn')).toBeNull();
        expect(page.querySelector('.refine-box')).toBeNull();
        expect(page.querySelector('app-nutrition-details')).not.toBeNull();
        const asked = http.match(r => r.url === '/api/recipes/favorites/7/portions');
        expect(asked[asked.length - 1].request.params.toString()).toBe('member_ids=2&meal=lunch&day=' + toDay());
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
