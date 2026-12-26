import { Component, computed, inject, input } from '@angular/core';
import { Macros } from '../../api/models/all.i';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';

/** Protein, fat and carbs in grams, with a bar showing the share of calories each one gives. */
@Component({
    selector: 'app-macros',
    template: `
    <div class="bar" aria-hidden="true">
      @for (part of parts(); track part.kind) {
        @if (part.kcal > 0) {
          <span [class]="part.kind" [style.flex-grow]="part.kcal"></span>
        }
      }
    </div>
    <div class="parts">
      @for (part of parts(); track part.kind) {
        <div>
          <span class="name"><i [class]="part.kind"></i>{{ t(part.name) }}</span>
          <strong>{{ part.grams }} {{ t('g') }}</strong>
        </div>
      }
    </div>
  `,
    styleUrl: './macros.component.css',
})
export class MacrosComponent {
    protected t = inject(LanguageService).t;
    readonly macros = input.required<Macros>();

    protected parts = computed(() => {
        const { protein_g, fat_g, carbs_g } = this.macros();
        const parts: { name: Text; kind: string; grams: number; kcal: number }[] = [
            { name: 'Protein', kind: 'protein', grams: protein_g, kcal: protein_g * 4 },
            { name: 'Fat', kind: 'fat', grams: fat_g, kcal: fat_g * 9 },
            { name: 'Carbs', kind: 'carbs', grams: carbs_g, kcal: carbs_g * 4 },
        ];
        return parts;
    });
}
