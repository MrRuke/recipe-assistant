import { Component, inject, input, output, signal } from '@angular/core';
import { Observable, switchMap } from 'rxjs';
import { NutritionService } from '../../api/nutrition.service';
import { SavedRecipe } from '../../api/models/all.i';
import { FoodCorrection, NutritionItem, UsdaFood } from '../../api/models/nutrition.i';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';

/** Shows how a dish's calories were counted and lets people correct any number. */
@Component({
    selector: 'app-nutrition-details',
    templateUrl: './nutrition-details.component.html',
    styleUrls: ['../../forms.css', './nutrition-details.component.css'],
})
export class NutritionDetailsComponent {
    private nutritionService = inject(NutritionService);
    private toastService = inject(ToastService);

    protected t = inject(LanguageService).t;
    favorite = input.required<SavedRecipe>();
    changed = output<SavedRecipe>();

    protected busy = signal(false);
    /** The ingredient whose food is being replaced. */
    protected editing = signal<number | null>(null);
    protected found = signal<UsdaFood[] | null>(null);

    protected calculate(): void {
        this.run(
            this.nutritionService.calculate(this.favorite().id),
            'Could not calculate the calories. Try again in a moment.',
        );
    }

    protected correctGrams(index: number, item: NutritionItem, field: HTMLInputElement): void {
        const grams = field.valueAsNumber;
        if (!(grams >= 0)) {
            field.value = String(item.grams ?? '');
            return;
        }
        this.run(
            this.nutritionService.correctGrams(this.favorite().id, index, item.name, grams),
            'Could not save the grams',
            // A first amount can bring in a food that has not been looked up yet.
            (saved) => { if (!saved.nutrition) this.calculate(); },
        );
    }

    protected toggleEditing(index: number): void {
        this.editing.set(this.editing() === index ? null : index);
        this.found.set(null);
    }

    protected search(query: string): void {
        if (!query.trim()) return;
        this.nutritionService.searchFoods(query.trim()).subscribe({
            next: ({ foods }) => this.found.set(foods),
            error: (err) => this.report(err, 'Could not search the foods'),
        });
    }

    protected savePackage(name: string, fields: HTMLInputElement[]): void {
        const [kcal, protein_g, fat_g, carbs_g] = fields.map(field => field.valueAsNumber);
        const nutrients = [protein_g, fat_g, carbs_g];
        if (!(kcal >= 0 && kcal <= 900) || nutrients.some(value => !(value >= 0 && value <= 100))) {
            this.toastService.show(this.t('Fill in all four values per 100 g'), 'error');
            return;
        }
        this.correctFood({ name, kcal, protein_g, fat_g, carbs_g });
    }

    protected correctFood(food: FoodCorrection): void {
        const refresh = this.nutritionService.calculate(this.favorite().id);
        this.run(
            this.nutritionService.correctFood(food).pipe(switchMap(() => refresh)),
            'Could not save the food',
            () => this.editing.set(null),
        );
    }

    private run(request: Observable<SavedRecipe>, problem: Text, then?: (saved: SavedRecipe) => void): void {
        if (this.busy()) return;
        this.busy.set(true);
        request.subscribe({
            next: (saved) => {
                this.busy.set(false);
                this.changed.emit(saved);
                then?.(saved);
            },
            error: (err) => {
                this.busy.set(false);
                this.report(err, problem);
            },
        });
    }

    private report(err: unknown, problem: Text): void {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
    }
}
