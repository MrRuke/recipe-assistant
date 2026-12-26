import { Component, computed, inject, input } from '@angular/core';
import { Recipe } from '../../api/models/all.i';
import { Nutrition } from '../../api/models/nutrition.i';
import { LanguageService } from '../../services/language.service';
import { IconComponent } from '../icon/icon.component';
import { MacrosComponent } from '../macros/macros.component';

const AMOUNT = /\d\s*(г|гр|кг|мл|л|шт|зубч\S*|(ст|ч)\.?\s*л|g|kg|ml|l|tbsp|tsp|cups?|cloves?)(?![\p{L}])/iu;

@Component({
    selector: 'app-card',
    imports: [IconComponent, MacrosComponent],
    templateUrl: './card.component.html',
    styleUrl: './card.component.css',
})
export class CardComponent {
    protected t = inject(LanguageService).t;
    public recipe = input.required<Recipe>();
    /** Calculated values; they replace the recipe's own AI estimate. */
    public nutrition = input<Nutrition | null>(null);

    /** Adapting changes the ingredient list only, so amounts written in the steps are outdated. */
    protected hasOldAmounts = computed(() => {
        const { adapted, steps } = this.recipe();
        return !!adapted && steps.some(step => AMOUNT.test(step));
    });
}
