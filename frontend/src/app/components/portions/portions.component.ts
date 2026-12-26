import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of, switchMap } from 'rxjs';
import { NutritionService } from '../../api/nutrition.service';
import { SavedRecipe } from '../../api/models/all.i';
import { Meal, Member, Portions } from '../../api/models/nutrition.i';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';

/** Shares a dish with known calories between the people eating it. */
@Component({
    selector: 'app-portions',
    imports: [RouterLink],
    templateUrl: './portions.component.html',
    styleUrls: ['../../forms.css', './portions.component.css'],
})
export class PortionsComponent implements OnInit {
    private nutritionService = inject(NutritionService);
    private toastService = inject(ToastService);

    protected t = inject(LanguageService).t;
    favorite = input.required<SavedRecipe>();

    protected readonly meals: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];
    protected members = signal<Member[] | null>(null);
    protected eating = signal<number[]>([]);
    protected meal = signal<Meal>('dinner');
    protected cookedWeight = signal<number | null>(null);
    protected result = signal<Portions | null>(null);

    private question = computed(() => ({
        recipe: this.favorite(),
        eating: this.eating(),
        meal: this.meal(),
        weight: this.cookedWeight(),
    }));

    constructor() {
        // switchMap drops answers to questions that are no longer current.
        toObservable(this.question).pipe(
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

    private report(err: unknown, problem: Text) {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
        return of(null);
    }
}
