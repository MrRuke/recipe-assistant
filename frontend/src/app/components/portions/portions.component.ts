import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, Observable, of, switchMap, tap } from 'rxjs';
import { NutritionService } from '../../api/nutrition.service';
import { SavedRecipe } from '../../api/models/all.i';
import { AdaptedPreview, Meal, Member, Portions } from '../../api/models/nutrition.i';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { IconComponent } from '../icon/icon.component';

/** Shares a dish with known calories between the people eating it. */
@Component({
    selector: 'app-portions',
    imports: [RouterLink, IconComponent],
    templateUrl: './portions.component.html',
    styleUrls: ['../../forms.css', './portions.component.css'],
})
export class PortionsComponent implements OnInit {
    private nutritionService = inject(NutritionService);
    private toastService = inject(ToastService);

    protected t = inject(LanguageService).t;
    favorite = input.required<SavedRecipe>();
    /** A new recipe was saved with amounts for these people. */
    adapted = output<SavedRecipe>();

    protected readonly meals: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];
    protected members = signal<Member[] | null>(null);
    protected eating = signal<number[]>([]);
    protected meal = signal<Meal>('dinner');
    protected cookedWeight = signal<number | null>(null);
    protected result = signal<Portions | null>(null);

    protected preview = signal<AdaptedPreview | null>(null);
    protected busy = signal(false);

    /** Whether the dish is noticeably too small or too large for the people eating. */
    protected canAdapt = computed(() => {
        const shared = this.result();
        return !!shared && (!!shared.leftover
            || shared.portions.some(portion => portion.macros.calories < portion.target_kcal * 0.98));
    });

    private question = computed(() => ({
        recipe: this.favorite(),
        eating: this.eating(),
        meal: this.meal(),
        weight: this.cookedWeight(),
    }));

    constructor() {
        // switchMap drops answers to questions that are no longer current.
        toObservable(this.question).pipe(
            tap(() => this.preview.set(null)),
            switchMap(({ recipe, eating, meal, weight }) => eating.length
                ? this.nutritionService.getPortions(recipe.id, eating, meal, weight).pipe(
                    catchError((err) => this.report(err, 'Could not work out the portions')))
                : of(null)),
            takeUntilDestroyed(),
        ).subscribe(result => this.result.set(result));
    }

    ngOnInit(): void {
        this.nutritionService.getMembers().subscribe({
            next: ({ members }) => {
                this.members.set(members);
                this.eating.set(members.map(member => member.id));
            },
            error: (err) => this.report(err, 'Could not load the people'),
        });
    }

    protected toggle(id: number): void {
        const eating = this.eating();
        this.eating.set(eating.includes(id) ? eating.filter(other => other !== id) : [...eating, id]);
    }

    protected setMeal(meal: string): void {
        this.meal.set(meal as Meal);
    }

    protected setWeight(grams: number): void {
        this.cookedWeight.set(grams > 0 ? grams : null);
    }

    protected showAdapted(): void {
        const asked = this.question();
        this.ask(
            this.nutritionService.previewAdapted(asked.recipe.id, asked.eating, asked.meal),
            'Could not work out the new amounts',
            // The choice may have changed while the answer was on its way.
            (preview) => { if (asked === this.question()) this.preview.set(preview); },
        );
    }

    protected saveAdapted(): void {
        const { recipe, eating, meal } = this.question();
        this.ask(
            this.nutritionService.saveAdapted(recipe.id, eating, meal),
            'Could not save the recipe',
            (saved) => {
                this.toastService.show(this.t('Saved as a new recipe. The original is unchanged.'), 'success');
                this.adapted.emit(saved);
            },
        );
    }

    private ask<T>(request: Observable<T>, problem: Text, then: (answer: T) => void): void {
        if (this.busy()) return;
        this.busy.set(true);
        request.subscribe({
            next: (answer) => {
                this.busy.set(false);
                then(answer);
            },
            error: (err) => {
                this.busy.set(false);
                this.report(err, problem);
            },
        });
    }

    private report(err: unknown, problem: Text) {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
        return of(null);
    }
}
