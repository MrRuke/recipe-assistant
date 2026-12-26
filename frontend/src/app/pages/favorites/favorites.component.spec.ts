import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ToastService } from '../../services/toast.service';
import { makeFavorite, makeMember, makeNutrition, makeOwnRecipe } from '../../testing';
import { FavoritesComponent } from './favorites.component';

describe('FavoritesComponent', () => {
    const url = '/api/recipes/favorites';
    const failure = { status: 500, statusText: 'Error' };
    const favorite = makeFavorite({ nutrition: null });

    let fixture: ComponentFixture<FavoritesComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        http = TestBed.inject(HttpTestingController);
        fixture = TestBed.createComponent(FavoritesComponent);
        page = fixture.nativeElement;
        fixture.detectChanges();
    });

    async function click(selector: string): Promise<void> {
        page.querySelector<HTMLElement>(selector)!.click();
        await fixture.whenStable();
    }

    it('lists favorites without showing a toast', () => {
        http.expectOne(url).flush({ favorites: [favorite] });
        expect(page.querySelector('.fav-card h3')?.textContent).toBe('Salmon soup');
        expect(toasts).toEqual([]);
    });

    it('marks own recipes and shows unknown calories', () => {
        http.expectOne(url).flush({ favorites: [{ ...favorite, recipe_data: makeOwnRecipe() }, favorite] });
        const cards = [...page.querySelectorAll('.fav-card')].map(card => card.textContent);
        expect(cards[0]).toContain('Ours');
        expect(cards[0]).toContain('Calories not calculated yet');
        expect(cards[1]).not.toContain('Ours');
        expect(cards[1]).toContain('341 kcal (AI estimate)');
    });

    it('shows calculated calories in the list', () => {
        http.expectOne(url).flush({ favorites: [makeFavorite()] });
        const card = page.querySelector('.fav-card')?.textContent;
        expect(card).toContain('847 kcal in the whole dish');
        expect(card).not.toContain('341');
    });

    it('updates the open recipe and the list after calculating', async () => {
        http.expectOne(url).flush({ favorites: [favorite] });
        await click('.view-btn');
        await click('.calculate-btn');
        http.expectOne(`${url}/7/nutrition`).flush({ ...favorite, nutrition: makeNutrition() });
        await fixture.whenStable();
        expect(page.querySelector('app-card')?.textContent).toContain('847 kcal');

        await click('.back-btn');
        expect(page.querySelector('.fav-card')?.textContent).toContain('847 kcal');
    });

    it('opens an adapted recipe and keeps the original in the list', async () => {
        http.expectOne(url).flush({ favorites: [makeFavorite()] });
        await click('.view-btn');
        http.expectOne('/api/household/members').flush({ members: [makeMember(1, 'Anna')] });
        await fixture.whenStable();
        http.expectOne(r => r.url.endsWith('/7/portions')).flush({
            portions: [], leftover: { percent: 50, calories: 400, grams: null }, cooked: null,
        });
        await fixture.whenStable();
        await click('.adapt-btn');
        http.expectOne(r => r.url.endsWith('/7/adapted')).flush({
            factor: 0.5, target_kcal: 420, calories: 421, ingredients: [],
        });
        await fixture.whenStable();
        await click('.save-btn');
        const recipe_data = { ...makeFavorite().recipe_data, title: 'Smaller soup', adapted: 'dinner' as const };
        http.expectOne(r => r.method === 'POST' && r.url.endsWith('/7/adapted'))
            .flush(makeFavorite({ id: 8, recipe_data }));
        await fixture.whenStable();

        expect(page.querySelector('app-card h2')?.textContent).toBe('Smaller soup');
        expect(toasts).toEqual(['Saved as a new recipe. The original is unchanged.']);
        await click('.back-btn');
        expect([...page.querySelectorAll('.fav-card h3')].map(h => h.textContent)).toEqual(['Smaller soup', 'Salmon soup']);
        expect(page.querySelector('.fav-card')?.textContent).toContain('Adapted: dinner');
    });

    it('links to writing and editing', async () => {
        http.expectOne(url).flush({ favorites: [favorite] });
        const links = () => [...page.querySelectorAll('a')].map(a => a.getAttribute('href'));
        expect(links()).toEqual(['/usual-meals', '/products', '/recipes/new', '/recipes/7/edit']);

        await click('.view-btn');
        expect(links()).toEqual(['/recipes/7/edit']);
    });

    it('reports a failed load', () => {
        http.expectOne(url).flush('', failure);
        expect(toasts).toEqual(['Could not load your recipes']);
    });

    it('deletes a favorite after confirmation', async () => {
        http.expectOne(url).flush({ favorites: [favorite] });
        await click('.delete-btn');
        await click('.confirm-btn');
        http.expectOne({ method: 'DELETE', url: `${url}/7` }).flush({});
        http.expectOne(url).flush({ favorites: [] });

        expect(page.querySelector('.fav-card')).toBeNull();
        expect(page.querySelector('.modal-overlay')).toBeNull();
        expect(toasts).toEqual(['Recipe removed']);
    });

    it('keeps the favorite and reports a failed delete', async () => {
        http.expectOne(url).flush({ favorites: [favorite] });
        await click('.delete-btn');
        await click('.confirm-btn');
        http.expectOne({ method: 'DELETE', url: `${url}/7` }).flush('', failure);

        expect(page.querySelector('.fav-card')).not.toBeNull();
        expect(toasts).toEqual(['Could not remove the recipe']);
    });
});
