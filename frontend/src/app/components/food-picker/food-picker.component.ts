import { Component, inject, input, output, signal } from '@angular/core';
import { Food, FoodCorrection, UsdaFood } from '../../api/models/nutrition.i';
import { NutritionService } from '../../api/nutrition.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { ToastService } from '../../services/toast.service';

/** Replaces the values of one food, from the USDA database or the package. */
@Component({
    selector: 'app-food-picker',
    templateUrl: './food-picker.component.html',
    styleUrls: ['../../forms.css', './food-picker.component.css'],
})
export class FoodPickerComponent {
    private nutritionService = inject(NutritionService);
    private toastService = inject(ToastService);

    protected t = inject(LanguageService).t;
    name = input.required<string>();
    corrected = output<Food>();

    protected busy = signal(false);
    protected found = signal<UsdaFood[] | null>(null);

    protected search(query: string): void {
        if (!query.trim()) return;
        this.nutritionService.searchFoods(query.trim()).subscribe({
            next: ({ foods }) => this.found.set(foods),
            error: (err) => this.report(err, 'Could not search the foods'),
        });
    }

    protected savePackage(fields: HTMLInputElement[]): void {
        const [kcal, protein_g, fat_g, carbs_g] = fields.map(field => field.valueAsNumber);
        const nutrients = [protein_g, fat_g, carbs_g];
        if (!(kcal >= 0 && kcal <= 900) || nutrients.some(value => !(value >= 0 && value <= 100))) {
            this.toastService.show(this.t('Fill in all four values per 100 g'), 'error');
            return;
        }
        this.correct({ name: this.name(), kcal, protein_g, fat_g, carbs_g });
    }

    protected correct(food: FoodCorrection): void {
        if (this.busy()) return;
        this.busy.set(true);
        this.nutritionService.correctFood(food).subscribe({
            next: (saved) => {
                this.busy.set(false);
                this.corrected.emit(saved);
            },
            error: (err) => {
                this.busy.set(false);
                this.report(err, 'Could not save the food');
            },
        });
    }

    private report(err: unknown, problem: Text): void {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
    }
}
