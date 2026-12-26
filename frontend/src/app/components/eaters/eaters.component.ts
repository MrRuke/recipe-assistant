import { Component, inject, input, model } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Meal, Member } from '../../api/models/nutrition.i';
import { LanguageService } from '../../services/language.service';

/** Chooses who eats and which meal it is. */
@Component({
    selector: 'app-eaters',
    imports: [RouterLink],
    templateUrl: './eaters.component.html',
    styleUrls: ['../../forms.css', './eaters.component.css'],
})
export class EatersComponent {
    protected t = inject(LanguageService).t;
    members = input.required<Member[]>();
    eating = model.required<number[]>();
    meal = model.required<Meal>();
    /** Whether portions follow what each person has eaten today. */
    fit = model.required<boolean>();

    /** Whether to offer that choice. */
    showFit = input(true);

    protected readonly meals: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];

    protected toggle(id: number): void {
        const eating = this.eating();
        this.eating.set(eating.includes(id) ? eating.filter(other => other !== id) : [...eating, id]);
    }

    protected setMeal(meal: string): void {
        this.meal.set(meal as Meal);
    }
}
