import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { SavedRecipe } from './api/models/all.i';
import { App } from './app';
import { routes } from './routes';
import { LanguageService } from './services/language.service';
import { makeChoices, makeDay, makeEntry, makeFavorite, makeMember, makeNutrition, makeProduct, makeSnacks, makeUsualMeal, makeWeightLog } from './testing';

/** Every screen must be fully Russian; only names from the test data may stay in Latin letters. */
describe('Russian interface', () => {
    afterEach(() => localStorage.clear());

    const data = /Culina|USDA|EN|RU|Fish, salmon, Atlantic, farmed, raw|2 cloves|Anna|Salmon soup|manage_users\.py add/g;

    const portions = {
        cooked: { grams: 700, estimated: true },
        portions: [{
            member_id: 1, name: 'Anna', target_kcal: 700, percent: 50, grams: 300,
            today: { eaten_kcal: 1900, left_kcal: 100, usual_kcal: 700 },
            macros: { calories: 423, protein_g: 41, fat_g: 27, carbs_g: 2 },
        }],
        leftover: { percent: 50, calories: 424, grams: 300 },
    };

    function favorite(): SavedRecipe {
        const nutrition = makeNutrition();
        nutrition.items.forEach(item => item.name = 'Еда');
        const recipe = {
            ...makeFavorite().recipe_data, title: 'Суп', description: 'Суп', source: 'own' as const, adapted: 'dinner' as const, servings: 2,
            ingredients: [{ name: 'Еда', amount: '1' }], steps: ['Добавить 5 г'], substitutions: ['Нет'], notes: 'Нет',
        };
        return makeFavorite({ recipe_data: recipe, nutrition });
    }

    async function open(url: string, clicks: string[] = [], counted = true, refused = ''): Promise<string[]> {
        TestBed.configureTestingModule({
            providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
        });
        const http = TestBed.inject(HttpTestingController);
        TestBed.inject(LanguageService).setLanguage('ru');
        const fixture = TestBed.createComponent(App);
        const page: HTMLElement = fixture.nativeElement;
        const answer = async () => {
            await new Promise(done => setTimeout(done));
            http.match('/api/auth/me').forEach(r => refused
                ? r.flush({ detail: refused }, { status: 401, statusText: 'Unauthorized' })
                : r.flush({ name: 'Anna' }));
            http.match('/api/recipes/favorites').forEach(r => r.flush({ favorites: [favorite()] }));
            http.match('/api/recipes/generate').forEach(r => r.flush({
                recipe_data: favorite().recipe_data, nutrition: counted ? favorite().nutrition : null, portions: counted ? portions : null,
            }));
            http.match('/api/diary/read').forEach(r => r.flush({ title: 'Обед', items: favorite().nutrition!.items.slice(0, 2) }));
            http.match('/api/shopping').forEach(r => r.flush({ items: [{ id: 1, name: 'Еда', amount: '5 г', ticked: true }] }));
            http.match('/api/products').forEach(r => r.flush({ products: [makeProduct({ name: 'Сыр', words: ['сыр'] })] }));
            http.match('/api/snacks').forEach(r => r.flush({ snacks: makeSnacks().map(snack => ({ ...snack, name: 'Еда' })) }));
            const usual = makeUsualMeal({ title: 'Еда' });
            usual.recipe!.title = usual.items[0].name = 'Еда';
            http.match('/api/usual-meals').forEach(r => r.flush({ usual_meals: [usual] }));
            const choices = { ...makeChoices(), usual: [usual] };
            [...choices.recipes, ...choices.meals].forEach(choice => choice.title = 'Еда');
            http.match('/api/diary/1/choices').forEach(r => r.flush(choices));
            http.match(r => /^\/api\/diary\/1\//.test(r.url)).forEach(r => r.flush(makeDay({
                entries: [makeEntry({ title: 'Обед', items: favorite().nutrition!.items.slice(0, 2) })],
            })));
            const log = makeWeightLog();
            Object.assign(log.advice, { too_fast: true, see_doctor: true, diary_days: 5 });
            http.match(r => r.url === '/api/weight/1').forEach(r => r.flush(log));
            http.match('/api/recipes/save').forEach(r => r.flush(favorite()));
            http.match('/api/household/members').forEach(r => r.flush({ members: [
                makeMember(1, 'Anna'), { ...makeMember(2, 'Anna'), own_daily_kcal: null, adjustment_kcal: -150 },
            ] }));
            http.match(r => r.url.endsWith('/portions')).forEach(r => r.flush(portions));
            http.match(r => r.url.endsWith('/adapted')).forEach(r => r.flush({
                factor: 3, target_kcal: 700, calories: 700, ingredients: [{ name: 'Еда', before: '1 г', after: '3 г' }],
            }));
            await fixture.whenStable();
        };
        await TestBed.inject(Router).navigateByUrl(url);
        await answer();
        await answer();
        await answer(); // the diary asks for its day only after the people
        await answer(); // and for the snacks only after the day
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
        ['weighing the dish', '/favorites', ['.view-btn', '.weigh-btn']],
        ['recipe with counted portions', '/favorites', ['.view-btn', '.sharing input']],
        ['new recipe', '/recipes/new', []],
        ['edit recipe', '/recipes/7/edit', []],
        ['shopping list', '/shopping', []],
        ['ingredients to buy', '/favorites', ['.view-btn', '.to-shopping-btn']],
        ['people', '/people', []],
        ['new person', '/people', ['.add-person']],
        ['person with own number', '/people', ['.edit-person']],
        ['changing the password', '/people', ['.change-password']],
        ['products', '/products', []],
        ['new product', '/products', ['.add-product']],
        ['usual meals', '/usual-meals', []],
        ['new usual meal', '/usual-meals', ['.add-usual']],
        ['usual meal to change', '/usual-meals', ['.edit-usual']],
        ['a usual meal for the diary', '/diary', ['.pick-btn', '.usual .choice']],
        ['diary', '/diary', []],
        ['a snack to change', '/diary', ['.edit-snack']],
        ['a dish for the diary', '/diary', ['.pick-btn', '.recipes .choice']],
        ['a dish without portions', '/diary', ['.pick-btn', '.recipes li:nth-child(2) .choice']],
        ['a dish without calories', '/diary', ['.pick-btn', '.recipes li:nth-child(3) .choice']],
        ['an earlier meal', '/diary', ['.pick-btn', '.meals .choice']],
        ['diary entry', '/diary', ['.edit-entry', '.change-food']],
        ['new recipe with portions', '/', ['.idea', '.search-box button']],
        ['new recipe after saving', '/', ['.idea', '.search-box button', '.save-btn']],
    ];
    for (const [name, url, clicks] of screens) {
        it(`translates: ${name}`, async () => {
            expect(await open(url, clicks)).toEqual([]);
        });
    }

    for (const reason of ['Log in first', 'No accounts yet']) {
        it(`translates: ${reason}`, async () => {
            expect(await open('/', [], true, reason)).toEqual([]);
        });
    }

    it('translates: new recipe without calories', async () => {
        expect(await open('/', ['.idea', '.search-box button'], false)).toEqual([]);
    });
});
