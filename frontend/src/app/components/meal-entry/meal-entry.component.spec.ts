import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DiaryEntry, DiaryMeal } from '../../api/models/diary.i';
import { PhotoService } from '../../services/photo.service';
import { ToastService } from '../../services/toast.service';
import { makeEntry } from '../../testing';
import { MealEntryComponent } from './meal-entry.component';

describe('MealEntryComponent', () => {
    let fixture: ComponentFixture<MealEntryComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];
    let saved: DiaryMeal[];
    const shrink = vi.fn();

    async function show(entry: DiaryEntry | null = null): Promise<void> {
        shrink.mockReset().mockResolvedValue('/9j/abc');
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting(), { provide: PhotoService, useValue: { shrink } }],
        });
        http = TestBed.inject(HttpTestingController);
        toasts = [];
        saved = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(MealEntryComponent);
        fixture.componentRef.setInput('entry', entry);
        fixture.componentInstance.save.subscribe(meal => saved.push(meal));
        page = fixture.nativeElement;
        await fixture.whenStable();
    }

    async function click(selector: string, index = 0): Promise<void> {
        page.querySelectorAll<HTMLElement>(selector)[index].click();
        await fixture.whenStable();
    }

    async function enter(selector: string, value: string): Promise<void> {
        const field = page.querySelector<HTMLInputElement>(selector)!;
        field.value = value;
        field.dispatchEvent(new Event('input'));
        field.dispatchEvent(new Event('change'));
        await fixture.whenStable();
    }

    async function addPhoto(): Promise<void> {
        const field = page.querySelector<HTMLInputElement>('input[type=file]')!;
        Object.defineProperty(field, 'files', { value: [new File(['x'], 'lunch.jpg')], configurable: true });
        field.dispatchEvent(new Event('change'));
        await new Promise(done => setTimeout(done));
        await fixture.whenStable();
    }

    async function read(items = makeEntry().items): Promise<void> {
        await enter('textarea', 'fish');
        await click('.read-btn');
        http.expectOne('/api/diary/read').flush({ title: 'Fish', items });
        await fixture.whenStable();
    }

    const total = () => page.querySelector('.total')?.textContent;

    it('needs words or a photo', async () => {
        await show();
        expect(page.querySelector<HTMLButtonElement>('.read-btn')!.disabled).toBe(true);
        expect(page.querySelector('.draft')).toBeNull();
    });

    it('shows what was read and adds nothing by itself', async () => {
        await show();
        await enter('textarea', 'fish');
        await click('.read-btn');
        const request = http.expectOne('/api/diary/read');
        expect(request.request.body).toEqual({ text: 'fish', photo: null, language: 'en' });
        request.flush({ title: 'Fish', items: makeEntry().items });
        await fixture.whenStable();

        expect(page.querySelectorAll('.food').length).toBe(2);
        expect(total()).toContain('847 kcal');
        expect(page.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('');
        expect(saved).toEqual([]);
    });

    it('sends the shrunk photo and forgets it afterwards', async () => {
        await show();
        await addPhoto();
        expect(page.querySelector<HTMLImageElement>('.photo img')!.src).toBe('data:image/jpeg;base64,/9j/abc');
        await click('.read-btn');
        const request = http.expectOne('/api/diary/read');
        expect(request.request.body.photo).toBe('/9j/abc');
        request.flush({ title: 'Fish', items: makeEntry().items });
        await fixture.whenStable();
        expect(page.querySelector('.photo')).toBeNull();
    });

    it('reports a picture it cannot open', async () => {
        await show();
        shrink.mockRejectedValue(new Error('format'));
        await addPhoto();
        expect(toasts).toEqual(['Could not open this photo. Try a JPEG or PNG.']);
    });

    it('keeps the words when reading fails', async () => {
        await show();
        await enter('textarea', 'fish');
        await click('.read-btn');
        http.expectOne('/api/diary/read').flush('', { status: 500, statusText: 'Error' });
        await fixture.whenStable();
        expect(toasts).toEqual(['Could not read the meal. Try again in a moment.']);
        expect(page.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('fish');
    });

    it('says when there is no food', async () => {
        await show();
        await read([]);
        expect(toasts).toEqual(['No food was found. Try describing it in other words.']);
        expect(page.querySelector('.draft')).toBeNull();
    });

    it('adds more foods to the same meal', async () => {
        await show();
        await read();
        await read(makeEntry().items.slice(0, 1));
        expect(page.querySelectorAll('.food').length).toBe(3);
        expect(total()).toContain('1679 kcal');
    });

    it('recounts changed grams and removed foods', async () => {
        await show();
        await read();
        await enter('.grams', '100');
        expect(total()).toContain('223 kcal');
        await click('.remove-food', 1);
        expect(total()).toContain('208 kcal');
        await enter('.grams', '');
        expect(page.querySelector<HTMLInputElement>('.grams')!.value).toBe('100');
    });

    it('recounts a corrected food', async () => {
        await show();
        await read();
        await click('.change-food');
        await enter('.food-search', 'wild');
        await click('.search-btn');
        http.expectOne('/api/foods/usda?q=wild').flush({
            foods: [{ id: 5, name: 'Wild', kcal: 142, protein_g: 20, fat_g: 6, carbs_g: 0 }],
        });
        await fixture.whenStable();
        await click('.found');
        http.expectOne({ method: 'PUT', url: '/api/foods' })
            .flush({ ...makeEntry().items[0].food, kcal: 142, source: 'own' });
        await fixture.whenStable();
        expect(total()).toContain('583 kcal');
        expect(page.querySelector('.food-search')).toBeNull();
    });

    it('hands over the checked meal', async () => {
        await show();
        await read();
        await enter('.meal', 'breakfast');
        await enter('.grams', '100');
        await click('.save-btn');
        expect(saved).toEqual([{
            meal: 'breakfast', title: 'Fish', items: [
                { name: 'Salmon', grams: 100, grams_source: 'own' },
                { name: 'Garlic', grams: 10, grams_source: 'ai' },
            ],
        }]);
    });

    it('keeps calories written for this meal until the food is replaced', async () => {
        const values = { kcal: 250, protein_g: 11, fat_g: 10, carbs_g: 30 };
        const [fish] = makeEntry().items;
        await show();
        await read([{ ...fish, food: { ...fish.food!, ...values, source: 'own' }, values }]);
        await click('.save-btn');
        expect(saved[0].items).toEqual([{ name: 'Salmon', grams: 400, grams_source: 'amount', values }]);

        await click('.change-food');
        await enter('.food-search', 'salmon');
        await click('.search-btn');
        http.expectOne(r => r.url === '/api/foods/usda').flush({ foods: [{ id: 5, name: 'Fish', ...values }] });
        await fixture.whenStable();
        await click('.found');
        http.expectOne({ method: 'PUT', url: '/api/foods' }).flush({ ...fish.food, source: 'own' });
        await fixture.whenStable();
        await click('.save-btn');
        expect(saved[1].items).toEqual([{ name: 'Salmon', grams: 400, grams_source: 'amount' }]);
    });

    it('names our product and a label as the source', async () => {
        const [fish, garlic] = makeEntry().items;
        await show();
        await read([
            { ...fish, food: { ...fish.food!, name: 'Lidl salmon', source: 'product' } },
            { ...garlic, food: { ...garlic.food!, source: 'label' } },
        ]);
        const rows = [...page.querySelectorAll('.food')].map(row => row.textContent);
        expect(rows[0]).toContain('Our product: Lidl salmon');
        expect(rows[1]).toContain('From the label you wrote');
    });

    it('opens a saved meal for changes', async () => {
        await show(makeEntry({ meal: 'dinner' }));
        expect(page.querySelectorAll('.food').length).toBe(2);
        expect(page.querySelector<HTMLSelectElement>('.meal')!.value).toBe('dinner');
        expect(page.querySelector<HTMLInputElement>('.meal-title')!.value).toBe('Fish');
    });
});
