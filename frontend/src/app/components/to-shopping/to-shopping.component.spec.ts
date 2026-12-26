import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToastService } from '../../services/toast.service';
import { makeRecipe } from '../../testing';
import { ToShoppingComponent } from './to-shopping.component';

describe('ToShoppingComponent', () => {
    const ingredients = [
        { name: 'Chicken', amount: '400 g' },
        { name: 'Water', amount: '1 l' },
        { name: 'Salt', amount: 'to taste' },
        { name: 'Onion', amount: '' },
    ];
    let fixture: ComponentFixture<ToShoppingComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];

    beforeEach(async () => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        http = TestBed.inject(HttpTestingController);
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(ToShoppingComponent);
        fixture.componentRef.setInput('recipe', { ...makeRecipe(), ingredients });
        page = fixture.nativeElement;
        await fixture.whenStable();
        await click('.to-shopping-btn');
    });

    async function click(selector: string, index = 0): Promise<void> {
        page.querySelectorAll<HTMLElement>(selector)[index].click();
        await fixture.whenStable();
    }

    const ticked = () => [...page.querySelectorAll<HTMLInputElement>('input')].map(box => box.checked);

    it('leaves out what every kitchen has', () => {
        expect(ticked()).toEqual([true, false, false, true]);
        expect(page.querySelector('.send-btn')?.textContent).toContain('Add to the list: 2');
    });

    it('sends what is ticked and closes', async () => {
        await click('input', 0);
        await click('input', 2);
        await click('.send-btn');
        const request = http.expectOne({ method: 'POST', url: '/api/shopping/items' });
        expect(request.request.body).toEqual({ items: [
            { name: 'Salt', amount: 'to taste' }, { name: 'Onion', amount: '' },
        ] });
        request.flush({ items: [] });
        await fixture.whenStable();
        expect(toasts).toEqual(['Added to the shopping list']);
        expect(page.querySelector('.send-btn')).toBeNull();
    });

    it('stays open when sending fails, and needs something ticked', async () => {
        await click('.send-btn');
        http.expectOne({ method: 'POST' }).flush('', { status: 500, statusText: 'Error' });
        await fixture.whenStable();
        expect(toasts).toEqual(['Could not change the shopping list']);
        await click('input', 0);
        await click('input', 3);
        expect(page.querySelector<HTMLButtonElement>('.send-btn')!.disabled).toBe(true);
    });

    it('starts again for another recipe', async () => {
        fixture.componentRef.setInput('recipe', { ...makeRecipe(), ingredients: [ingredients[2]] });
        await fixture.whenStable();
        expect(page.querySelector('.send-btn')).toBeNull();
        await click('.to-shopping-btn');
        expect(ticked()).toEqual([false]);
    });
});
