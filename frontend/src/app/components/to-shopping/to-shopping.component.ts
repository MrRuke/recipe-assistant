import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Recipe } from '../../api/models/all.i';
import { LanguageService } from '../../services/language.service';
import { ShoppingService } from '../../services/shopping.service';
import { ToastService } from '../../services/toast.service';
import { IconComponent } from '../icon/icon.component';

const AT_HOME = /^(вода|water)$/i;
const TO_TASTE = /вкус|taste/i;

/** Puts a recipe's ingredients on the shopping list, without what is at home. */
@Component({
    selector: 'app-to-shopping',
    imports: [IconComponent],
    templateUrl: './to-shopping.component.html',
    styleUrl: './to-shopping.component.css',
})
export class ToShoppingComponent {
    private shopping = inject(ShoppingService);
    private toastService = inject(ToastService);

    protected t = inject(LanguageService).t;
    recipe = input.required<Recipe>();
    protected open = linkedSignal({ source: this.recipe, computation: () => false });
    /** Whether to buy each ingredient, in the order of the recipe. */
    protected wanted = linkedSignal(() => this.recipe().ingredients.map(
        ({ name, amount }) => !AT_HOME.test(name.trim()) && !TO_TASTE.test(amount)));
    protected count = computed(() => this.wanted().filter(Boolean).length);
    protected busy = signal(false);

    protected toggle(index: number): void {
        this.wanted.update(wanted => wanted.map((value, other) => other === index ? !value : value));
    }

    protected send(): void {
        if (this.busy() || !this.count()) return;
        this.busy.set(true);
        const items = this.recipe().ingredients.filter((_, index) => this.wanted()[index])
            .map(({ name, amount }) => ({ name, amount }));
        this.shopping.add(items).subscribe({
            next: () => {
                this.busy.set(false);
                this.open.set(false);
                this.toastService.show(this.t('Added to the shopping list'), 'success');
            },
            error: (err) => {
                this.busy.set(false);
                console.error(err);
                this.toastService.show(this.t('Could not change the shopping list'), 'error');
            },
        });
    }
}
