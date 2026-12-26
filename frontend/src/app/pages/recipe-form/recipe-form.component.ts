import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { RecipeService } from '../../api/api.service';
import { Ingredient, Recipe, RecipeForm } from '../../api/models/all.i';
import { Product } from '../../api/models/product.i';
import { ProductService } from '../../api/product.service';
import { IconComponent } from '../../components/icon/icon.component';
import { GrowDirective } from '../../components/grow.directive';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';

/** Writes a new recipe, or edits a saved one when the address has an id. */
@Component({
    selector: 'app-recipe-form',
    imports: [GrowDirective, ReactiveFormsModule, RouterLink, IconComponent],
    templateUrl: './recipe-form.component.html',
    styleUrl: '../../forms.css',
})
export class RecipeFormComponent implements OnInit {
    private recipeService = inject(RecipeService);
    private productService = inject(ProductService);
    private toastService = inject(ToastService);
    private router = inject(Router);
    private fb = inject(NonNullableFormBuilder);

    protected t = inject(LanguageService).t;
    protected readonly recipeId = inject(ActivatedRoute).snapshot.paramMap.get('id');
    protected busy = signal<'loading' | 'sorting' | 'saving' | null>(null);

    /** Offered while typing an ingredient. */
    protected products = signal<Product[]>([]);
    protected roughText = this.fb.control('');
    protected form = this.fb.group({
        title: '',
        servings: new FormControl<number | null>(null),
        prep_time_minutes: new FormControl<number | null>(null),
        ingredients: this.fb.array([this.ingredientRow()]),
        steps: this.fb.array([this.fb.control('')]),
        notes: '',
    });

    ngOnInit(): void {
        if (this.recipeId) this.load(Number(this.recipeId));
        this.productService.getAll().subscribe({
            next: ({ products }) => this.products.set(products),
            // The form works without the suggestions.
            error: (err) => console.error(err),
        });
    }

    protected addIngredient(): void {
        this.form.controls.ingredients.push(this.ingredientRow());
    }

    protected addStep(): void {
        this.form.controls.steps.push(this.fb.control(''));
    }

    protected fillFromText(): void {
        const text = this.roughText.value.trim();
        if (!text || this.busy()) return;
        if (this.hasContent() && !confirm(this.t('Replace what is already in the form?'))) return;

        this.busy.set('sorting');
        this.recipeService.parseRecipe(text).subscribe({
            next: (draft) => {
                this.fill(draft);
                this.busy.set(null);
            },
            error: (err) => {
                console.error(err);
                this.busy.set(null);
                this.toastService.show(this.t('Could not sort the text. You can still fill in the form yourself.'), 'error');
            }
        });
    }

    protected save(): void {
        if (this.busy()) return;
        const recipe = this.read();
        const problem = this.findProblem(recipe);
        if (problem) {
            this.toastService.show(problem, 'error');
            return;
        }

        this.busy.set('saving');
        const request = this.recipeId
            ? this.recipeService.updateRecipe(Number(this.recipeId), recipe)
            : this.recipeService.createRecipe(recipe);
        request.subscribe({
            next: () => {
                this.toastService.show(this.t('Recipe saved'), 'success');
                this.router.navigateByUrl('/favorites');
            },
            error: (err: HttpErrorResponse) => {
                console.error(err);
                this.busy.set(null);
                this.toastService.show(
                    this.t(err.status === 404 ? 'This recipe no longer exists' : 'Could not save the recipe'),
                    'error',
                );
            }
        });
    }

    private load(id: number): void {
        this.busy.set('loading');
        this.recipeService.getFavorites().subscribe({
            next: ({ favorites }) => {
                const saved = favorites.find(favorite => favorite.id === id);
                if (!saved) {
                    this.leave('This recipe no longer exists');
                    return;
                }
                this.fill(saved.recipe_data);
                this.busy.set(null);
            },
            error: (err) => {
                console.error(err);
                this.leave('Could not load the recipe');
            }
        });
    }

    private leave(message: Text): void {
        this.toastService.show(this.t(message), 'error');
        this.router.navigateByUrl('/favorites');
    }

    private fill(recipe: RecipeForm | Recipe): void {
        const { ingredients, steps } = this.form.controls;
        ingredients.clear();
        recipe.ingredients.forEach(item => ingredients.push(this.ingredientRow(item)));
        if (!ingredients.length) this.addIngredient();
        steps.clear();
        recipe.steps.forEach(step => steps.push(this.fb.control(step)));
        if (!steps.length) this.addStep();
        this.form.patchValue({
            title: recipe.title,
            servings: recipe.servings ?? null,
            prep_time_minutes: recipe.prep_time_minutes,
            notes: recipe.notes ?? '',
        });
    }

    /** The form's content without blank rows. */
    private read(): RecipeForm {
        const value = this.form.getRawValue();
        return {
            title: value.title.trim(),
            servings: value.servings,
            prep_time_minutes: value.prep_time_minutes,
            ingredients: value.ingredients
                .map(({ name, amount }) => ({ name: name.trim(), amount: amount.trim() }))
                .filter(({ name, amount }) => name || amount),
            steps: value.steps.map(step => step.trim()).filter(Boolean),
            notes: value.notes.trim(),
        };
    }

    private hasContent(): boolean {
        const { title, servings, prep_time_minutes, ingredients, steps, notes } = this.read();
        return !!(title || servings || prep_time_minutes || ingredients.length || steps.length || notes);
    }

    private findProblem(recipe: RecipeForm): string | null {
        if (!recipe.title) return this.t('Give the recipe a name');
        if (!recipe.ingredients.length) return this.t('Add at least one ingredient');
        const unnamed = recipe.ingredients.find(item => !item.name);
        if (unnamed) return this.t('Name the ingredient for "{amount}"', { amount: unnamed.amount });
        const numbers = [recipe.servings, recipe.prep_time_minutes];
        if (numbers.some(n => n !== null && (!Number.isInteger(n) || n < 1))) {
            return this.t('People and minutes must be whole numbers above zero');
        }
        return null;
    }

    private ingredientRow(item: Ingredient = { name: '', amount: '' }) {
        return this.fb.group({ name: item.name, amount: item.amount });
    }
}
