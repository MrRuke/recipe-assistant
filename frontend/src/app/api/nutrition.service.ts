import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { SavedRecipe } from './models/all.i';
import { AdaptedPreview, Eating, Food, FoodCorrection, Member, MemberForm, Portions, UsdaFood } from './models/nutrition.i';

@Injectable({ providedIn: 'root' })
export class NutritionService {
    private http = inject(HttpClient);
    private recipes = '/api/recipes/favorites';
    private members = '/api/household/members';

    calculate(recipeId: number): Observable<SavedRecipe> {
        return this.http.post<SavedRecipe>(`${this.recipes}/${recipeId}/nutrition`, {});
    }

    correctGrams(recipeId: number, index: number, name: string, grams: number): Observable<SavedRecipe> {
        return this.http.put<SavedRecipe>(`${this.recipes}/${recipeId}/grams`, { index, name, grams });
    }

    getPortions(recipeId: number, eating: Eating): Observable<Portions> {
        const params = {
            ...this.params(eating),
            ...(eating.counts ? { counts: eating.counts } : {}),
        };
        return this.http.get<Portions>(`${this.recipes}/${recipeId}/portions`, { params });
    }

    /** Asks AI how much the cooked dish weighs. */
    estimateWeight(recipeId: number): Observable<SavedRecipe> {
        return this.http.post<SavedRecipe>(`${this.recipes}/${recipeId}/cooked-weight`, {});
    }

    saveWeight(recipeId: number, grams: number): Observable<SavedRecipe> {
        return this.http.put<SavedRecipe>(`${this.recipes}/${recipeId}/cooked-weight`, { grams });
    }

    /** Sets how many portions the dish makes. */
    setServings(recipeId: number, servings: number): Observable<SavedRecipe> {
        return this.http.put<SavedRecipe>(`${this.recipes}/${recipeId}/servings`, { servings });
    }

    /** Keeps how many portions each person eats, for the next time. */
    rememberPortions(recipeId: number, counts: Record<number, number>): Observable<SavedRecipe> {
        return this.http.put<SavedRecipe>(`${this.recipes}/${recipeId}/eaten-portions`, counts);
    }

    previewAdapted(recipeId: number, eating: Eating): Observable<AdaptedPreview> {
        const params = this.params(eating);
        return this.http.get<AdaptedPreview>(`${this.recipes}/${recipeId}/adapted`, { params });
    }

    saveAdapted(recipeId: number, eating: Eating): Observable<SavedRecipe> {
        const params = this.params(eating);
        return this.http.post<SavedRecipe>(`${this.recipes}/${recipeId}/adapted`, {}, { params });
    }

    private params({ people, meal, day }: Eating) {
        return { member_ids: people, meal, ...(day ? { day } : {}) };
    }

    searchFoods(q: string): Observable<{ foods: UsdaFood[] }> {
        return this.http.get<{ foods: UsdaFood[] }>('/api/foods/usda', { params: { q } });
    }

    correctFood(food: FoodCorrection): Observable<Food> {
        return this.http.put<Food>('/api/foods', food);
    }

    getMembers(): Observable<{ members: Member[] }> {
        return this.http.get<{ members: Member[] }>(this.members);
    }

    saveMember(member: MemberForm, id: number | null): Observable<Member> {
        return id === null
            ? this.http.post<Member>(this.members, member)
            : this.http.put<Member>(`${this.members}/${id}`, member);
    }

    deleteMember(id: number): Observable<unknown> {
        return this.http.delete(`${this.members}/${id}`);
    }
}
