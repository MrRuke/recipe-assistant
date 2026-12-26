import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RecipeService } from '../../api/api.service';
import { PortionedRecipe, RecipeChoice, SavedRecipe } from '../../api/models/all.i';
import { Meal, Member } from '../../api/models/nutrition.i';
import { NutritionService } from '../../api/nutrition.service';
import { CardComponent } from '../../components/card.component/card.component';
import { EatersComponent } from '../../components/eaters/eaters.component';
import { GrowDirective } from '../../components/grow.directive';
import { IconComponent } from '../../components/icon/icon.component';
import { NutritionDetailsComponent } from '../../components/nutrition-details/nutrition-details.component';
import { PlatesComponent } from '../../components/plates/plates.component';
import { PortionsComponent } from '../../components/portions/portions.component';
import { ToastService } from '../../services/toast.service';
import { toDay } from '../../services/day';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';

/** Asks for a recipe and shows it with each person's portion. */
@Component({
    selector: 'app-generator',
    imports: [
        GrowDirective,
        FormsModule,
        CardComponent,
        EatersComponent,
        IconComponent,
        NutritionDetailsComponent,
        PlatesComponent,
        PortionsComponent,
    ],
    templateUrl: './generator.component.html',
    styleUrl: './generator.component.css',
})
export class GeneratorComponent implements OnInit {
    private recipeService = inject(RecipeService);
    private nutritionService = inject(NutritionService);
    private toastService = inject(ToastService);

    protected t = inject(LanguageService).t;
    /** Fill the search box when clicked; nothing is sent until the person asks for the recipe. */
    protected readonly ideas: Text[] = [
        'Chicken with vegetables',
        'A warm vegetable soup',
        'Something quick with eggs',
        'Baked fish',
    ];
    protected members = signal<Member[] | null>(null);
    protected eating = signal<number[]>([]);
    protected meal = signal<Meal>('dinner');

    protected fit = signal(true);

    protected isLoading = signal(false);
    protected isSaving = signal(false);
    protected searchQuery = signal('');
    protected refinementQuery = signal('');
    protected revisionsLeft = signal(2);

    protected written = signal<PortionedRecipe | null>(null);
    protected saved = signal<SavedRecipe | null>(null);
    protected current = computed(() => this.saved() ?? this.written());
    /** What the recipe on the page was written for; the boxes above may have changed since. */
    protected writtenFor = signal<RecipeChoice>({ query: '', member_ids: [], meal: 'dinner', day: null });

    ngOnInit(): void {
        this.nutritionService.getMembers().subscribe({
            next: ({ members }) => {
                this.members.set(members);
                this.eating.set(members.map(member => member.id));
            },
            error: (err) => this.report(err, 'Could not load the people'),
        });
    }

    protected generateRecipe(): void {
        const query = this.searchQuery().trim();
        if (!query || this.isLoading()) return;
        const choice = { query, ...this.choice() };
        this.isLoading.set(true);
        this.written.set(null);
        this.saved.set(null);
        this.revisionsLeft.set(2);

        this.recipeService.generateRecipe(choice).subscribe({
            next: (recipe) => this.show(recipe, choice, 'Recipe generated!'),
            error: (err) => this.report(err, 'Error generating recipe'),
        });
    }

    protected refineRecipe(): void {
        const written = this.written();
        const refinement = this.refinementQuery().trim();
        if (!written || !refinement || this.revisionsLeft() <= 0) return;
        const choice = { query: this.writtenFor().query, ...this.choice() };
        this.isLoading.set(true);

        this.recipeService.refineRecipe(written.recipe_data, refinement, choice).subscribe({
            next: (recipe) => {
                this.revisionsLeft.update(left => left - 1);
                this.refinementQuery.set('');
                this.show(recipe, choice, 'Recipe updated!');
            },
            error: (err) => this.report(err, 'Could not update the recipe'),
        });
    }

    protected saveRecipe(): void {
        const written = this.written();
        if (!written || this.isSaving()) return;
        this.isSaving.set(true);

        this.recipeService.saveRecipe(this.writtenFor().query, written.recipe_data).subscribe({
            next: (saved) => {
                this.isSaving.set(false);
                // Another recipe may have been asked for in the meantime.
                if (this.written() === written) this.saved.set(saved);
                this.toastService.show(this.t('Recipe saved'), 'success');
            },
            error: (err) => this.report(err, 'Could not save the recipe'),
        });
    }

    private choice() {
        return { member_ids: this.eating(), meal: this.meal(), day: this.fit() ? toDay() : null };
    }

    private show(recipe: PortionedRecipe, choice: RecipeChoice, message: Text): void {
        this.written.set(recipe);
        this.writtenFor.set(choice);
        this.isLoading.set(false);
        this.toastService.show(this.t(message), 'success');
    }

    private report(err: unknown, problem: Text): void {
        console.error(err);
        this.isLoading.set(false);
        this.isSaving.set(false);
        this.toastService.show(this.t(problem), 'error');
    }
}
