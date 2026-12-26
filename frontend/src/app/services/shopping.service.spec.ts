import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ShoppingItem } from '../api/models/shopping.i';
import { ShoppingService } from './shopping.service';

describe('ShoppingService', () => {
    const noSignal = new ProgressEvent('error');
    const item = (id: number, ticked = false): ShoppingItem => ({ id, name: `Item ${id}`, amount: '', ticked });
    let service: ShoppingService;
    let http: HttpTestingController;

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        service = TestBed.inject(ShoppingService);
        http = TestBed.inject(HttpTestingController);
        service.refresh();
        http.expectOne('/api/shopping').flush({ items: [item(1), item(2)] });
    });
    afterEach(() => http.verify());

    const shown = () => service.items()!.map(({ id, ticked }) => ticked ? `${id} ticked` : `${id}`);

    it('shows a tick at once and moves it down', () => {
        service.tick(1, true);
        expect(shown()).toEqual(['2', '1 ticked']);
        const request = http.expectOne({ method: 'PUT', url: '/api/shopping/items/1' });
        expect(request.request.body).toEqual({ ticked: true });
        request.flush({ items: [item(2), item(1, true)] });
        expect(shown()).toEqual(['2', '1 ticked']);
    });

    it('keeps ticks without a signal and sends them later, one by one', () => {
        service.tick(1, true);
        http.expectOne({ method: 'PUT' }).error(noSignal);
        expect(service.offline()).toBe(true);
        service.tick(2, true);
        http.expectOne({ method: 'PUT', url: '/api/shopping/items/1' }).error(noSignal);
        expect(shown()).toEqual(['1 ticked', '2 ticked']);

        service.refresh();
        http.expectOne('/api/shopping/items/1').flush({ items: [item(2), item(1, true)] });
        expect(shown()).toEqual(['1 ticked', '2 ticked']);
        http.expectOne('/api/shopping/items/2').flush({ items: [item(1, true), item(2, true)] });
        expect(service.offline()).toBe(false);
    });

    it('sends the last word when an item is ticked and unticked quickly', () => {
        service.tick(1, true);
        service.tick(1, false);
        http.expectOne('/api/shopping/items/1').flush({ items: [item(2), item(1, true)] });
        const second = http.expectOne('/api/shopping/items/1');
        expect(second.request.body).toEqual({ ticked: false });
        second.flush({ items: [item(1), item(2)] });
        expect(shown()).toEqual(['1', '2']);
    });

    it('ignores an older list that arrives after a change', () => {
        service.refresh();
        const old = http.expectOne('/api/shopping');
        service.tick(1, true);
        http.expectOne({ method: 'PUT' }).flush({ items: [item(2), item(1, true)] });
        old.flush({ items: [item(1), item(2)] });
        expect(shown()).toEqual(['2', '1 ticked']);
    });

    it('does not ask again while an answer is on its way', () => {
        service.refresh();
        service.refresh();
        http.expectOne('/api/shopping').flush({ items: [] });
        expect(service.items()).toEqual([]);
    });
});
