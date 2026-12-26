import { Component, inject, input, output } from '@angular/core';
import { Portions } from '../../api/models/nutrition.i';
import { LanguageService } from '../../services/language.service';

/** Shows how much of the dish each person gets. */
@Component({
    selector: 'app-plates',
    templateUrl: './plates.component.html',
    styleUrl: './plates.component.css',
})
export class PlatesComponent {
    protected t = inject(LanguageService).t;
    protected readonly Math = Math;
    portions = input.required<Portions>();
    /** People whose portion is already in the diary; null hides the buttons. */
    logged = input<number[] | null>(null);
    ate = output<number>();
}
