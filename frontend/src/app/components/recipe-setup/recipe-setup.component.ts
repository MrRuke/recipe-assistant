import { Component, inject, input, output, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { SavedRecipe } from '../../api/models/all.i';
import { NutritionService } from '../../api/nutrition.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { ToastService } from '../../services/toast.service';

/** Asks for what a recipe still needs before its portions can be counted. */
@Component({
    selector: 'app-recipe-setup',
    template: `
    @if (!counted()) {
    <button type="button" class="calculate" [disabled]="busy()" (click)="calculate()">
        {{ t(busy() ? 'Calculating...' : 'Calculate calories') }}</button>
    } @else {
    <form novalidate (submit)="$event.preventDefault(); saveServings(servings)">
        <label for="servings">{{ t('How many portions does it make?') }}</label>
        <input id="servings" class="servings" type="number" min="1" max="1000" step="1" #servings>
        <button type="submit" class="save-servings" [disabled]="busy()">{{ t('Save') }}</button>
    </form>
    }
  `,
    styles: `
    :host { display: block; }
    form { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }
    label { flex: 1 1 100%; }
    .servings { flex: 1 1 90px; }
    @media (max-width: 640px) { .calculate { width: 100%; } }
  `,
})
export class RecipeSetupComponent {
    private nutritionService = inject(NutritionService);
    private toastService = inject(ToastService);

    protected t = inject(LanguageService).t;
    recipeId = input.required<number>();
    /** Its calories are known; only the number of portions is missing. */
    counted = input.required<boolean>();
    changed = output<SavedRecipe>();
    protected busy = signal(false);

    protected calculate(): void {
        this.run(this.nutritionService.calculate(this.recipeId()), 'Could not calculate the calories. Try again in a moment.');
    }

    protected saveServings(field: HTMLInputElement): void {
        const servings = field.valueAsNumber;
        if (!Number.isInteger(servings) || servings < 1 || servings > 1000) {
            field.focus();
            return;
        }
        this.run(this.nutritionService.setServings(this.recipeId(), servings), 'Could not save the recipe');
    }

    private run(request: Observable<SavedRecipe>, problem: Text): void {
        if (this.busy()) return;
        this.busy.set(true);
        request.subscribe({
            next: (recipe) => {
                this.busy.set(false);
                this.changed.emit(recipe);
            },
            error: (err) => {
                this.busy.set(false);
                console.error(err);
                this.toastService.show(this.t(problem), 'error');
            },
        });
    }
}
