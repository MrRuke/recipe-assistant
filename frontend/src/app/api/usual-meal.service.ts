import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { DiaryEntry } from './models/diary.i';
import { EatenUsualMeal, UsualMeal, UsualMealForm } from './models/usual-meal.i';

@Injectable({ providedIn: 'root' })
export class UsualMealService {
    private http = inject(HttpClient);
    private url = '/api/usual-meals';

    getAll(): Observable<{ usual_meals: UsualMeal[] }> {
        return this.http.get<{ usual_meals: UsualMeal[] }>(this.url);
    }

    add(meal: UsualMealForm): Observable<UsualMeal> {
        return this.http.post<UsualMeal>(this.url, meal);
    }

    change(id: number, meal: UsualMealForm): Observable<UsualMeal> {
        return this.http.put<UsualMeal>(`${this.url}/${id}`, meal);
    }

    remove(id: number): Observable<unknown> {
        return this.http.delete(`${this.url}/${id}`);
    }

    /** Adds it to a person's diary; the server remembers the amounts for that person. */
    eat(memberId: number, day: string, { id, ...eaten }: EatenUsualMeal): Observable<DiaryEntry> {
        return this.http.post<DiaryEntry>(`${this.url}/${id}/eat`, { member_id: memberId, day, ...eaten });
    }
}
