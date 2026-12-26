import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, Subscription } from 'rxjs';
import { DiaryService } from '../../api/diary.service';
import { DiaryDay, DiaryEntry, DiaryMeal, DiaryPortion } from '../../api/models/diary.i';
import { Member } from '../../api/models/nutrition.i';
import { EatenUsualMeal } from '../../api/models/usual-meal.i';
import { NutritionService } from '../../api/nutrition.service';
import { UsualMealService } from '../../api/usual-meal.service';
import { DishPickerComponent } from '../../components/dish-picker/dish-picker.component';
import { IconComponent } from '../../components/icon/icon.component';
import { MacrosComponent } from '../../components/macros/macros.component';
import { MealEntryComponent, toEaten, toStore } from '../../components/meal-entry/meal-entry.component';
import { SnacksComponent } from '../../components/snacks/snacks.component';
import { WeightComponent } from '../../components/weight/weight.component';
import { fromDay, mealNow, shiftDay, toDay } from '../../services/day';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { SessionService } from '../../services/session.service';
import { ToastService } from '../../services/toast.service';

const LAST_PERSON = 'diary-person';

/** What each person ate, day by day. */
@Component({
    selector: 'app-diary',
    imports: [RouterLink, DishPickerComponent, IconComponent, MacrosComponent, MealEntryComponent, SnacksComponent, WeightComponent],
    templateUrl: './diary.component.html',
    styleUrl: './diary.component.css',
})
export class DiaryComponent implements OnInit {
    private diaryService = inject(DiaryService);
    private nutritionService = inject(NutritionService);
    private usualMealService = inject(UsualMealService);
    private session = inject(SessionService);
    private toastService = inject(ToastService);
    private language = inject(LanguageService);

    protected t = this.language.t;
    protected members = signal<Member[] | null>(null);
    protected person = signal<number | null>(null);
    protected day = signal(toDay());
    protected shown = signal<DiaryDay | null>(null);
    /** Another day or person is on its way. */
    protected waiting = signal(false);
    /** The form for a new or changed meal; a new number starts it afresh. */
    protected form = signal<{ id: number; entry: DiaryEntry | null }>({ id: 0, entry: null });
    /** Choosing a saved dish; the form stays behind it with whatever was typed. */
    protected picking = signal(false);
    protected saving = signal(false);

    protected left = computed(() => {
        const shown = this.shown();
        return shown ? shown.target_kcal - shown.macros.calories : 0;
    });
    protected filled = computed(() => {
        const shown = this.shown();
        return shown ? Math.min(100, shown.macros.calories / shown.target_kcal * 100) : 0;
    });
    private loading?: Subscription;

    ngOnInit(): void {
        this.nutritionService.getMembers().subscribe({
            next: ({ members }) => {
                this.members.set(members);
                const user = this.session.user()?.toLowerCase();
                const last = Number(localStorage.getItem(LAST_PERSON));
                const person = members.find(member => member.id === last)
                    ?? members.find(member => member.name.toLowerCase() === user) ?? members[0];
                if (person) this.show(person.id, this.day());
            },
            error: (err) => this.report(err, 'Could not load the people'),
        });
    }

    protected show(person: number, day: string): void {
        if (!day || day > this.today()) return;
        if (person !== this.person() || day !== this.day()) {
            // The old day stays until the new one arrives, so the page does not jump.
            this.waiting.set(true);
            if (this.form().entry) this.resetForm();
        }
        this.person.set(person);
        this.day.set(day);
        localStorage.setItem(LAST_PERSON, String(person));
        this.loading?.unsubscribe();
        this.loading = this.diaryService.getDay(person, day).subscribe({
            next: (shown) => {
                this.waiting.set(false);
                this.shown.set(shown);
            },
            error: (err) => {
                if (this.waiting()) this.shown.set(null);
                this.waiting.set(false);
                this.report(err, 'Could not load the diary');
            },
        });
    }

    protected move(days: number): void {
        this.show(this.person()!, shiftDay(this.day(), days));
    }

    protected today(): string {
        return toDay();
    }

    protected weekday(day: string): string {
        return fromDay(day).toLocaleDateString(this.language.language(), { weekday: 'short' });
    }

    protected resetForm(entry: DiaryEntry | null = null): void {
        this.form.update(({ id }) => ({ id: id + 1, entry }));
    }

    protected edit(entry: DiaryEntry): void {
        this.picking.set(false);
        this.resetForm(entry);
        window.scrollTo({ top: 0 });
    }

    protected saveMeal(meal: DiaryMeal): void {
        const entry = this.form().entry;
        this.store(
            entry ? this.diaryService.change(entry.id, meal) : this.diaryService.add(this.person()!, this.day(), meal),
            entry ? 'Meal changed' : 'Added to the diary',
            () => this.resetForm(),
        );
    }

    protected addPortion({ recipeId, count, meal }: DiaryPortion): void {
        const person = this.person()!;
        const eating = { people: [person], meal, day: null, counts: [count] };
        this.addPicked(this.diaryService.addPortion(person, this.day(), recipeId, eating));
    }

    protected addAgain(meal: DiaryMeal): void {
        this.addPicked(this.diaryService.add(this.person()!, this.day(), meal));
    }

    protected addUsual(meal: EatenUsualMeal): void {
        this.addPicked(this.usualMealService.eat(this.person()!, this.day(), meal));
    }

    /** Keeps a meal of the diary as a usual one. */
    protected keep(entry: DiaryEntry): void {
        if (this.saving()) return;
        this.saving.set(true);
        const items = toStore(toEaten(entry.items));
        this.usualMealService.add({ title: entry.title, items, recipe_id: null, count: null }).subscribe({
            next: () => {
                this.saving.set(false);
                this.toastService.show(this.t('Saved to your usual meals'), 'success');
            },
            error: (err: HttpErrorResponse) => {
                this.saving.set(false);
                this.report(err, err.status === 409 ? 'There is already a usual meal with this name' : 'Could not save the meal');
            },
        });
    }

    private addPicked(request: Observable<DiaryEntry>): void {
        this.store(request, 'Added to the diary', () => this.picking.set(false));
    }

    protected repeat(entry: DiaryEntry): void {
        const items = toStore(toEaten(entry.items));
        const today = this.today();
        this.store(
            this.diaryService.add(this.person()!, today, {
                meal: mealNow(), title: entry.title, items, ...(entry.recipe_id ? { recipe_id: entry.recipe_id } : {}),
            }),
            'Added to today',
            () => this.day.set(today),
        );
    }

    protected remove(entry: DiaryEntry): void {
        if (!confirm(this.t('Remove {name}?', { name: entry.title }))) return;
        this.diaryService.remove(entry.id).subscribe({
            next: () => {
                if (this.form().entry?.id === entry.id) this.resetForm();
                this.reload();
            },
            error: (err) => this.report(err, 'Could not remove the meal'),
        });
    }

    private store(request: Observable<DiaryEntry>, message: Text, then: () => void): void {
        if (this.saving()) return;
        this.saving.set(true);
        request.subscribe({
            next: () => {
                this.saving.set(false);
                then();
                this.toastService.show(this.t(message), 'success');
                this.reload();
            },
            error: (err) => {
                this.saving.set(false);
                this.report(err, 'Could not save the meal');
            },
        });
    }

    protected reload(): void {
        this.show(this.person()!, this.day());
    }

    private report(err: unknown, problem: Text): void {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
    }
}
