import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ShoppingItem } from '../../api/models/shopping.i';
import { ToastService } from '../../services/toast.service';
import { makeShopping } from '../../testing';
import { ShoppingComponent } from './shopping.component';

describe('ShoppingComponent', () => {
    const failure = { status: 500, statusText: 'Error' };
    let fixture: ComponentFixture<ShoppingComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];

    beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }));
    afterEach(() => vi.useRealTimers());

    async function open(items: ShoppingItem[] = makeShopping()): Promise<void> {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        http = TestBed.inject(HttpTestingController);
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(ShoppingComponent);
        page = fixture.nativeElement;
        fixture.detectChanges();
        http.expectOne('/api/shopping').flush({ items });
        await fixture.whenStable();
    }

    async function click(selector: string, index = 0): Promise<void> {
        page.querySelectorAll<HTMLElement>(selector)[index].click();
        await fixture.whenStable();
    }

    async function write(text: string): Promise<void> {
        page.querySelector<HTMLInputElement>('.new-item')!.value = text;
        await click('.add-btn');
    }

    const lines = () => [...page.querySelectorAll('.item')].map(item =>
        [...item.querySelectorAll('.name, strong')].map(part => part.textContent).join(' '));

    it('shows what to buy, with amounts', async () => {
        await open();
        expect(lines()).toEqual(['Chicken fillet 700 g', 'Milk', 'Bread']);
        expect(page.querySelectorAll('.item.done')).toHaveLength(1);
    });

    it('ticks off an item', async () => {
        await open();
        await click('.item input');
        http.expectOne({ method: 'PUT', url: '/api/shopping/items/1' });
        await fixture.whenStable();
        expect(lines()).toEqual(['Milk', 'Chicken fillet 700 g', 'Bread']);
    });

    it('adds by hand and tells the amount from the name', async () => {
        await open();
        await write(' Coffee, 2 packs ');
        const request = http.expectOne({ method: 'POST', url: '/api/shopping/items' });
        expect(request.request.body).toEqual({ items: [{ name: 'Coffee', amount: '2 packs' }] });
        request.flush({ items: makeShopping() });
        await fixture.whenStable();
        expect(page.querySelector<HTMLInputElement>('.new-item')!.value).toBe('');
        await write('salt, fine');
        expect(http.expectOne({ method: 'POST' }).request.body).toEqual({ items: [{ name: 'salt, fine', amount: '' }] });
        await write('   ');
        http.expectNone({ method: 'POST' });
    });

    it('keeps the typed words when adding fails', async () => {
        await open();
        await write('Coffee');
        http.expectOne({ method: 'POST' }).flush('', failure);
        await fixture.whenStable();
        expect(page.querySelector<HTMLInputElement>('.new-item')!.value).toBe('Coffee');
        expect(toasts).toEqual(['Could not change the shopping list']);
        expect(page.querySelector('.offline')).not.toBeNull();
    });

    it('removes one item, and all ticked ones', async () => {
        await open();
        await click('.remove-item', 1);
        http.expectOne({ method: 'DELETE', url: '/api/shopping/items/2' }).flush({ items: makeShopping() });
        await fixture.whenStable();
        await click('.clear-btn');
        http.expectOne({ method: 'DELETE', url: '/api/shopping/ticked' }).flush({ items: makeShopping().slice(0, 2) });
        await fixture.whenStable();
        expect(page.querySelector('.clear-btn')).toBeNull();
    });

    it('asks for changes while it is open, and stops afterwards', async () => {
        await open();
        vi.advanceTimersByTime(5000);
        http.expectOne('/api/shopping').flush({ items: [] });
        await fixture.whenStable();
        expect(page.textContent).toContain('Nothing to buy');
        fixture.destroy();
        vi.advanceTimersByTime(20000);
        http.expectNone('/api/shopping');
    });
});
