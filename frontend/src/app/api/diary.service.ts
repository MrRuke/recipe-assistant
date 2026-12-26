import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { DiaryChoices, DiaryDay, DiaryEntry, DiaryMeal, MealToRead } from './models/diary.i';
import { Eating, NutritionItem } from './models/nutrition.i';

@Injectable({ providedIn: 'root' })
export class DiaryService {
    private http = inject(HttpClient);
    private url = '/api/diary';

    /** Lists the foods in a described or photographed meal. Saves nothing. */
    read(meal: MealToRead): Observable<{ title: string; items: NutritionItem[] }> {
        return this.http.post<{ title: string; items: NutritionItem[] }>(`${this.url}/read`, meal);
    }

    getDay(memberId: number, day: string): Observable<DiaryDay> {
        return this.http.get<DiaryDay>(`${this.url}/${memberId}/${day}`);
    }

    /** Saved recipes and earlier meals, the likeliest first. */
    getChoices(memberId: number): Observable<DiaryChoices> {
        return this.http.get<DiaryChoices>(`${this.url}/${memberId}/choices`);
    }

    add(memberId: number, day: string, meal: DiaryMeal): Observable<DiaryEntry> {
        return this.http.post<DiaryEntry>(`${this.url}/${memberId}/${day}`, meal);
    }

    /** Adds this person's share of a saved recipe. */
    addPortion(memberId: number, day: string, recipeId: number, { people, meal, day: fitted, counts }: Eating): Observable<DiaryEntry> {
        return this.http.post<DiaryEntry>(`${this.url}/${memberId}/${day}/portion`, {
            recipe_id: recipeId, member_ids: people, meal, fit: fitted !== null,
            ...(counts ? { count: counts[people.indexOf(memberId)] } : {}),
        });
    }

    change(entryId: number, meal: DiaryMeal): Observable<DiaryEntry> {
        return this.http.put<DiaryEntry>(`${this.url}/entries/${entryId}`, meal);
    }

    remove(entryId: number): Observable<unknown> {
        return this.http.delete(`${this.url}/entries/${entryId}`);
    }
}
