import { Component, inject, input } from '@angular/core';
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
    portions = input.required<Portions>();
}
