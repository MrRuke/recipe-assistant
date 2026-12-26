import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, Observable, of, switchMap } from 'rxjs';
import { DiaryService } from '../../api/diary.service';
import { DiaryChoices, DiaryMeal, DiaryPortion, MealChoice, RecipeChoice } from '../../api/models/diary.i';
import { Meal } from '../../api/models/nutrition.i';
import { NutritionService } from '../../api/nutrition.service';
import { mealNow } from '../../services/day';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { ToastService } from '../../services/toast.service';
import { IconComponent } from '../icon/icon.component';
import { StepperComponent } from '../stepper/stepper.component';

const SHOWN_AT_FIRST = 6;

function plain(text: string): string {
    return text.trim().toLowerCase().replaceAll('ё', 'е');
}

/** Lets a person choose a saved recipe or an earlier meal. Emits it; does not store it. */
@Component({
    selector: 'app-dish-picker',
    imports: [IconComponent, StepperComponent],
    templateUrl: './dish-picker.component.html',
    styleUrl: './dish-picker.component.css',
})
export class DishPickerComponent {
    private diaryService = inject(DiaryService);
    private nutritionService = inject(NutritionService);
    private toastService = inject(ToastService);

    protected t = inject(LanguageService).t;
    memberId = input.required<number>();
    saving = input(false);
    portion = output<DiaryPortion>();
    repeated = output<DiaryMeal>();
    closed = output<void>();

    protected readonly mealNames: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];
    private choices = signal<DiaryChoices | null>(null);
    protected loading = computed(() => !this.choices());
    protected search = signal('');
    protected showAll = signal(false);
    /** The open dish: a recipe's id or an earlier meal's name. */
    protected selected = signal<number | string | null>(null);
    protected meal = signal<Meal>(mealNow());
    private chosenCount = signal<number | null>(null);
    protected busy = signal(false);

    protected recipes = computed(() => this.found(this.choices()?.recipes ?? []));
    protected meals = computed(() => this.found(this.choices()?.meals ?? []));
    protected isEmpty = computed(() => {
        const choices = this.choices();
        return !!choices && !choices.recipes.length && !choices.meals.length;
    });

    private version = signal(0);
    private question = computed(() => ({ person: this.memberId(), version: this.version() }));

    constructor() {
        let person: number | null = null;
        toObservable(this.question).pipe(
            switchMap(question => {
                if (question.person !== person) {
                    person = question.person;
                    this.choices.set(null);
                    this.selected.set(null);
                }
                return this.diaryService.getChoices(question.person).pipe(catchError((err) => {
                    this.report(err, 'Could not load the list');
                    return of(this.choices() ?? { recipes: [], meals: [] });
                }));
            }),
            takeUntilDestroyed(),
        ).subscribe(choices => this.choices.set(choices));
    }

    protected select(dish: RecipeChoice | MealChoice): void {
        const key = 'recipe_id' in dish ? dish.recipe_id : dish.title;
        this.selected.set(this.selected() === key ? null : key);
        this.chosenCount.set(null);
        this.meal.set('recipe_id' in dish ? mealNow() : dish.meal);
    }

    protected setMeal(meal: string): void {
        this.meal.set(meal as Meal);
    }

    protected count(recipe: RecipeChoice): number {
        return Math.min(this.chosenCount() ?? recipe.count ?? 1, recipe.servings ?? 1);
    }

    protected changeCount(recipe: RecipeChoice, by: number): void {
        const count = this.count(recipe) + by;
        if (count >= 0.5 && count <= (recipe.servings ?? 1)) this.chosenCount.set(count);
    }

    protected kcal({ dish_kcal, servings }: RecipeChoice, portions: number): number {
        return Math.round((dish_kcal ?? 0) * portions / (servings ?? 1));
    }

    protected addRecipe(recipe: RecipeChoice): void {
        if (this.saving()) return;
        this.portion.emit({ recipeId: recipe.recipe_id, count: this.count(recipe), meal: this.meal() });
    }

    protected addMeal({ title, items }: MealChoice): void {
        if (this.saving()) return;
        this.repeated.emit({ meal: this.meal(), title, items });
    }

    protected calculate(recipe: RecipeChoice): void {
        this.run(this.nutritionService.calculate(recipe.recipe_id), 'Could not calculate the calories. Try again in a moment.');
    }

    protected saveServings(recipe: RecipeChoice, field: HTMLInputElement): void {
        const servings = field.valueAsNumber;
        if (!Number.isInteger(servings) || servings < 1 || servings > 1000) {
            field.focus();
            return;
        }
        this.run(this.nutritionService.setServings(recipe.recipe_id, servings), 'Could not save the recipe');
    }

    private run(request: Observable<unknown>, problem: Text): void {
        if (this.busy()) return;
        this.busy.set(true);
        request.subscribe({
            next: () => {
                this.busy.set(false);
                this.version.update(version => version + 1);
            },
            error: (err) => {
                this.busy.set(false);
                this.report(err, problem);
            },
        });
    }

    private found<T extends { title: string }>(dishes: T[]): { shown: T[]; more: boolean } {
        const words = plain(this.search());
        const found = dishes.filter(({ title }) => plain(title).includes(words));
        const shown = words || this.showAll() ? found : found.slice(0, SHOWN_AT_FIRST);
        return { shown, more: shown.length < found.length };
    }

    private report(err: unknown, problem: Text): void {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
    }
}
