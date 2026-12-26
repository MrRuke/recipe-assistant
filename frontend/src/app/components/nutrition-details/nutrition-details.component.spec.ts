import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SavedRecipe } from '../../api/models/all.i';
import { ToastService } from '../../services/toast.service';
import { makeFavorite } from '../../testing';
import { NutritionDetailsComponent } from './nutrition-details.component';

describe('NutritionDetailsComponent', () => {
    const url = '/api/recipes/favorites/7';
    let fixture: ComponentFixture<NutritionDetailsComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let changes: SavedRecipe[];
    let toasts: string[];

    async function show(favorite: SavedRecipe): Promise<void> {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        http = TestBed.inject(HttpTestingController);
        toasts = [];
        changes = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(NutritionDetailsComponent);
        fixture.componentRef.setInput('favorite', favorite);
        fixture.componentInstance.changed.subscribe(changed => changes.push(changed));
        page = fixture.nativeElement;
        await fixture.whenStable();
    }

    async function click(selector: string, index = 0): Promise<void> {
        page.querySelectorAll<HTMLElement>(selector)[index].click();
        await fixture.whenStable();
    }

    async function enter(selector: string, value: string, index = 0): Promise<void> {
        const input = page.querySelectorAll<HTMLInputElement>(selector)[index];
        input.value = value;
        input.dispatchEvent(new Event('input'));
        input.dispatchEvent(new Event('change'));
        await fixture.whenStable();
    }

    it('calculates on request', async () => {
        await show(makeFavorite({ nutrition: null }));
        await click('.calculate-btn');
        const answer = makeFavorite();
        http.expectOne({ method: 'POST', url: `${url}/nutrition` }).flush(answer);
        expect(changes).toEqual([answer]);
    });

    it('reports a failed calculation and allows another try', async () => {
        await show(makeFavorite({ nutrition: null }));
        await click('.calculate-btn');
        http.expectOne(`${url}/nutrition`).flush('', { status: 500, statusText: 'Error' });
        await fixture.whenStable();
        expect(toasts).toEqual(['Could not calculate the calories. Try again in a moment.']);
        expect(page.querySelector<HTMLButtonElement>('.calculate-btn')!.disabled).toBe(false);
    });

    it('says where every number comes from', async () => {
        await show(makeFavorite());
        const rows = [...page.querySelectorAll('.item')].map(row => row.textContent);
        expect(rows[0]).toContain('832 kcal');
        expect(rows[0]).toContain('USDA: Fish, salmon, Atlantic, farmed, raw');
        expect(rows[0]).not.toContain('estimate');
        expect(rows[1]).toContain('"2 cloves" is an estimate');
        expect(rows[1]).toContain('Values estimated by AI');
        expect(rows[2]).toContain('No amount given, not counted');
    });

    it('corrects grams', async () => {
        await show(makeFavorite());
        await enter('.grams', '12', 1);
        const request = http.expectOne({ method: 'PUT', url: `${url}/grams` });
        expect(request.request.body).toEqual({ index: 1, name: 'Garlic', grams: 12 });
        request.flush(makeFavorite());
        expect(changes.length).toBe(1);
    });

    it('looks up a food that a new amount made necessary', async () => {
        await show(makeFavorite());
        await enter('.grams', '200', 2);
        http.expectOne(`${url}/grams`).flush(makeFavorite({ nutrition: null }));
        http.expectOne({ method: 'POST', url: `${url}/nutrition` }).flush(makeFavorite());
        expect(changes.at(-1)?.nutrition).not.toBeNull();
    });

    it('replaces a food with another USDA entry', async () => {
        await show(makeFavorite());
        await click('.change-food');
        await enter('.food-search', 'salmon wild');
        await click('.search-btn');
        http.expectOne('/api/foods/usda?q=salmon%20wild').flush({
            foods: [{ id: 5, name: 'Fish, salmon, wild, raw', kcal: 142, protein_g: 20, fat_g: 6, carbs_g: 0 }],
        });
        await fixture.whenStable();
        expect(page.querySelector('.found')?.textContent).toContain('142 kcal');

        await click('.found');
        const request = http.expectOne({ method: 'PUT', url: '/api/foods' });
        expect(request.request.body).toEqual({ name: 'Salmon', usda_id: 5 });
        request.flush({});
        http.expectOne(`${url}/nutrition`).flush(makeFavorite());
        await fixture.whenStable();
        expect(page.querySelector('.food-search')).toBeNull();
    });

    it('takes values from the package', async () => {
        await show(makeFavorite());
        await click('.change-food', 1);
        for (const [index, value] of ['150', '6', '0.5', '30'].entries()) {
            await enter('.package input', value, index);
        }
        await click('.save-food');
        const request = http.expectOne({ method: 'PUT', url: '/api/foods' });
        expect(request.request.body).toEqual({ name: 'Garlic', kcal: 150, protein_g: 6, fat_g: 0.5, carbs_g: 30 });
    });
});
