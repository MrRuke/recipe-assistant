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

    function portion(name: string, percent: number, calories: number, grams: number | null = null): Portion {
        return {
            member_id: 1, name, target_kcal: 700, percent, grams,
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

    async function answer(portions: Portions): Promise<void> {
        asked().flush(portions);
        await fixture.whenStable();
    }

    it('starts with the people and meal it is given', async () => {
        await show(people, { eaters: [2], startMeal: 'lunch' });
        expect(asked().request.params.toString()).toBe('member_ids=2&meal=lunch');
    });

    it('starts with the meal the recipe was adapted to', async () => {
        const recipe = { ...makeRecipe(), adapted: 'breakfast' as const };
        await show(people, { favorite: makeFavorite({ recipe_data: recipe }) });
        expect(asked().request.params.toString()).toBe('member_ids=1&member_ids=2&meal=breakfast');
    });

    it('invites to add people when there are none', async () => {
        await show([]);
        expect(page.querySelector('a')?.getAttribute('href')).toBe('/people');
        expect(asked()).toBeUndefined();
    });

    it('shares dinner between everyone at first', async () => {
        await show(people);
        const request = asked();
        expect(request.request.params.toString()).toBe('member_ids=1&member_ids=2&meal=dinner');
        request.flush({ portions: [portion('Anna', 57, 571), portion('Boris', 43, 429)], leftover: null });
        await fixture.whenStable();

        const rows = [...page.querySelectorAll('.portion')].map(row => row.textContent);
        expect(rows[0]).toContain('Anna');
        expect(rows[0]).toContain('57%');
        expect(rows[0]).toContain('571 kcal');
        expect(rows[0]).toContain('target 700');
        expect(rows[1]).toContain('43%');
        expect(page.querySelector('.leftover')).toBeNull();
    });

    it('asks again when the people, meal or weight change', async () => {
        await show(people);
        asked();
        page.querySelectorAll<HTMLInputElement>('.person input')[1].click();
        const meal = page.querySelector<HTMLSelectElement>('.meal')!;
        meal.value = 'lunch';
        meal.dispatchEvent(new Event('change'));
        const weight = page.querySelector<HTMLInputElement>('.cooked-weight')!;
        weight.value = '1600';
        weight.dispatchEvent(new Event('input'));
        await fixture.whenStable();
        expect(asked().request.params.toString()).toBe('member_ids=1&meal=lunch&cooked_weight_g=1600');
    });

    it('shows grams and leftovers', async () => {
        await show(people);
        await answer({
            portions: [portion('Anna', 40, 400, 640)],
            leftover: { percent: 60, calories: 600, grams: 960 },
        });
        expect(page.querySelector('.portion')?.textContent).toContain('640 g');
        expect(page.querySelector('.leftover')?.textContent).toContain('960 g');
        expect(page.querySelector('.leftover')?.textContent).toContain('600 kcal');
    });

    it('shows nothing when nobody is selected', async () => {
        await show(people.slice(0, 1));
        await answer({ portions: [portion('Anna', 100, 847)], leftover: null });
        page.querySelector<HTMLInputElement>('.person input')!.click();
        await fixture.whenStable();
        expect(page.querySelector('.portion')).toBeNull();
        expect(asked()).toBeUndefined();
    });

    const small: Portions = { portions: [portion('Anna', 40, 340), portion('Boris', 60, 507)], leftover: null };
    const preview: AdaptedPreview = {
        factor: 1.65, target_kcal: 1400, calories: 1398,
        ingredients: [
            { name: 'Salmon', before: '400 g', after: '660 g' },
            { name: 'Salt', before: 'to taste', after: 'to taste' },
        ],
    };
    const adaptedUrl = '/api/recipes/favorites/7/adapted?member_ids=1&member_ids=2&meal=dinner';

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
        await answer({ portions: [portion('Anna', 50, 699), portion('Boris', 50, 699)], leftover: null });
        expect(page.querySelector('.adapt-btn')).toBeNull();
    });

    it('offers adapting when food is left over', async () => {
        await show(people);
        await answer({ portions: [portion('Anna', 50, 700)], leftover: { percent: 50, calories: 700, grams: null } });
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
        await answer({ portions: [portion('Anna', 50, 699)], leftover: null });
        page.querySelector<HTMLElement>('.ate-btn')!.click();
        const [request] = http.match(r => /^\/api\/diary\/1\/\d{4}-\d\d-\d\d\/portion$/.test(r.url));
        expect(request.request.body).toEqual({ recipe_id: 7, member_ids: [1, 2], meal: 'dinner' });
        request.flush(makeEntry());
        await fixture.whenStable();
        const button = page.querySelector<HTMLButtonElement>('.ate-btn')!;
        expect(button.disabled).toBe(true);
        expect(button.textContent).toContain('In the diary');
    });
});
