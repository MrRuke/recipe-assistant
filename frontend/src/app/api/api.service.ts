import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { CatalogGroup, Recipe, RecipeForm, SavedRecipe } from './models/all.i';

@Injectable({
    providedIn: 'root'
})
export class RecipeService {
    private apiUrl = '/api/recipes';

    constructor(private http: HttpClient) { }

    generateRecipe(query: string): Observable<Recipe> {
        return this.http.post<Recipe>(`${this.apiUrl}/generate`, { query });
    }

    refineRecipe(currentRecipe: Recipe, refinement: string): Observable<Recipe> {
        return this.http.post<Recipe>(`${this.apiUrl}/refine`, {
            current_recipe: currentRecipe,
            refinement: refinement
        });
    }
    saveRecipe(originalQuery: string, recipeData: Recipe): Observable<unknown> {
        return this.http.post(`${this.apiUrl}/save`, {
            original_query: originalQuery,
            recipe_data: recipeData
        });
    }

    /** Sorts rough notes into the form's fields. Saves nothing. */
    parseRecipe(text: string): Observable<RecipeForm> {
        return this.http.post<RecipeForm>(`${this.apiUrl}/parse`, { text });
    }

    createRecipe(recipe: RecipeForm): Observable<SavedRecipe> {
        return this.http.post<SavedRecipe>(`${this.apiUrl}/own`, recipe);
    }

    updateRecipe(id: number, recipe: RecipeForm): Observable<SavedRecipe> {
        return this.http.put<SavedRecipe>(`${this.apiUrl}/favorites/${id}`, recipe);
    }

    getFavorites(): Observable<{ favorites: SavedRecipe[] }> {
        return this.http.get<{ favorites: SavedRecipe[] }>(`${this.apiUrl}/favorites`);
    }

    deleteFavorite(id: number): Observable<unknown> {
        return this.http.delete(`${this.apiUrl}/favorites/${id}`);
    }

    getCatalog(): Observable<{ catalog: CatalogGroup[] }> {
        return this.http.get<{ catalog: CatalogGroup[] }>(`${this.apiUrl}/catalog`);
    }
}