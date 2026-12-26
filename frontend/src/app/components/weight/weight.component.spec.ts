import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { WeightAdvice } from '../../api/models/weight.i';
import { ToastService } from '../../services/toast.service';
import { makeWeightLog } from '../../testing';
import { WeightComponent } from './weight.component';

describe('WeightComponent', () => {
    let fixture: ComponentFixture<WeightComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];
    let changes: number;

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 11, 26, 9, 0));
        localStorage.clear();
    });
    afterEach(() => {
        vi.useRealTimers();
        localStorage.clear();
    });

    async function show(advice: Partial<WeightAdvice> = {}, weights = makeWeightLog().weights): Promise<void> {
        TestBed.configureTestingModule({
            providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
        });
        http = TestBed.inject(HttpTestingController);
        toasts = [];
        changes = 0;
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(WeightComponent);
        fixture.componentRef.setInput('memberId', 1);
        fixture.componentRef.setInput('day', '2026-12-26');
        fixture.componentInstance.changed.subscribe(() => changes++);
        page = fixture.nativeElement;
        await fixture.whenStable();
        await answer(advice, weights);
    }

    async function answer(advice: Partial<WeightAdvice> = {}, weights = makeWeightLog().weights): Promise<void> {
        await fixture.whenStable();
        http.expectOne({ method: 'GET', url: '/api/weight/1?day=2026-12-26' })
            .flush({ weights, advice: { ...makeWeightLog().advice, ...advice } });
        await fixture.whenStable();
    }

    async function save(value: string): Promise<void> {
        page.querySelector<HTMLInputElement>('.weight-input')!.value = value;
        page.querySelector<HTMLElement>('.save-weight')!.click();
        await fixture.whenStable();
    }

    const text = () => page.textContent!.replace(/\s+/g, ' ');

    it('starts with an empty log', async () => {
        await show({ status: 'collecting', weigh_ins_left: 6, days_left: 21, rate_kg_week: null, suggested_kcal: null }, []);
        expect(page.querySelector('.plot')).toBeNull();
        expect(text()).toContain('weigh-ins: 6, days: 21');
        expect(page.querySelector('.use-target')).toBeNull();
    });

    it('saves a weight for the day shown', async () => {
        await show();
        fixture.componentRef.setInput('day', '2026-12-24');
        await fixture.whenStable();
        await save('80.4');
        const request = http.expectOne({ method: 'PUT', url: '/api/weight/1/2026-12-24' });
        expect(request.request.body).toEqual({ weight_kg: 80.4 });
        request.flush({});
        await answer();
        expect(changes).toBe(1);
    });

    it('does not carry a typed weight or another person over', async () => {
        await show({}, []);
        page.querySelector<HTMLInputElement>('.weight-input')!.value = '80';
        fixture.componentRef.setInput('day', '2026-12-24');
        await fixture.whenStable();
        expect(page.querySelector<HTMLInputElement>('.weight-input')!.value).toBe('');
        fixture.componentRef.setInput('memberId', 2);
        await fixture.whenStable();
        expect(page.querySelector('.advice')).toBeNull();
        http.expectOne('/api/weight/2?day=2026-12-26');
    });

    it('refuses impossible weights', async () => {
        await show();
        for (const value of ['', '20', '814']) await save(value);
        http.expectNone({ method: 'PUT' });
        expect(toasts).toEqual(Array(3).fill('The weight must be between 30 and 300 kg'));
    });

    it('draws the weigh-ins and lists them for reading and removing', async () => {
        await show();
        expect(page.querySelectorAll('.dot').length).toBe(3);
        expect(page.querySelector('polyline')!.getAttribute('points')!.split(' ').length).toBe(3);
        expect(page.querySelectorAll('.weigh-in').length).toBe(3);
        expect(page.querySelector('.weigh-in')!.textContent).toContain('80.2');
        page.querySelector<HTMLElement>('.remove-weight')!.click();
        http.expectOne({ method: 'DELETE', url: '/api/weight/1/2026-12-26' }).flush({});
        await answer();
    });

    it('draws a single weigh-in', async () => {
        await show({}, makeWeightLog().weights.slice(0, 1));
        expect(page.querySelector<HTMLElement>('.dot')!.style.left).toBe('50%');
    });

    it('shows trend and goal', async () => {
        await show({ status: 'on_track', rate_kg_week: -0.32 });
        expect(text()).toContain('Trend: 0.3 kg down a week');
        expect(text()).toContain('Goal: 0.4 kg down a week');
        expect(text()).toContain('matches the goal');
    });

    it('uses the suggestion only when asked to', async () => {
        await show();
        expect(text()).toContain('2000 → 1850 kcal a day');
        page.querySelector<HTMLElement>('.use-target')!.click();
        const request = http.expectOne('/api/weight/1/target');
        expect(request.request.body).toEqual({ kcal: 1850, day: '2026-12-26' });
        request.flush({});
        await answer({ status: 'collecting', suggested_kcal: null });
        expect(changes).toBe(1);
        expect(page.querySelector('.use-target')).toBeNull();
    });

    it('can postpone the suggestion for a week', async () => {
        await show();
        page.querySelector<HTMLElement>('.later')!.click();
        await fixture.whenStable();
        expect(page.querySelector('.use-target')).toBeNull();
        TestBed.resetTestingModule();
        await show();
        expect(page.querySelector('.use-target')).toBeNull();
        localStorage.setItem('weight-later-1', '2026-12-19');
        TestBed.resetTestingModule();
        await show();
        expect(page.querySelector('.use-target')).not.toBeNull();
    });

    it('explains warnings and a patchy diary', async () => {
        await show({ too_fast: true, see_doctor: true, diary_days: 5, period_days: 27 });
        expect(text()).toContain('losing weight fast');
        expect(text()).toContain('talk to a doctor');
        expect(text()).toContain('5 of 27 days');
    });

    it('explains why there is no suggestion', async () => {
        await show({ status: 'above_target', suggested_kcal: null });
        expect(text()).toContain('ate more than the target');
        expect(page.querySelector('.use-target')).toBeNull();
    });
});
