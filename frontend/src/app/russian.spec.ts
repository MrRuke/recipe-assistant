import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { SavedRecipe } from './api/models/all.i';
import { App } from './app';
import { routes } from './routes';
import { LanguageService } from './services/language.service';
import { makeFavorite, makeMember, makeNutrition } from './testing';

/** Every screen must be fully Russian; only names from the test data may stay in Latin letters. */
describe('Russian interface', () => {
    afterEach(() => localStorage.clear());

    const data = /AI Recipe Assistant|USDA|EN|RU|Fish, salmon, Atlantic, farmed, raw|2 cloves|Anna|Salmon soup/g;

    function favorite(): SavedRecipe {
        const nutrition = makeNutrition();
        nutrition.items.forEach(item => item.name = 'Еда');
        const recipe = {
            ...makeFavorite().recipe_data, title: 'Суп', description: 'Суп', source: 'own' as const, adapted: 'dinner' as const, servings: 2,
            ingredients: [{ name: 'Еда', amount: '1' }], steps: ['Добавить 5 г'], substitutions: ['Нет'], notes: 'Нет',
        };
        return makeFavorite({ recipe_data: recipe, nutrition });
    }

    async function open(url: string, clicks: string[] = []): Promise<string[]> {
        TestBed.configureTestingModule({
            providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
        });
        const http = TestBed.inject(HttpTestingController);
        TestBed.inject(LanguageService).setLanguage('ru');
        const fixture = TestBed.createComponent(App);
        const page: HTMLElement = fixture.nativeElement;
        const answer = async () => {
            await new Promise(done => setTimeout(done));
            http.match('/api/recipes/favorites').forEach(r => r.flush({ favorites: [favorite()] }));
            http.match('/api/recipes/catalog').forEach(r => r.flush({ catalog: [{ groupName: 'Супы', values: [] }] }));
            http.match('/api/household/members').forEach(r => r.flush({ members: [makeMember(1, 'Anna')] }));
            http.match(r => r.url.endsWith('/portions')).forEach(r => r.flush({
                portions: [{
                    member_id: 1, name: 'Anna', target_kcal: 700, percent: 50, grams: 300,
                    macros: { calories: 423, protein_g: 41, fat_g: 27, carbs_g: 2 },
                }],
                leftover: { percent: 50, calories: 424, grams: 300 },
            }));
            http.match(r => r.url.endsWith('/adapted')).forEach(r => r.flush({
                factor: 3, target_kcal: 700, calories: 700, ingredients: [{ name: 'Еда', before: '1 г', after: '3 г' }],
            }));
            await fixture.whenStable();
        };
        await TestBed.inject(Router).navigateByUrl(url);
        await answer();
        for (const selector of clicks) {
            page.querySelector<HTMLElement>(selector)!.click();
            await answer();
            await answer();
        }
        const attributes = ['placeholder', 'aria-label'];
        const texts = [page.textContent ?? ''];
        page.querySelectorAll('*').forEach(element =>
            attributes.forEach(name => texts.push(element.getAttribute(name) ?? '')));
        return texts.join('\n').replace(data, '').match(/[A-Za-z]{2,}.*|\d ?g\b/g) ?? [];
    }

    const screens: [string, string, string[]][] = [
        ['create', '/', []],
        ['my recipes', '/favorites', []],
        ['delete question', '/favorites', ['.delete-btn']],
        ['recipe with portions', '/favorites', ['.view-btn', '.change-food', '.adapt-btn']],
        ['new recipe', '/recipes/new', []],
        ['edit recipe', '/recipes/7/edit', []],
        ['people', '/people', []],
        ['new person', '/people', ['.add-person']],
        ['person with own number', '/people', ['.edit-person']],
        ['catalog', '/catalog', []],
    ];
    for (const [name, url, clicks] of screens) {
        it(`translates: ${name}`, async () => {
            expect(await open(url, clicks)).toEqual([]);
        });
    }
});
