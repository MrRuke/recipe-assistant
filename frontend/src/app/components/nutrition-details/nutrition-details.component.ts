import { Component, inject, input, output, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { NutritionService } from '../../api/nutrition.service';
import { SavedRecipe } from '../../api/models/all.i';
import { NutritionItem } from '../../api/models/nutrition.i';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { FoodPickerComponent } from '../food-picker/food-picker.component';

/** Shows how a dish's calories were counted and lets people correct any number. */
@Component({
    selector: 'app-nutrition-details',
    imports: [FoodPickerComponent],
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
    }

    /** Counts again with the corrected food. */
    protected useCorrection(): void {
        this.editing.set(null);
        this.calculate();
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
