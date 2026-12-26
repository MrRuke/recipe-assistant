import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToastService } from '../../services/toast.service';
import { makeProduct } from '../../testing';
import { ProductsComponent } from './products.component';

describe('ProductsComponent', () => {
    let fixture: ComponentFixture<ProductsComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];

    beforeEach(async () => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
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
