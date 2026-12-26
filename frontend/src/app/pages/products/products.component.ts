import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { Label } from '../../api/models/label.i';
import { Product } from '../../api/models/product.i';
import { ProductService } from '../../api/product.service';
import { IconComponent } from '../../components/icon/icon.component';
import { LabelPhotoComponent } from '../../components/label-photo/label-photo.component';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { ToastService } from '../../services/toast.service';

const NUMBERS = ['kcal', 'protein_g', 'fat_g', 'carbs_g'] as const;

/** Foods the household buys, with the calories from their labels. */
@Component({
    selector: 'app-products',
    imports: [ReactiveFormsModule, IconComponent, LabelPhotoComponent],
    templateUrl: './products.component.html',
    styleUrls: ['../../forms.css', './products.component.css'],
})
export class ProductsComponent implements OnInit {
    private productService = inject(ProductService);
    private toastService = inject(ToastService);
    private fb = inject(NonNullableFormBuilder);

    protected t = inject(LanguageService).t;
    protected products = signal<Product[] | null>(null);
    /** The open form: a product's id, or 'new'. */
    protected editing = signal<number | 'new' | null>(null);
    protected saving = signal(false);
    protected form = this.fb.group({
        name: '',
        kcal: new FormControl<number | null>(null),
        per_g: new FormControl<number | null>(100),
        protein_g: new FormControl<number | null>(null),
        fat_g: new FormControl<number | null>(null),
        carbs_g: new FormControl<number | null>(null),
        words: '',
    });

    ngOnInit(): void {
        this.load();
    }

    protected open(product: Product | null): void {
        this.form.reset({ per_g: 100 });
        if (product) {
            // Estimated values stay open, so that they follow the calories.
            const known = product.macros_source === 'own';
            this.form.patchValue({
                name: product.name,
                kcal: product.kcal,
                protein_g: known ? product.protein_g : null,
                fat_g: known ? product.fat_g : null,
                carbs_g: known ? product.carbs_g : null,
                words: product.words.join(', '),
            });
        }
        this.editing.set(product?.id ?? 'new');
    }

    /** Fills the form from a label, except for what somebody typed. */
    protected fill(label: Label): void {
        const fields = this.form.controls;
        const isNew = this.editing() === 'new';
        if (fields.name.pristine && (isNew || !fields.name.value) && label.name) fields.name.setValue(label.name);
        if (fields.words.pristine && (isNew || !fields.words.value)) fields.words.setValue(this.free(label.words).join(', '));
        // The front of a package has no values, so those of the form stay.
        if (NUMBERS.every(name => label[name] === null)) return;
        const typed = fields.per_g.dirty || NUMBERS.some(name => fields[name].dirty);
        if (!typed) fields.per_g.setValue(label.per_g);
        // All values in the form are for one weight, also when part of them was typed.
        const share = (fields.per_g.value || label.per_g) / label.per_g;
        for (const name of NUMBERS) {
            const value = label[name];
            if (fields[name].pristine) fields[name].setValue(value === null ? null : Math.round(value * share * 10) / 10);
        }
    }

    /** Leaves out words of other products: saving would take them away without a question. */
    private free(words: string[]): string[] {
        const key = (word: string) => word.toLowerCase().replaceAll('ё', 'е');
        const others = (this.products() ?? []).filter(product => product.id !== this.editing());
        const taken = new Set(others.flatMap(({ name, words }) => [name, ...words]).map(key));
        return words.filter(word => !taken.has(key(word)));
    }

    protected save(): void {
        const { name, kcal, per_g, words, ...macros } = this.form.getRawValue();
        const id = this.editing();
        if (this.saving() || id === null) return;
        if (!name.trim() || kcal === null || !per_g) {
            this.toastService.show(this.t('Fill in the name and the calories'), 'error');
            return;
        }
        const product = {
            name: name.trim(), kcal, per_g, ...macros,
            words: words.split(',').map(word => word.trim()).filter(Boolean),
        };
        this.run(id === 'new' ? this.productService.add(product) : this.productService.change(id, product));
    }

    protected remove(product: Product): void {
        if (!confirm(this.t('Remove {name}?', { name: product.name }))) return;
        this.run(this.productService.remove(product.id));
    }

    private run(request: Observable<unknown>): void {
        if (this.saving()) return;
        this.saving.set(true);
        request.subscribe({
            next: () => {
                this.saving.set(false);
                this.editing.set(null);
                this.load();
            },
            error: (err: HttpErrorResponse) => {
                this.saving.set(false);
                this.report(err, err.status === 409 ? 'There is already a product with this name'
                    : err.status === 422 ? 'No food has that much. Check the numbers and the weight.'
                        : 'Could not save the product');
            },
        });
    }

    private load(): void {
        this.productService.getAll().subscribe({
            next: ({ products }) => this.products.set(products),
            error: (err) => this.report(err, 'Could not load the products'),
        });
    }

    private report(err: unknown, problem: Text): void {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
    }
}
