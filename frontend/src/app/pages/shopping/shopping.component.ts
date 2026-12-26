import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { ShoppingItem } from '../../api/models/shopping.i';
import { IconComponent } from '../../components/icon/icon.component';
import { LanguageService } from '../../services/language.service';
import { ShoppingService } from '../../services/shopping.service';
import { ToastService } from '../../services/toast.service';

const REFRESH_MS = 5000;

/** The shared shopping list, for use in the shop. */
@Component({
    selector: 'app-shopping',
    imports: [IconComponent],
    templateUrl: './shopping.component.html',
    styleUrl: './shopping.component.css',
})
export class ShoppingComponent implements OnInit {
    private shopping = inject(ShoppingService);
    private toastService = inject(ToastService);
    private destroyRef = inject(DestroyRef);

    protected t = inject(LanguageService).t;
    protected items = this.shopping.items;
    protected offline = this.shopping.offline;
    protected hasTicked = computed(() => !!this.items()?.some(item => item.ticked));
    protected busy = signal(false);

    ngOnInit(): void {
        this.shopping.refresh();
        // The other person may be ticking things off in the same shop.
        const refresh = () => {
            if (document.visibilityState === 'visible') this.shopping.refresh();
        };
        const timer = setInterval(refresh, REFRESH_MS);
        document.addEventListener('visibilitychange', refresh);
        this.destroyRef.onDestroy(() => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', refresh);
        });
    }

    protected add(field: HTMLInputElement): void {
        const text = field.value.trim();
        if (!text) return;
        // "Coffee, 2 packs"
        const [, name, amount] = text.match(/^(.+?),\s*(\d.*)$/) ?? [null, text, ''];
        this.run(this.shopping.add([{ name, amount }]), () => field.value = '');
    }

    protected tick(item: ShoppingItem): void {
        this.shopping.tick(item.id, !item.ticked);
    }

    protected remove(item: ShoppingItem): void {
        this.run(this.shopping.remove(item.id));
    }

    protected removeTicked(): void {
        this.run(this.shopping.removeTicked());
    }

    private run(request: Observable<unknown>, then?: () => void): void {
        if (this.busy()) return;
        this.busy.set(true);
        request.subscribe({
            next: () => {
                this.busy.set(false);
                then?.();
            },
            error: (err) => {
                this.busy.set(false);
                console.error(err);
                this.toastService.show(this.t('Could not change the shopping list'), 'error');
            },
        });
    }
}
