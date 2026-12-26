import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { SavedRecipe } from './models/all.i';
import { AdaptedPreview, Food, FoodCorrection, Meal, Member, MemberForm, Portions, UsdaFood } from './models/nutrition.i';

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

    getPortions(recipeId: number, memberIds: number[], meal: Meal, cookedWeight: number | null): Observable<Portions> {
        const params = { member_ids: memberIds, meal, ...(cookedWeight ? { cooked_weight_g: cookedWeight } : {}) };
        return this.http.get<Portions>(`${this.recipes}/${recipeId}/portions`, { params });
    }

    previewAdapted(recipeId: number, memberIds: number[], meal: Meal): Observable<AdaptedPreview> {
        const params = { member_ids: memberIds, meal };
        return this.http.get<AdaptedPreview>(`${this.recipes}/${recipeId}/adapted`, { params });
    }

    saveAdapted(recipeId: number, memberIds: number[], meal: Meal): Observable<SavedRecipe> {
        const params = { member_ids: memberIds, meal };
        return this.http.post<SavedRecipe>(`${this.recipes}/${recipeId}/adapted`, {}, { params });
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
