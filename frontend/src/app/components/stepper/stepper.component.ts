import { Component, inject, input, output } from '@angular/core';
import { LanguageService } from '../../services/language.service';

/** A number of portions, changed by half a portion at a time. */
@Component({
    selector: 'app-stepper',
    template: `
    <button type="button" class="plain-btn icon-btn less" [disabled]="value() <= 0.5"
      [attr.aria-label]="t('Fewer portions for {name}', { name: name() })" (click)="changed.emit(-0.5)">−</button>
    <span class="count" aria-live="polite">{{ value().toLocaleString(language.language()) }}</span>
    <button type="button" class="plain-btn icon-btn more" [disabled]="!canAdd()"
      [attr.aria-label]="t('More portions for {name}', { name: name() })" (click)="changed.emit(0.5)">+</button>
    <ng-content />
  `,
    styles: `
    :host { display: flex; align-items: center; gap: 10px; margin: 6px 0; }
    button { font-size: 1.4rem; }
    .count { min-width: 2.4ch; font-size: 1.7rem; font-weight: 900; line-height: 1.25; text-align: center; }
  `,
})
export class StepperComponent {
    protected language = inject(LanguageService);
    protected t = this.language.t;
    value = input.required<number>();
    canAdd = input(true);
    /** Whose portions these are, for screen readers. */
    name = input.required<string>();
    changed = output<number>();
}
