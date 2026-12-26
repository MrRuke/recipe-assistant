import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { DiaryEntry } from './models/diary.i';
import { Snack, SnackForm } from './models/snack.i';

@Injectable({ providedIn: 'root' })
export class SnackService {
    private http = inject(HttpClient);
    private url = '/api/snacks';

    getAll(): Observable<{ snacks: Snack[] }> {
        return this.http.get<{ snacks: Snack[] }>(this.url);
    }

    add(snack: SnackForm): Observable<Snack> {
        return this.http.post<Snack>(this.url, snack);
    }

    change(id: number, snack: SnackForm): Observable<Snack> {
        return this.http.put<Snack>(`${this.url}/${id}`, snack);
    }

    remove(id: number): Observable<unknown> {
        return this.http.delete(`${this.url}/${id}`);
    }

    /** Moves one piece from the fridge to a person's diary. */
    eat(id: number, memberId: number, day: string): Observable<DiaryEntry> {
        return this.http.post<DiaryEntry>(`${this.url}/${id}/eat`, { member_id: memberId, day });
    }
}
