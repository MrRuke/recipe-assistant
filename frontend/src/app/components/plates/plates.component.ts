import { Component, inject, input, output } from '@angular/core';
import { Portions } from '../../api/models/nutrition.i';
import { LanguageService } from '../../services/language.service';
import { StepperComponent } from '../stepper/stepper.component';

/** Shows how much of the dish each person gets. */
@Component({
    selector: 'app-plates',
    imports: [StepperComponent],
    templateUrl: './plates.component.html',
    styleUrl: './plates.component.css',
})
export class PlatesComponent {
    private language = inject(LanguageService);
    protected t = this.language.t;
    protected readonly Math = Math;
    portions = input.required<Portions>();
    /** People whose portion is already in the diary; null hides the buttons. */
    logged = input<number[] | null>(null);
    ate = output<number>();
    /** Portions by person id when people count them; null when the dish is shared by targets. */
    counts = input<Record<number, number> | null>(null);
    /** Whether the dish has another half portion to give. */
    canAddMore = input(false);
    countChanged = output<{ person: number; by: number }>();

    /** "about 340 g" while the weight of the dish is a guess. */
    protected grams(value: number): string {
        return this.t(this.portions().cooked?.estimated ? 'about {n} g' : '{n} g', { n: this.number(value) });
    }

    protected number(value: number): string {
        return value.toLocaleString(this.language.language());
    }
}
