import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Label } from '../../api/models/label.i';
import { Snack } from '../../api/models/snack.i';
import { PhotoService } from '../../services/photo.service';
import { ToastService } from '../../services/toast.service';
import { makeDay, makeLabel, makeSnacks, pickPhoto } from '../../testing';
import { SnacksComponent } from './snacks.component';

describe('SnacksComponent', () => {
    let fixture: ComponentFixture<SnacksComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];
    let changes: number;

    async function open(calories = 1700, snacks: Snack[] = makeSnacks()): Promise<void> {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: PhotoService, useValue: { shrink: async () => '/9j/abc' } }] });
        http = TestBed.inject(HttpTestingController);
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(SnacksComponent);
        page = fixture.nativeElement;
        changes = 0;
        fixture.componentInstance.changed.subscribe(() => changes++);
        fixture.componentRef.setInput('memberId', 1);
        fixture.componentRef.setInput('shown', eaten(calories));
        await load(snacks);
    }

    /** 2000 kcal is the target. */
    function eaten(calories: number) {
        return makeDay({ macros: { calories, protein_g: 0, fat_g: 0, carbs_g: 0 } });
    }

    async function load(snacks: Snack[]): Promise<void> {
        await fixture.whenStable();
        http.expectOne({ method: 'GET', url: '/api/snacks' }).flush({ snacks });
        await fixture.whenStable();
    }

    async function click(selector: string, index = 0): Promise<void> {
        page.querySelectorAll<HTMLElement>(selector)[index].click();
        await fixture.whenStable();
    }

    function type(name: string, value: string): void {
        const field = page.querySelector<HTMLInputElement>(`[data-field="${name}"]`)!;
        field.value = value;
        field.dispatchEvent(new Event('input'));
    }

    const names = () => [...page.querySelectorAll('.snack .name')].map(name => name.textContent);

    it('puts the snacks that fit first and marks the others', async () => {
        await open();
        expect(names()).toEqual(['Protein bar', 'Yoghurt', 'Chocolate']);
        const rows = [...page.querySelectorAll('.snack')].map(row => row.textContent);
        expect(rows[0]).toContain('190 kcal');
        expect(rows[0]).toContain('2 pcs');
        expect(rows[0]).not.toContain('More than is left');
        expect(rows[2]).toContain('More than is left');
    });

    it('follows what is left of the day', async () => {
        await open();
        fixture.componentRef.setInput('shown', eaten(1850));
        await load(makeSnacks());
        expect(names()).toEqual(['Yoghurt', 'Protein bar', 'Chocolate']);
    });

    it('adds an eaten snack to the diary of the shown person and day', async () => {
        await open();
        await click('.eat-snack');
        const request = http.expectOne({ method: 'POST', url: '/api/snacks/1/eat' });
        expect(request.request.body).toEqual({ member_id: 1, day: '2026-12-26' });
        request.flush({});
        await fixture.whenStable();
        expect(changes).toBe(1);
        expect(toasts).toEqual(['Added to the diary']);
    });

    it('reloads when somebody else took the last one', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await open();
        await click('.eat-snack');
        http.expectOne('/api/snacks/1/eat').flush({}, { status: 409, statusText: 'Conflict' });
        await load([]);
        expect(toasts).toEqual(['This snack is already gone']);
        expect(names()).toEqual([]);
        vi.restoreAllMocks();
    });

    it('adds a snack', async () => {
        await open(0, []);
        await click('.add-snack');
        type('name', 'Apple');
        type('kcal', '80');
        expect(page.querySelector<HTMLInputElement>('[data-field="count"]')!.value).toBe('1');
        type('count', '4');
        await click('.save-btn');
        const request = http.expectOne({ method: 'POST', url: '/api/snacks' });
        expect(request.request.body).toEqual({ name: 'Apple', kcal: 80, count: 4 });
        request.flush(makeSnacks()[0]);
        await load(makeSnacks());
        expect(page.querySelector('form')).toBeNull();
        expect(names().length).toBe(3);
    });

    it('does not send a snack without calories', async () => {
        await open(0, []);
        await click('.add-snack');
        type('name', 'Apple');
        await click('.save-btn');
        http.expectNone({ method: 'POST', url: '/api/snacks' });
        expect(toasts).toEqual(['Fill in the name, the calories and how many you have']);
    });

    async function photograph(changes: Partial<Label> = {}): Promise<void> {
        await pickPhoto(fixture);
        http.expectOne('/api/products/read-label').flush(makeLabel(changes));
        await fixture.whenStable();
    }

    const value = (name: string) => page.querySelector<HTMLInputElement>(`[data-field="${name}"]`)!.value;

    it('turns a label into the values of one piece', async () => {
        await open(0, []);
        await click('.add-snack');
        expect(page.querySelector('[data-field="piece_g"]')).toBeNull();
        await photograph({ kcal: 450, piece_g: 40 });
        expect([value('name'), value('piece_g'), value('kcal')]).toEqual(['Light cheese', '40', '180']);
        await click('.save-btn');
        expect(http.expectOne({ method: 'POST', url: '/api/snacks' }).request.body)
            .toEqual({ name: 'Light cheese', kcal: 180, count: 1, protein_g: 12, fat_g: 6.4, carbs_g: 0.2 });
    });

    it('asks for the weight of a piece that is not on the label', async () => {
        await open(0, []);
        await click('.add-snack');
        await photograph({ piece_g: null });
        expect([value('piece_g'), value('kcal')]).toEqual(['', '']);
        type('piece_g', '50');
        await fixture.whenStable();
        expect(value('kcal')).toBe('132');
    });

    it('does not replace typed calories and leaves the rest to be estimated', async () => {
        await open(0, []);
        await click('.add-snack');
        type('kcal', '99');
        await photograph();
        expect(value('kcal')).toBe('99');
        await click('.save-btn');
        expect(http.expectOne({ method: 'POST', url: '/api/snacks' }).request.body)
            .toEqual({ name: 'Light cheese', kcal: 99, count: 1 });
    });

    it('starts without the label of the snack opened before', async () => {
        await open();
        await click('.edit-snack');
        await photograph();
        await click('.edit-snack', 1);
        expect(page.querySelector('[data-field="piece_g"]')).toBeNull();
        expect(page.textContent).not.toContain('Check the numbers against the package');
    });

    it('changes and removes a snack', async () => {
        await open();
        await click('.edit-snack');
        type('count', '5');
        await click('.save-btn');
        const request = http.expectOne({ method: 'PUT', url: '/api/snacks/1' });
        expect(request.request.body).toEqual({ name: 'Protein bar', kcal: 190, count: 5 });
        request.flush({});
        await load(makeSnacks());
        await click('.edit-snack');
        await click('.delete-snack');
        http.expectOne({ method: 'DELETE', url: '/api/snacks/1' }).flush({});
        await load([]);
        expect(page.querySelector('form')).toBeNull();
    });

    it('offers eaten-up snacks to be added again', async () => {
        await open();
        await click('.again');
        const request = http.expectOne({ method: 'PUT', url: '/api/snacks/4' });
        expect(request.request.body).toEqual({ name: 'Cookies', kcal: 90, count: 1 });
    });
});
