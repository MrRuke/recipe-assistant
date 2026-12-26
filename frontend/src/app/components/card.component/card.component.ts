import { Component, input } from '@angular/core';
import { Recipe } from '../../api/models/all.i';
import { Nutrition } from '../../api/models/nutrition.i';

@Component({
    selector: 'app-card',
    imports: [],
    templateUrl: './card.component.html',
    styleUrl: './card.component.css',
})
export class CardComponent {
    public recipe = input.required<Recipe>();
    /** Calculated values; they replace the recipe's own AI estimate. */
    public nutrition = input<Nutrition | null>(null);
}
