import { ChangeDetectorRef, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { RecipeService } from '../../api/api.service';
import { Recipe } from '../../api/models/all.i';
import { CardComponent } from '../../components/card.component/card.component';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';

@Component({
    selector: 'app-generator',
    imports: [
        FormsModule,
        CardComponent,
    ],
    templateUrl: './generator.component.html',
    styleUrl: './generator.component.css',
})
export class GeneratorComponent {
    private recipeService = inject(RecipeService);
    private cdr = inject(ChangeDetectorRef);

    protected t = inject(LanguageService).t;
    /** Fill the search box when clicked; nothing is sent until the person asks for the recipe. */
    protected readonly ideas: Text[] = [
        'A chicken dinner under 400 kcal',
        'A warm vegetable soup',
        'A quick breakfast with eggs',
        'Baked fish for two',
    ];
    protected isLoading = signal(false);
    protected isSaved = signal(false);

    protected currentRecipe = signal<Recipe | null>(null);

    protected searchQuery = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('q') ?? '');
    protected refinementQuery= signal('');
    protected revisionsLeft = signal(2);

    private originalQuery = signal<string | undefined>(undefined);

    private toastService = inject(ToastService);

    protected generateRecipe(): void {
        if (!this.searchQuery().trim()) return;
        this.toastService.show(this.t('Generating recipe...'));
        this.isLoading.set(true);
        this.currentRecipe.set(null);
        this.isSaved.set(false);
        this.revisionsLeft.set(2);
        this.originalQuery.set(this.searchQuery());

        this.recipeService.generateRecipe(this.searchQuery()).subscribe({
            next: (recipe) => {
                this.currentRecipe.set(recipe);
                this.isLoading.set(false);
                this.cdr.detectChanges();
                this.toastService.show(this.t('Recipe generated!'), 'success');
            },
            error: (err) => {
                console.error('Error:', err);
                this.isLoading.set(false);
                this.toastService.show(this.t('Error generating recipe'), 'error');
            }
        });
    }

    protected refineRecipe(): void {
        if (!this.refinementQuery().trim() || !this.currentRecipe() || this.revisionsLeft() <= 0) return;

        this.isLoading.set(true);
        this.recipeService.refineRecipe(this.currentRecipe()!, this.refinementQuery()).subscribe({
            next: (updatedRecipe) => {
                this.currentRecipe.set(updatedRecipe);
                this.revisionsLeft.set(this.revisionsLeft() - 1);
                this.refinementQuery.set('');
                this.isLoading.set(false);
                this.toastService.show(this.t('Recipe updated!'), 'success');
            },
            error: (err) => {
                console.error('Error:', err);
                this.isLoading.set(false);
                this.toastService.show(this.t('Could not update the recipe'), 'error');
            }
        });
    }

    protected saveRecipe(): void {
        if (!this.currentRecipe()) return;

        this.recipeService.saveRecipe(this.originalQuery()!, this.currentRecipe()!).subscribe({
            next: () => {
                this.isSaved.set(true);
                this.toastService.show(this.t('Recipe saved'), 'success');
            },
            error: (err) => {
                console.error('Error:', err);
                this.toastService.show(this.t('Could not save the recipe'), 'error');
            }
        });
    }
}
