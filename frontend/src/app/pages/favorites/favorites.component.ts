import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { RecipeService } from '../../api/api.service';
import { SavedRecipe } from '../../api/models/all.i';
import { CardComponent } from '../../components/card.component/card.component';
import { IconComponent } from '../../components/icon/icon.component';
import { MacrosComponent } from '../../components/macros/macros.component';
import { NutritionDetailsComponent } from '../../components/nutrition-details/nutrition-details.component';
import { PortionsComponent } from '../../components/portions/portions.component';
import { ToShoppingComponent } from '../../components/to-shopping/to-shopping.component';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';

@Component({
    selector: 'app-favorites',
    imports: [
        CommonModule,
        FormsModule,
        RouterLink,

        CardComponent,
        IconComponent,
        MacrosComponent,
        NutritionDetailsComponent,
        PortionsComponent,
        ToShoppingComponent,
    ],
    templateUrl: './favorites.component.html',
    styleUrl: './favorites.component.css',
})
export class FavoritesComponent implements OnInit {
    private recipeService = inject(RecipeService);
    private cdr = inject(ChangeDetectorRef);
    private toastService = inject(ToastService);

    protected t = inject(LanguageService).t;
    favorites: SavedRecipe[] = [];
    selectedFavorite: SavedRecipe | null = null;
    showDeleteModal = false;
    recipeToDelete: SavedRecipe | null = null;

    ngOnInit() {
        this.loadFavorites();
    }

    protected loadFavorites(): void {
        this.recipeService.getFavorites().subscribe({
            next: (res) => {
                this.favorites = res.favorites;
                this.cdr.detectChanges();
            },
            error: (err) => {
                console.error(err);
                this.toastService.show(this.t('Could not load your recipes'), 'error');
            }
        });
    }

    protected viewFavoriteDetails(favorite: SavedRecipe): void {
        this.selectedFavorite = favorite;
    }

    protected updateFavorite(changed: SavedRecipe): void {
        this.selectedFavorite = changed;
        this.favorites = this.favorites.map(favorite => favorite.id === changed.id ? changed : favorite);
    }

    protected openAdapted(saved: SavedRecipe): void {
        this.favorites = [saved, ...this.favorites];
        this.selectedFavorite = saved;
        window.scrollTo({ top: 0 });
    }

    protected closeFavoriteDetails(): void {
        this.selectedFavorite = null;
        // A corrected food changes the calories of other recipes too.
        this.loadFavorites();
    }

    protected confirmDelete(fav: SavedRecipe): void {
        this.recipeToDelete = fav;
        this.showDeleteModal = true;
    }

    protected closeDeleteModal(): void {
        this.showDeleteModal = false;
        this.recipeToDelete = null;
    }

    protected deleteRecipe(): void {
        if (!this.recipeToDelete) return;

        this.recipeService.deleteFavorite(this.recipeToDelete.id).subscribe({
            next: () => {
                this.loadFavorites();
                this.closeDeleteModal();
                this.toastService.show(this.t('Recipe removed'), 'success');
            },
            error: (err) => {
                console.error(err);
                this.toastService.show(this.t('Could not remove the recipe'), 'error');
            }
        });
    }
}
