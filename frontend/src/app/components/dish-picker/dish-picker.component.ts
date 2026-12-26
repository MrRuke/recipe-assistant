import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of, switchMap } from 'rxjs';
import { DiaryService } from '../../api/diary.service';
import { DiaryChoices, DiaryMeal, DiaryPortion, MealChoice, RecipeChoice } from '../../api/models/diary.i';
import { Meal } from '../../api/models/nutrition.i';
import { EatenUsualMeal, UsualMeal } from '../../api/models/usual-meal.i';
import { mealNow } from '../../services/day';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { ToastService } from '../../services/toast.service';
import { IconComponent } from '../icon/icon.component';
import { RecipeSetupComponent } from '../recipe-setup/recipe-setup.component';
import { StepperComponent } from '../stepper/stepper.component';

const SHOWN_AT_FIRST = 6;

function plain(text: string): string {
    return text.trim().toLowerCase().replaceAll('ё', 'е');
}

/** Lets a person choose a usual meal, a saved recipe or an earlier meal. Emits it; does not store it. */
@Component({
    selector: 'app-dish-picker',
    imports: [RouterLink, IconComponent, RecipeSetupComponent, StepperComponent],
    templateUrl: './dish-picker.component.html',
    styleUrl: './dish-picker.component.css',
})
export class DishPickerComponent {
    private diaryService = inject(DiaryService);
    private toastService = inject(ToastService);

    protected t = inject(LanguageService).t;
    memberId = input.required<number>();
    saving = input(false);
    usual = output<EatenUsualMeal>();
    portion = output<DiaryPortion>();
    repeated = output<DiaryMeal>();
    closed = output<void>();

    protected readonly mealNames: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];
    private choices = signal<DiaryChoices | null>(null);
    protected loading = computed(() => !this.choices());
    protected search = signal('');
    protected showAll = signal(false);
    /** The open dish: a recipe's id, an earlier meal's name, or `usual-` and an id. */
    protected selected = signal<number | string | null>(null);
    protected meal = signal<Meal>(mealNow());
    private chosenCount = signal<number | null>(null);
    /** Today's grams of each food in the open usual meal. */
    private grams = signal<number[]>([]);

    protected usualMeals = computed(() => this.found(this.choices()?.usual ?? []));
    protected recipes = computed(() => this.found(this.choices()?.recipes ?? []));
    protected meals = computed(() => this.found(this.choices()?.meals ?? []));
    protected isEmpty = computed(() => {
        const choices = this.choices();
        return !!choices && !choices.usual.length && !choices.recipes.length && !choices.meals.length;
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
                    return of(this.choices() ?? { usual: [], recipes: [], meals: [] });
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

    protected selectUsual(usual: UsualMeal): void {
        const key = this.usualKey(usual);
        this.selected.set(this.selected() === key ? null : key);
        this.chosenCount.set(null);
        this.grams.set(usual.items.map(item => item.grams ?? 0));
        this.meal.set(mealNow());
    }

    protected usualKey({ id }: UsualMeal): string {
        return `usual-${id}`;
    }

    protected setGrams(index: number, field: HTMLInputElement): void {
        const grams = Math.min(5000, Math.max(0, field.valueAsNumber || 0));
        this.grams.update(all => all.map((old, other) => other === index ? grams : old));
    }

    protected usualKcal({ recipe, items }: UsualMeal): number {
        const foods = items.reduce((sum, { food }, n) => sum + (food?.kcal ?? 0) * this.grams()[n] / 100, 0);
        return Math.round(foods + (recipe ? (recipe.dish_kcal ?? 0) * this.count(recipe) / (recipe.servings ?? 1) : 0));
    }

    /** Whether anything is left of it after setting foods to zero. */
    protected hasFood({ recipe }: UsualMeal): boolean {
        return !!recipe || this.grams().some(grams => grams > 0);
    }

    protected addUsual({ id, recipe }: UsualMeal): void {
        if (this.saving()) return;
        this.usual.emit({ id, meal: this.meal(), count: recipe && this.count(recipe), grams: this.grams() });
    }

    protected setMeal(meal: string): void {
        this.meal.set(meal as Meal);
    }

    protected count(recipe: Pick<RecipeChoice, 'count' | 'servings'>): number {
        return Math.min(this.chosenCount() ?? recipe.count ?? 1, recipe.servings ?? 1);
    }

    protected changeCount(recipe: Pick<RecipeChoice, 'count' | 'servings'>, by: number): void {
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

    protected reload(): void {
        this.version.update(version => version + 1);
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
