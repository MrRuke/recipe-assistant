import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RecipeService } from '../../api/api.service';
import { CatalogGroup } from '../../api/models/all.i';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';

@Component({
    selector: 'app-catalog',
    imports: [RouterLink],
    templateUrl: './catalog.component.html',
    styleUrl: './catalog.component.css',
})
export class CatalogComponent implements OnInit {
    private recipeService = inject(RecipeService);
    private toastService = inject(ToastService);

    protected t = inject(LanguageService).t;
    protected catalog = signal<CatalogGroup[]>([]);

    ngOnInit() {
        this.loadCatalog();
    }

    loadCatalog() {
        this.recipeService.getCatalog().subscribe({
            next: (res) => this.catalog.set(res.catalog),
            error: (err) => {
                console.error('Error:', err);
                this.toastService.show(this.t('Could not load the catalog'), 'error');
            }
        });
    }
}
