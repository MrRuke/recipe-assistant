import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { WeightLog } from './models/weight.i';

@Injectable({ providedIn: 'root' })
export class WeightService {
    private http = inject(HttpClient);
    private url = '/api/weight';

    /** The last 90 days up to this one, and what they say about the daily calories. */
    get(memberId: number, day: string): Observable<WeightLog> {
        return this.http.get<WeightLog>(`${this.url}/${memberId}`, { params: { day } });
    }

    save(memberId: number, day: string, weight_kg: number): Observable<unknown> {
        return this.http.put(`${this.url}/${memberId}/${day}`, { weight_kg });
    }

    remove(memberId: number, day: string): Observable<unknown> {
        return this.http.delete(`${this.url}/${memberId}/${day}`);
    }

    useTarget(memberId: number, day: string, kcal: number): Observable<unknown> {
        return this.http.post(`${this.url}/${memberId}/target`, { kcal, day });
    }

    /** Back to what the formula says. */
    undoTarget(memberId: number, day: string): Observable<unknown> {
        return this.http.delete(`${this.url}/${memberId}/target`, { params: { day } });
    }
}
