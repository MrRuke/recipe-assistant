import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { toDay } from '../../services/day';
import { ToastService } from '../../services/toast.service';
import { makeMember } from '../../testing';
import { PeopleComponent } from './people.component';

describe('PeopleComponent', () => {
    const url = '/api/household/members';
    let fixture: ComponentFixture<PeopleComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];

    beforeEach(async () => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        http = TestBed.inject(HttpTestingController);
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(PeopleComponent);
        page = fixture.nativeElement;
        fixture.detectChanges();
        http.expectOne(url).flush({ members: [makeMember(1, 'Anna')] });
        await fixture.whenStable();
    });

    afterEach(() => vi.restoreAllMocks());

    async function set(name: string, value: string): Promise<void> {
        const field = page.querySelector<HTMLInputElement>(`[data-field="${name}"]`)!;
        field.value = value;
        field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input'));
        await fixture.whenStable();
    }

    async function click(selector: string): Promise<void> {
        page.querySelector<HTMLElement>(selector)!.click();
        await fixture.whenStable();
    }

    it('lists people with their daily target', () => {
        expect(page.querySelector('.person')?.textContent).toContain('Anna');
        expect(page.querySelector('.person')?.textContent).toContain('2000 kcal a day');
    });

    it('shows what the weight trend changed, and can undo it', async () => {
        expect(page.querySelector('.undo-target')).toBeNull();
        fixture.componentInstance['load']();
        http.expectOne(url).flush({ members: [{ ...makeMember(1, 'Anna'), own_daily_kcal: null, adjustment_kcal: -150 }] });
        await fixture.whenStable();
        expect(page.querySelector('.person')?.textContent).toContain('-150 kcal because of the weight trend');
        await click('.undo-target');
        http.expectOne({ method: 'DELETE', url: `/api/weight/1/target?day=${toDay()}` }).flush({});
        http.expectOne(url).flush({ members: [makeMember(1, 'Anna')] });
        await fixture.whenStable();
        expect(page.querySelector('.undo-target')).toBeNull();
    });

    it('adds a person from body data', async () => {
        await click('.add-person');
        const values = { name: 'Boris', height_cm: '180', weight_kg: '80.5', age: '40', sex: 'male', activity: 'light', goal: 'lose' };
        for (const [name, value] of Object.entries(values)) await set(name, value);
        await click('.save-btn');

        const request = http.expectOne({ method: 'POST', url });
        expect(request.request.body).toEqual({
            name: 'Boris', height_cm: 180, weight_kg: 80.5, age: 40, sex: 'male', activity: 'light', goal: 'lose',
            own_daily_kcal: null,
        });
        request.flush(makeMember(2, 'Boris'));
        http.expectOne(url).flush({ members: [makeMember(1, 'Anna'), makeMember(2, 'Boris')] });
        await fixture.whenStable();
        expect(page.querySelectorAll('.person').length).toBe(2);
        expect(page.querySelector('.save-btn')).toBeNull();
    });

    it('edits a person who knows their own number', async () => {
        await click('.edit-person');
        expect(page.querySelector('[data-field="height_cm"]')).toBeNull();
        await set('own_daily_kcal', '1800');
        await click('.save-btn');
        const request = http.expectOne({ method: 'PUT', url: `${url}/1` });
        expect(request.request.body).toEqual({
            name: 'Anna', height_cm: null, weight_kg: null, age: null, sex: null, activity: null, goal: null,
            own_daily_kcal: 1800,
        });
    });

    it('explains missing details instead of saving', async () => {
        await click('.add-person');
        await set('name', 'Boris');
        await click('.save-btn');
        http.expectNone(url);
        expect(toasts).toEqual(['Fill in every field: height 120-230 cm, weight 30-300 kg, age 18-110']);
    });

    it('passes on the reason when the server refuses', async () => {
        await click('.edit-person');
        await click('.save-btn');
        http.expectOne(`${url}/1`).flush(
            { detail: [{ msg: 'Value error, This weight is already low; losing more is not advised' }] },
            { status: 422, statusText: 'Unprocessable' },
        );
        expect(toasts).toEqual(['This weight is already low; losing more is not advised']);
    });

    it('removes a person after confirmation', async () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
        await click('.delete-person');
        expect(confirm.mock.calls[0][0]).toContain('food diary');
        http.expectNone({ method: 'DELETE' });
        await click('.delete-person');
        http.expectOne({ method: 'DELETE', url: `${url}/1` }).flush({});
        http.expectOne(url).flush({ members: [] });
    });
});
