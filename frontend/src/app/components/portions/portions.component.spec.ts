import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SavedRecipe } from '../../api/models/all.i';
import { AdaptedPreview, Member, Portion, Portions } from '../../api/models/nutrition.i';
import { makeEntry, makeFavorite, makeMember, makeRecipe } from '../../testing';
import { PortionsComponent } from './portions.component';

describe('PortionsComponent', () => {
    const people = [makeMember(1, 'Anna'), makeMember(2, 'Boris')];
    let fixture: ComponentFixture<PortionsComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 11, 26, 18, 0));
    });
    afterEach(() => vi.useRealTimers());

    function portion(name: string, percent: number, calories: number, grams: number | null = null): Portion {
        return {
            member_id: 1, name, target_kcal: 700, percent, grams, today: null,
            macros: { calories, protein_g: 40, fat_g: 20, carbs_g: 10 },
        };
    }

    async function show(members: Member[], inputs: Record<string, unknown> = {}): Promise<void> {
        TestBed.configureTestingModule({
            providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
        });
        http = TestBed.inject(HttpTestingController);
        fixture = TestBed.createComponent(PortionsComponent);
        fixture.componentRef.setInput('favorite', makeFavorite());
        Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
        page = fixture.nativeElement;
        fixture.detectChanges();
        http.expectOne('/api/household/members').flush({ members });
        await fixture.whenStable();
    }

    function asked(): TestRequest {
        const open = http.match(request => request.url === '/api/recipes/favorites/7/portions' );
        return open[open.length - 1];
    }

    async function click(selector: string): Promise<void> {
        page.querySelector<HTMLElement>(selector)!.click();
        await fixture.whenStable();
    }

    async function answer(portions: Portions): Promise<void> {
        asked().flush(portions);
        await fixture.whenStable();
    }

    it('starts with the people and meal it is given', async () => {
        await show(people, { eaters: [2], startMeal: 'lunch' });
        expect(asked().request.params.toString()).toBe('member_ids=2&meal=lunch&day=2026-12-26');
    });

    it('starts with the meal the recipe was adapted to', async () => {
        const recipe = { ...makeRecipe(), adapted: 'breakfast' as const };
        await show(people, { favorite: makeFavorite({ recipe_data: recipe }) });
        expect(asked().request.params.toString()).toBe('member_ids=1&member_ids=2&meal=breakfast&day=2026-12-26');
    });

    it('invites to add people when there are none', async () => {
        await show([]);
        expect(page.querySelector('a')?.getAttribute('href')).toBe('/people');
        expect(asked()).toBeUndefined();
    });

    it('shares dinner between everyone at first', async () => {
        await show(people);
        const request = asked();
        expect(request.request.params.toString()).toBe('member_ids=1&member_ids=2&meal=dinner&day=2026-12-26');
        request.flush({ portions: [portion('Anna', 57, 571), portion('Boris', 43, 429)], leftover: null, cooked: null });
        await fixture.whenStable();

        const rows = [...page.querySelectorAll('.portion')].map(row => row.textContent);
        expect(rows[0]).toContain('Anna');
        expect(rows[0]).toContain('57%');
        expect(rows[0]).toContain('571 kcal');
        expect(rows[0]).toContain('target 700');
        expect(rows[1]).toContain('43%');
        expect(page.querySelector('.leftover')).toBeNull();
    });

    it('asks again when the people or meal change', async () => {
        await show(people);
        asked();
        page.querySelectorAll<HTMLInputElement>('.person input')[1].click();
        const meal = page.querySelector<HTMLSelectElement>('.meal')!;
        meal.value = 'lunch';
        meal.dispatchEvent(new Event('change'));
        await fixture.whenStable();
        expect(asked().request.params.toString()).toBe('member_ids=1&meal=lunch&day=2026-12-26');
    });

    it('can leave the diary out, for example when cooking for tomorrow', async () => {
        await show(people);
        asked();
        page.querySelector<HTMLInputElement>('.fit input')!.click();
        await fixture.whenStable();
        await answer({ portions: [portion('Anna', 50, 700)], leftover: null, cooked: null });
        page.querySelector<HTMLElement>('.ate-btn')!.click();
        const url = '/api/diary/1/2026-12-26/portion';
        expect(http.expectOne(url).request.body.fit).toBe(false);
    });

    it('starts without the diary when the recipe was written without it', async () => {
        await show(people, { startFit: false });
        expect(asked().request.params.has('day')).toBe(false);
    });

    it('explains how the diary changed a portion', async () => {
        const today = (target_kcal: number, eaten_kcal: number | null, left_kcal: number) =>
            ({ ...portion('Anna', 50, target_kcal), target_kcal, today: { eaten_kcal, left_kcal, usual_kcal: 700 } });
        await show(people);
        await answer({
            portions: [today(480, 1520, 480), today(700, null, 2000), today(350, 1900, 100), today(1050, 410, 1590)],
            leftover: null, cooked: null,
        });
        const notes = [...page.querySelectorAll('.today')].map(note => note.textContent?.replace(/\s+/g, ' ').trim());
        expect(notes[0]).toBe('Eaten 1520 kcal, 480 left. Usually 700.');
        expect(notes[1]).toBe('Nothing else in the diary today, so this is the usual portion.');
        expect(notes[2]).toContain('A small meal, though it goes over the daily calories.');
        expect(notes[3]).toContain('Is a meal missing from the diary?');
    });

    it('shows grams and leftovers', async () => {
        await show(people);
        await answer({
            portions: [portion('Anna', 40, 400, 640)],
            leftover: { percent: 60, calories: 600, grams: 960, portions: null }, cooked: null,
        });
        expect(page.querySelector('.portion')?.textContent).toContain('640 g');
        expect(page.querySelector('.leftover')?.textContent).toContain('960 g');
        expect(page.querySelector('.leftover')?.textContent).toContain('600 kcal');
    });

    describe('grams on the plate', () => {
        const url = '/api/recipes/favorites/7/cooked-weight';
        const anna = (grams: number | null, cooked: Portions['cooked']): Portions =>
            ({ cooked, portions: [portion('Anna', 35, 350, grams)], leftover: null });
        const text = (selector: string) => page.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();

        it('are marked as an estimate until the dish is weighed', async () => {
            await show(people);
            await answer(anna(340, { grams: 970, estimated: true }));
            expect(text('.share')).toBe('about 340 g (35%)');
            expect(text('.cooked')).toContain('The cooked dish: about 970 g');

            await click('.weigh-btn');
            const field = page.querySelector<HTMLInputElement>('.cooked-weight')!;
            expect(field.value).toBe('');
            field.value = '1000';
            await click('.save-weight');
            const request = http.expectOne({ method: 'PUT', url });
            expect(request.request.body).toEqual({ grams: 1000 });
            request.flush(makeFavorite());
            await fixture.whenStable();
            await answer(anna(350, { grams: 1000, estimated: false }));
            expect(text('.share')).toBe('350 g (35%)');
            expect(text('.cooked')).toContain('The cooked dish: 1,000 g');
            expect(page.querySelector('.cooked-weight')).toBeNull();
        });

        it('can be estimated for a recipe without a weight', async () => {
            await show(people);
            await answer(anna(null, null));
            expect(text('.share')).toBe('35%');
            await click('.estimate-btn');
            http.expectOne({ method: 'POST', url }).flush(makeFavorite());
            await fixture.whenStable();
            await answer(anna(340, { grams: 970, estimated: true }));
            expect(page.querySelector('.estimate-btn')).toBeNull();
        });

        it('starts the field with the last weighed number, and ignores nonsense', async () => {
            await show(people);
            await answer(anna(350, { grams: 1000, estimated: false }));
            await click('.weigh-btn');
            const field = page.querySelector<HTMLInputElement>('.cooked-weight')!;
            expect(field.value).toBe('1000');
            field.value = '0';
            await click('.save-weight');
            http.expectNone({ method: 'PUT' });
        });

        it('keep a portion in the diary marked after weighing', async () => {
            await show(people);
            await answer(anna(340, { grams: 970, estimated: true }));
            await click('.ate-btn');
            http.expectOne('/api/diary/1/2026-12-26/portion').flush(makeEntry());
            await fixture.whenStable();
            await click('.weigh-btn');
            page.querySelector<HTMLInputElement>('.cooked-weight')!.value = '1000';
            await click('.save-weight');
            http.expectOne({ method: 'PUT', url }).flush(makeFavorite());
            await fixture.whenStable();
            await answer(anna(350, { grams: 1000, estimated: false }));
            expect(page.querySelector<HTMLButtonElement>('.ate-btn')!.disabled).toBe(true);
        });
    });

    it('shows nothing when nobody is selected', async () => {
        await show(people.slice(0, 1));
        await answer({ portions: [portion('Anna', 100, 847)], leftover: null, cooked: null });
        page.querySelector<HTMLInputElement>('.person input')!.click();
        await fixture.whenStable();
        expect(page.querySelector('.portion')).toBeNull();
        expect(asked()).toBeUndefined();
    });

    const small: Portions = { portions: [portion('Anna', 40, 340), portion('Boris', 60, 507)], leftover: null, cooked: null };
    const preview: AdaptedPreview = {
        factor: 1.65, target_kcal: 1400, calories: 1398,
        ingredients: [
            { name: 'Salmon', before: '400 g', after: '660 g' },
            { name: 'Salt', before: 'to taste', after: 'to taste' },
        ],
    };
    const adaptedUrl = '/api/recipes/favorites/7/adapted?member_ids=1&member_ids=2&meal=dinner&day=2026-12-26';

    async function openPreview(changes: Partial<AdaptedPreview> = {}): Promise<void> {
        await show(people);
        await answer(small);
        page.querySelector<HTMLElement>('.adapt-btn')!.click();
        http.expectOne({ method: 'GET', url: adaptedUrl }).flush({ ...preview, ...changes });
        await fixture.whenStable();
    }

    it('previews the new amounts', async () => {
        await openPreview();
        const text = page.querySelector('.adapted')?.textContent;
        expect(text).toContain('847 kcal');
        expect(text).toContain('1398 kcal');
        expect(page.querySelector('.new-amount')?.textContent).toContain('660 g');
        expect(page.querySelector('.new-amount')?.textContent).toContain('400 g');
        expect(page.querySelector('.time-warning')).toBeNull();
    });

    it('warns when the dish changes a lot', async () => {
        await openPreview({ factor: 2.4 });
        expect(page.querySelector('.time-warning')).not.toBeNull();
    });

    it('saves the adapted recipe once', async () => {
        await openPreview();
        const saved: SavedRecipe[] = [];
        fixture.componentInstance.adapted.subscribe(recipe => saved.push(recipe));
        page.querySelector<HTMLElement>('.save-btn')!.click();
        page.querySelector<HTMLElement>('.save-btn')!.click();
        http.expectOne({ method: 'POST', url: adaptedUrl }).flush(makeFavorite({ id: 8 }));
        expect(saved.map(recipe => recipe.id)).toEqual([8]);
    });

    it('drops the preview when the meal changes', async () => {
        await openPreview();
        const meal = page.querySelector<HTMLSelectElement>('.meal')!;
        meal.value = 'lunch';
        meal.dispatchEvent(new Event('change'));
        await fixture.whenStable();
        expect(page.querySelector('.adapted')).toBeNull();
    });

    it('does not offer adapting when the dish already fits', async () => {
        await show(people);
        await answer({ portions: [portion('Anna', 50, 699), portion('Boris', 50, 699)], leftover: null, cooked: null });
        expect(page.querySelector('.adapt-btn')).toBeNull();
    });

    it('offers adapting when food is left over', async () => {
        await show(people);
        await answer({ portions: [portion('Anna', 50, 700)], leftover: { percent: 50, calories: 700, grams: null, portions: null }, cooked: null });
        expect(page.querySelector('.adapt-btn')).not.toBeNull();
    });

    it('recalculates when the recipe\'s calories change', async () => {
        await show(people);
        asked();
        fixture.componentRef.setInput('favorite', makeFavorite());
        await fixture.whenStable();
        expect(asked()).toBeDefined();
    });

    it('adds a portion to the diary once', async () => {
        await show(people);
        await answer({ portions: [portion('Anna', 50, 699)], leftover: null, cooked: null });
        page.querySelector<HTMLElement>('.ate-btn')!.click();
        const [request] = http.match(r => /^\/api\/diary\/1\/\d{4}-\d\d-\d\d\/portion$/.test(r.url));
        expect(request.request.body).toEqual({ recipe_id: 7, member_ids: [1, 2], meal: 'dinner', fit: true });
        request.flush(makeEntry());
        await fixture.whenStable();
        const button = page.querySelector<HTMLButtonElement>('.ate-btn')!;
        expect(button.disabled).toBe(true);
        expect(button.textContent).toContain('In the diary');
    });

    describe('counting portions', () => {
        const batch = (changes = {}) => makeFavorite({ recipe_data: { ...makeRecipe(), servings: 10, ...changes } });
        const shared: Portions = {
            cooked: { grams: 1700, estimated: true },
            portions: [portion('Anna', 10, 85, 170), { ...portion('Boris', 10, 85), member_id: 2 }],
            leftover: { percent: 80, calories: 678, grams: null, portions: 8 },
        };
        const counts = () => [...page.querySelectorAll('.count')].map(count => count.textContent?.trim());

        async function press(selector: string, index: number): Promise<void> {
            page.querySelectorAll<HTMLElement>(selector)[index].click();
            await fixture.whenStable();
        }

        it('is the default for a dish that feeds more than the household', async () => {
            await show(people, { favorite: batch() });
            expect(asked().request.params.toString())
                .toBe('member_ids=1&member_ids=2&meal=dinner&day=2026-12-26&counts=1&counts=1');
        });

        it('is not the default for a dinner made for the household', async () => {
            await show(people, { favorite: batch({ servings: 2 }) });
            expect(asked().request.params.has('counts')).toBe(false);
            expect(page.querySelectorAll('.sharing input').length).toBe(2);
        });

        it('is not possible when the recipe does not say how many it makes', async () => {
            await show(people);
            expect(page.querySelector('.sharing')).toBeNull();
        });

        it('shows one portion, each number and what is left', async () => {
            await show(people, { favorite: batch() });
            await answer(shared);
            expect(page.querySelector('.makes')?.textContent).toContain('10');
            expect(page.querySelector('.makes')?.textContent).toContain('85 kcal');
            expect(counts()).toEqual(['1', '1']);
            expect(page.querySelector('.portion-grams')?.textContent).toContain('about 170 g');
            expect(page.querySelector('.leftover')?.textContent).toContain('8');
            expect(page.querySelector('.adapt-btn')).toBeNull();
            expect(page.querySelector('.fit')).toBeNull();
        });

        it('changes a number, counts again and remembers it', async () => {
            const favorite = batch();
            await show(people, { favorite });
            await answer(shared);
            // Two quick taps, before the page is drawn again.
            page.querySelectorAll<HTMLElement>('.more')[0].click();
            await press('.more', 0);
            expect(asked().request.params.getAll('counts')).toEqual(['2', '1']);
            const url = '/api/recipes/favorites/7/eaten-portions';
            http.expectOne({ method: 'PUT', url }).flush(favorite);
            // The second change waits for the first, so the last number wins.
            expect(http.expectOne({ method: 'PUT', url }).request.body).toEqual({ 1: 2, 2: 1 });
            expect(favorite.recipe_data.eaten_portions).toEqual({ 1: 2, 2: 1 });
        });

        it('starts with the numbers from last time', async () => {
            await show(people, { favorite: batch({ servings: 2, eaten_portions: { 1: 1.5, 2: 0.5 } }) });
            const request = asked();
            expect(request.request.params.getAll('counts')).toEqual(['1.5', '0.5']);
            request.flush(shared);
            await fixture.whenStable();
            // Nothing is left, so nobody can take more.
            expect(page.querySelector<HTMLButtonElement>('.more')!.disabled).toBe(true);
            expect(page.querySelectorAll<HTMLButtonElement>('.less')[1].disabled).toBe(true);
        });

        it('adds the counted portions to the diary', async () => {
            await show(people, { favorite: batch({ eaten_portions: { 1: 2, 2: 1 } }) });
            await answer(shared);
            await press('.ate-btn', 0);
            const request = http.expectOne('/api/diary/1/2026-12-26/portion');
            expect(request.request.body).toEqual({
                recipe_id: 7, member_ids: [1, 2], meal: 'dinner', fit: true, count: 2,
            });
        });

        it('still fits a dinner made for the family, though its portions were counted in the diary', async () => {
            await show(people, { favorite: batch({ servings: 2, adapted: 'dinner', eaten_portions: { 1: 1 } }) });
            expect(page.querySelectorAll<HTMLInputElement>('.sharing input')[1].checked).toBe(true);
        });

        it('can fit the dish to the calories instead', async () => {
            await show(people, { favorite: batch() });
            await answer(shared);
            await press('.sharing input', 1);
            expect(asked().request.params.has('counts')).toBe(false);
            expect(page.querySelector('.fit')).not.toBeNull();
        });
    });
});
