import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DiaryDay } from '../../api/models/diary.i';
import { Member } from '../../api/models/nutrition.i';
import { SessionService } from '../../services/session.service';
import { ToastService } from '../../services/toast.service';
import { makeChoices, makeDay, makeEntry, makeMember, makeSnacks, makeUsualMeal } from '../../testing';
import { DiaryComponent } from './diary.component';

describe('DiaryComponent', () => {
    const people = [makeMember(1, 'Anna'), makeMember(2, 'Boris')];
    let fixture: ComponentFixture<DiaryComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 11, 26, 13, 0));
        localStorage.clear();
    });
    afterEach(() => {
        vi.useRealTimers();
        localStorage.clear();
    });

    async function open(members: Member[] = people, user = ''): Promise<void> {
        TestBed.configureTestingModule({
            providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
        });
        http = TestBed.inject(HttpTestingController);
        TestBed.inject(SessionService).user.set(user || null);
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(DiaryComponent);
        page = fixture.nativeElement;
        fixture.detectChanges();
        http.expectOne('/api/household/members').flush({ members });
        await fixture.whenStable();
    }

    async function answer(url: string, day: DiaryDay = makeDay()): Promise<void> {
        http.expectOne({ method: 'GET', url }).flush(day);
        await fixture.whenStable();
    }

    async function click(selector: string, index = 0): Promise<void> {
        page.querySelectorAll<HTMLElement>(selector)[index].click();
        await fixture.whenStable();
    }

    it('invites to add people first', async () => {
        await open([]);
        expect(page.querySelector('a')?.getAttribute('href')).toBe('/people');
        expect(page.querySelector('app-meal-entry')).toBeNull();
    });

    it('shows today: eaten, target and what is left', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        expect(page.querySelector('.summary')?.textContent).toContain('847');
        expect(page.querySelector('.summary')?.textContent).toContain('of 2000 kcal');
        expect(page.querySelector('.left')?.textContent).toContain('1153 kcal left');
        expect(page.querySelector('.entry')?.textContent).toContain('Fish');
    });

    it('says calmly when the day is over the target', async () => {
        await open();
        const macros = { calories: 2150, protein_g: 1, fat_g: 1, carbs_g: 1 };
        await answer('/api/diary/1/2026-12-26', makeDay({ macros }));
        expect(page.querySelector('.left')?.textContent).toContain('150 kcal over');
    });

    it('switches the person and remembers it', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        await click('.who button', 1);
        await answer('/api/diary/2/2026-12-26');
        fixture.destroy();
        TestBed.resetTestingModule();
        await open();
        await answer('/api/diary/2/2026-12-26');
    });

    it('keeps the page in place while another day or person loads', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        http.match(request => request.url.startsWith('/api/weight'));
        await click('.previous-day');
        const old = page.querySelector<HTMLElement>('.day-content')!;
        expect(old.textContent).toContain('Fish');
        expect(old.hasAttribute('inert')).toBe(true);
        await answer('/api/diary/1/2026-12-25', makeDay({ day: '2026-12-25', entries: [] }));
        expect(page.querySelector('.day-content')!.hasAttribute('inert')).toBe(false);
        expect(page.querySelector('.dish')).toBeNull();
    });

    it('does not leave another day on the page when loading fails', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        await click('.previous-day');
        http.expectOne('/api/diary/1/2026-12-25').flush('', { status: 500, statusText: 'x' });
        await fixture.whenStable();
        expect(page.querySelector('.dish')).toBeNull();
    });

    it('opens on the person who logged in', async () => {
        await open(people, 'boris');
        await answer('/api/diary/2/2026-12-26');
    });

    it('walks through the days, but not into the future', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        expect(page.querySelector<HTMLButtonElement>('.next-day')!.disabled).toBe(true);
        await click('.previous-day');
        await answer('/api/diary/1/2026-12-25', makeDay({ day: '2026-12-25', entries: [] }));
        expect(page.querySelector<HTMLButtonElement>('.next-day')!.disabled).toBe(false);
        await click('.week button', 0);
        await answer('/api/diary/1/2026-12-20');
    });

    it('adds a checked meal to the day shown', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        await click('.previous-day');
        await answer('/api/diary/1/2026-12-25');
        const meal = { meal: 'lunch' as const, title: 'Soup', items: [] };
        fixture.componentInstance['saveMeal'](meal);
        const request = http.expectOne({ method: 'POST', url: '/api/diary/1/2026-12-25' });
        expect(request.request.body).toEqual(meal);
        request.flush(makeEntry());
        await answer('/api/diary/1/2026-12-25');
    });

    it('changes a meal', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        await click('.edit-entry');
        await click('app-meal-entry .save-btn');
        http.expectOne({ method: 'PUT', url: '/api/diary/entries/3' }).flush(makeEntry());
        await answer('/api/diary/1/2026-12-26');
        expect(page.querySelector('.draft')).toBeNull();
    });

    it('removes a meal after confirmation', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
        await click('.delete-entry');
        http.expectNone({ method: 'DELETE' });
        await click('.delete-entry');
        http.expectOne({ method: 'DELETE', url: '/api/diary/entries/3' }).flush({});
        await answer('/api/diary/1/2026-12-26');
    });

    it('repeats an old meal today without reading it again', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        await click('.previous-day');
        await answer('/api/diary/1/2026-12-25', makeDay({ day: '2026-12-25' }));
        await click('.repeat-entry');
        const request = http.expectOne({ method: 'POST', url: '/api/diary/1/2026-12-26' });
        expect(request.request.body).toEqual({
            meal: 'lunch', title: 'Fish', items: [
                { name: 'Salmon', grams: 400, grams_source: 'amount' },
                { name: 'Garlic', grams: 10, grams_source: 'ai' },
            ],
        });
        request.flush(makeEntry());
        await answer('/api/diary/1/2026-12-26');
        expect(toasts).toEqual(['Added to today']);
    });

    it('adds a saved recipe to the person and day shown', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        await click('.previous-day');
        await answer('/api/diary/1/2026-12-25', makeDay({ day: '2026-12-25' }));
        await click('.pick-btn');
        http.expectOne('/api/diary/1/choices').flush(makeChoices());
        await fixture.whenStable();
        await click('.choice');
        await click('.add-btn');
        const request = http.expectOne({ method: 'POST', url: '/api/diary/1/2026-12-25/portion' });
        expect(request.request.body).toEqual({ recipe_id: 7, member_ids: [1], meal: 'lunch', fit: false, count: 2 });
        request.flush(makeEntry());
        await answer('/api/diary/1/2026-12-25');
        expect(toasts).toEqual(['Added to the diary']);
        expect(page.querySelector('app-dish-picker')).toBeNull();
    });

    it('keeps the list open when adding fails, and the typed words when it is closed', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        const words = page.querySelector<HTMLTextAreaElement>('textarea')!;
        words.value = 'two eggs';
        words.dispatchEvent(new Event('input'));
        await click('.pick-btn');
        http.expectOne('/api/diary/1/choices').flush(makeChoices());
        await fixture.whenStable();
        await click('.choice', 3);
        await click('.add-btn');
        http.expectOne({ method: 'POST', url: '/api/diary/1/2026-12-26' }).flush('', { status: 500, statusText: 'Error' });
        await fixture.whenStable();
        expect(toasts).toEqual(['Could not save the meal']);
        await click('.close-picker');
        expect(page.querySelector('app-dish-picker')).toBeNull();
        expect(page.querySelector('textarea')!.value).toBe('two eggs');
    });

    it('lets a snack from the fridge only be removed', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26', makeDay({ entries: [makeEntry({ snack_id: 1 })] }));
        expect(page.querySelector('.repeat-entry')).toBeNull();
        expect(page.querySelector('.edit-entry')).toBeNull();
        expect(page.querySelector('.delete-entry')).not.toBeNull();
    });

    it('counts a snack in the day as soon as it is eaten', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        http.expectOne('/api/snacks').flush({ snacks: makeSnacks() });
        await fixture.whenStable();
        await click('.eat-snack');
        http.expectOne('/api/snacks/2/eat').flush(makeEntry());
        await answer('/api/diary/1/2026-12-26');
        http.expectOne('/api/snacks');
    });

    it('adds a usual meal to the day shown', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        await click('.pick-btn');
        http.expectOne('/api/diary/1/choices').flush({ ...makeChoices(), usual: [makeUsualMeal()] });
        await fixture.whenStable();
        await click('.choice');
        await click('.add-btn');
        const request = http.expectOne('/api/usual-meals/4/eat');
        expect(request.request.body).toEqual({ member_id: 1, day: '2026-12-26', meal: 'lunch', count: 2, grams: [150] });
        request.flush(makeEntry());
        await answer('/api/diary/1/2026-12-26');
        expect(page.querySelector('app-dish-picker')).toBeNull();
    });

    it('keeps a meal as a usual one', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        await click('.keep-entry');
        const request = http.expectOne('/api/usual-meals');
        expect(request.request.body).toMatchObject({ title: 'Fish', recipe_id: null, count: null });
        expect(request.request.body.items[0]).toEqual({ name: 'Salmon', grams: 400, grams_source: 'amount' });
        request.flush('', { status: 409, statusText: 'Conflict' });
        await fixture.whenStable();
        await click('.keep-entry');
        http.expectOne('/api/usual-meals').flush(makeUsualMeal());
        await fixture.whenStable();
        expect(toasts).toEqual(['There is already a usual meal with this name', 'Saved to your usual meals']);
    });

    it('does not offer that for a meal that is usual already', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26', makeDay({ entries: [makeEntry({ usual_id: 4 })] }));
        expect(page.querySelector('.keep-entry')).toBeNull();
    });

    it('does not offer that for a portion of a recipe', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26', makeDay({ entries: [makeEntry({ recipe_id: 7 })] }));
        expect(page.querySelector('.keep-entry')).toBeNull();
        expect(page.querySelector('.edit-entry')).not.toBeNull();
    });

    it('repeats a portion as the same recipe', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26', makeDay({ entries: [makeEntry({ recipe_id: 7 })] }));
        await click('.repeat-entry');
        const request = http.expectOne({ method: 'POST', url: '/api/diary/1/2026-12-26' });
        expect(request.request.body.recipe_id).toBe(7);
        request.flush(makeEntry());
        await answer('/api/diary/1/2026-12-26');
    });

    it('keeps the draft when saving fails', async () => {
        await open();
        await answer('/api/diary/1/2026-12-26');
        await click('.edit-entry');
        await click('app-meal-entry .save-btn');
        http.expectOne({ method: 'PUT', url: '/api/diary/entries/3' }).flush('', { status: 500, statusText: 'Error' });
        await fixture.whenStable();
        expect(toasts).toEqual(['Could not save the meal']);
        expect(page.querySelector('.draft')).not.toBeNull();
    });
});
