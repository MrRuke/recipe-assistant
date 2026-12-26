import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RecipeService } from '../../api/api.service';
import { SavedRecipe } from '../../api/models/all.i';
import { DiaryMeal } from '../../api/models/diary.i';
import { UsualMeal } from '../../api/models/usual-meal.i';
import { UsualMealService } from '../../api/usual-meal.service';
import { IconComponent } from '../../components/icon/icon.component';
import { MealEntryComponent } from '../../components/meal-entry/meal-entry.component';
import { RecipeSetupComponent } from '../../components/recipe-setup/recipe-setup.component';
import { StepperComponent } from '../../components/stepper/stepper.component';
import { mealNow } from '../../services/day';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { ToastService } from '../../services/toast.service';

/** Meals prepared in advance, to pick from in the diary. */
@Component({
    selector: 'app-usual-meals',
    imports: [IconComponent, MealEntryComponent, RecipeSetupComponent, StepperComponent],
    templateUrl: './usual-meals.component.html',
    styleUrls: ['../../forms.css', './usual-meals.component.css'],
})
export class UsualMealsComponent implements OnInit {
    private usualMealService = inject(UsualMealService);
    private recipeService = inject(RecipeService);
    private toastService = inject(ToastService);
    private language = inject(LanguageService);

    protected t = this.language.t;
    protected meals = signal<UsualMeal[] | null>(null);
    /** The meal in the open form, or 'new'. */
    protected editing = signal<UsualMeal | 'new' | null>(null);
    protected saving = signal(false);

    protected recipes = signal<SavedRecipe[] | null>(null);
    private recipeId = signal<number | null>(null);
    protected count = signal(1);
    protected recipe = computed(() => this.recipes()?.find(({ id }) => id === this.recipeId()) ?? null);
    protected servings = computed(() => this.recipe()?.recipe_data.servings ?? null);
    protected dishKcal = computed(() => this.recipe()?.nutrition?.macros.calories || null);
    /** The chosen portions, once they can be counted. */
    protected base = computed(() => {
        const [recipe, servings, kcal] = [this.recipe(), this.servings(), this.dishKcal()];
        return recipe && servings && kcal
            ? { title: recipe.recipe_data.title, kcal: kcal * this.count() / servings } : null;
    });
    /** The saved name and foods, in the form the meal entry takes. */
    protected entry = computed(() => {
        const meal = this.editing();
        return meal && meal !== 'new' ? { title: meal.title, items: meal.items, meal: mealNow() } : null;
    });

    ngOnInit(): void {
        this.load();
    }

    protected open(meal: UsualMeal | null): void {
        const recipe = meal?.recipe;
        this.recipeId.set(recipe && !recipe.missing ? recipe.recipe_id : null);
        this.count.set(recipe?.count ?? 1);
        this.recipes.set(null);
        this.editing.set(meal ?? 'new');
        window.scrollTo({ top: 0 });
        this.recipeService.getFavorites().subscribe({
            next: ({ favorites }) => this.recipes.set(favorites),
            error: (err) => {
                this.editing.set(null);
                this.report(err, 'Could not load the list');
            },
        });
    }

    protected choose(id: string): void {
        this.recipeId.set(id ? Number(id) : null);
        this.count.set(1);
    }

    protected changeCount(by: number): void {
        this.count.update(count => Math.max(0.5, Math.min(count + by, this.servings() ?? 1)));
    }

    protected updateRecipe(changed: SavedRecipe): void {
        this.recipes.update(recipes => recipes!.map(recipe => recipe.id === changed.id ? changed : recipe));
    }

    protected save({ title, items }: DiaryMeal): void {
        const meal = this.editing();
        if (!meal || this.saving()) return;
        if (this.recipeId() !== null && !this.base()) {
            this.toastService.show(this.t('Complete the recipe first: it needs calories and a number of portions'), 'error');
            return;
        }
        const form = { title, items, recipe_id: this.recipeId(), count: this.recipeId() === null ? null : this.count() };
        this.saving.set(true);
        (meal === 'new' ? this.usualMealService.add(form) : this.usualMealService.change(meal.id, form)).subscribe({
            next: () => {
                this.saving.set(false);
                this.editing.set(null);
                this.load();
            },
            error: (err: HttpErrorResponse) => {
                this.saving.set(false);
                this.report(err, err.status === 409 ? 'There is already a usual meal with this name' : 'Could not save the meal');
            },
        });
    }

    protected remove(meal: UsualMeal): void {
        if (!confirm(this.t('Remove {name}?', { name: meal.title }))) return;
        this.usualMealService.remove(meal.id).subscribe({
            next: () => this.load(),
            error: (err) => this.report(err, 'Could not remove the meal'),
        });
    }

    protected round(value: number): number {
        return Math.round(value);
    }

    protected number(value: number): string {
        return value.toLocaleString(this.language.language());
    }

    private load(): void {
        this.usualMealService.getAll().subscribe({
            next: ({ usual_meals }) => this.meals.set(usual_meals),
            error: (err) => this.report(err, 'Could not load the list'),
        });
    }

    private report(err: unknown, problem: Text): void {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
    }
}
