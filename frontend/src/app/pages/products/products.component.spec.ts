import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PhotoService } from '../../services/photo.service';
import { ToastService } from '../../services/toast.service';
import { makeLabel, makeProduct, pickPhoto } from '../../testing';
import { Label } from '../../api/models/label.i';
import { ProductsComponent } from './products.component';

describe('ProductsComponent', () => {
    let fixture: ComponentFixture<ProductsComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];

    beforeEach(async () => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: PhotoService, useValue: { shrink: async () => '/9j/abc' } }] });
        http = TestBed.inject(HttpTestingController);
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(ProductsComponent);
        page = fixture.nativeElement;
        await fixture.whenStable();
        http.expectOne('/api/products').flush({ products: [makeProduct()] });
        await fixture.whenStable();
    });
    afterEach(() => vi.restoreAllMocks());

    async function click(selector: string): Promise<void> {
        page.querySelector<HTMLElement>(selector)!.click();
        await fixture.whenStable();
    }

    function type(name: string, value: string): void {
        const field = page.querySelector<HTMLInputElement>(`[data-field="${name}"]`)!;
        field.value = value;
        field.dispatchEvent(new Event('input'));
    }

    it('shows each product with its calories and words', () => {
        const row = page.querySelector('.product')!.textContent;
        expect(row).toContain('Light cheese 35%');
        expect(row).toContain('264 kcal per 100 g');
        expect(row).toContain('cheese, gouda');
    });

    it('adds a product with the calories of any weight', async () => {
        await click('.add-product');
        type('name', 'Tortilla');
        type('kcal', '145');
        type('per_g', '50');
        type('words', 'tortilla,  wrap, ');
        await click('.save-btn');
        const request = http.expectOne({ method: 'POST', url: '/api/products' });
        expect(request.request.body).toEqual({
            name: 'Tortilla', kcal: 145, per_g: 50, protein_g: null, fat_g: null, carbs_g: null, words: ['tortilla', 'wrap'],
        });
        request.flush(makeProduct());
        http.expectOne('/api/products').flush({ products: [makeProduct(), makeProduct({ id: 2, name: 'Tortilla' })] });
        await fixture.whenStable();
        expect(page.querySelectorAll('.product').length).toBe(2);
        expect(page.querySelector('form')).toBeNull();
    });

    it('asks for a name and calories first', async () => {
        await click('.add-product');
        await click('.save-btn');
        http.expectNone({ method: 'POST', url: '/api/products' });
        expect(toasts).toEqual(['Fill in the name and the calories']);
    });

    it('changes a product and leaves estimated values open', async () => {
        await click('.edit-product');
        const protein = page.querySelector<HTMLInputElement>('[data-field="protein_g"]')!;
        expect(protein.value).toBe('');
        type('kcal', '270');
        await click('.save-btn');
        const request = http.expectOne({ method: 'PUT', url: '/api/products/1' });
        expect(request.request.body).toMatchObject({ kcal: 270, per_g: 100, protein_g: null, words: ['cheese', 'gouda'] });
    });

    it('keeps the form open and explains when saving fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await click('.edit-product');
        await click('.save-btn');
        http.expectOne({ method: 'PUT', url: '/api/products/1' }).flush({}, { status: 409, statusText: 'Conflict' });
        await fixture.whenStable();
        expect(toasts).toEqual(['There is already a product with this name']);
        expect(page.querySelector('form')).not.toBeNull();
    });

    async function photograph(changes: Partial<Label> = {}): Promise<void> {
        await pickPhoto(fixture);
        http.expectOne('/api/products/read-label').flush(makeLabel(changes));
        await fixture.whenStable();
    }

    const value = (name: string) => page.querySelector<HTMLInputElement>(`[data-field="${name}"]`)!.value;
    const values = (...names: string[]) => names.map(value);

    it('fills a new product from its label and saves only on request', async () => {
        await click('.add-product');
        await photograph({ per_g: 50, carbs_g: null });
        expect(values('name', 'kcal', 'per_g', 'protein_g', 'fat_g', 'carbs_g', 'words'))
            .toEqual(['Light cheese', '264', '50', '30', '16', '', 'grated cheese']); // "cheese" already means another product
        http.expectNone({ method: 'POST', url: '/api/products' });
        await click('.save-btn');
        http.expectOne({ method: 'POST', url: '/api/products' });
    });

    it('never replaces what was typed, and keeps to its weight', async () => {
        await click('.add-product');
        type('name', 'Our cheese');
        type('per_g', '50');
        await photograph();
        expect(values('name', 'kcal', 'per_g', 'protein_g')).toEqual(['Our cheese', '132', '50', '15']);
    });

    it('takes only the name from the front of a package', async () => {
        await click('.add-product');
        type('kcal', '200');
        await photograph({ kcal: null, protein_g: null, fat_g: null, carbs_g: null, per_g: 30 });
        expect(values('name', 'kcal', 'per_g')).toEqual(['Light cheese', '200', '100']);
    });

    it('updates the numbers of a known product but not its name and words', async () => {
        await click('.edit-product');
        await photograph({ kcal: 250 });
        expect(values('name', 'kcal', 'words')).toEqual(['Light cheese 35%', '250', 'cheese, gouda']);
    });

    it('removes a product only after a question', async () => {
        const question = vi.spyOn(window, 'confirm').mockReturnValue(false);
        await click('.delete-product');
        http.expectNone({ method: 'DELETE', url: '/api/products/1' });
        question.mockReturnValue(true);
        await click('.delete-product');
        http.expectOne({ method: 'DELETE', url: '/api/products/1' }).flush({});
        http.expectOne('/api/products').flush({ products: [] });
        await fixture.whenStable();
        expect(page.querySelector('.product')).toBeNull();
    });
});
