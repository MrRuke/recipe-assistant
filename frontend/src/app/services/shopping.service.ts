import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { NewShoppingItem, ShoppingItem } from '../api/models/shopping.i';

interface Answer {
    items: ShoppingItem[];
}

/** The family's shopping list. Keeps ticks made without a signal until they are sent. */
@Injectable({ providedIn: 'root' })
export class ShoppingService {
    private http = inject(HttpClient);
    private url = '/api/shopping';

    private stored = signal<ShoppingItem[] | null>(null);
    /** Ticks the server does not know yet, by item id. */
    private unsent = signal<ReadonlyMap<number, boolean>>(new Map());
    /** The last request did not get through. */
    offline = signal(false);
    /** Open items first; null until the list has arrived. */
    items = computed(() => {
        const items = this.stored()?.map(item => ({ ...item, ticked: this.unsent().get(item.id) ?? item.ticked }));
        // The server's order, also while some ticks are still on their way.
        return items?.sort((a, b) => Number(a.ticked) - Number(b.ticked) || a.id - b.id) ?? null;
    });

    private asking = false;
    private sending = false;
    /** Grows with every change, so that a list asked for earlier is not taken for the newest. */
    private changes = 0;

    refresh(): void {
        if (this.unsent().size) {
            this.send();
            return;
        }
        if (this.asking) return;
        this.asking = true;
        const changes = this.changes;
        this.http.get<Answer>(this.url).subscribe({
            next: ({ items }) => {
                this.asking = false;
                this.offline.set(false);
                if (changes === this.changes) this.stored.set(items);
            },
            error: () => {
                this.asking = false;
                this.offline.set(true);
            },
        });
    }

    tick(id: number, ticked: boolean): void {
        this.unsent.update(unsent => new Map(unsent).set(id, ticked));
        this.send();
    }

    add(items: NewShoppingItem[]): Observable<Answer> {
        return this.change(this.http.post<Answer>(`${this.url}/items`, { items }));
    }

    remove(id: number): Observable<Answer> {
        return this.change(this.http.delete<Answer>(`${this.url}/items/${id}`));
    }

    removeTicked(): Observable<Answer> {
        return this.change(this.http.delete<Answer>(`${this.url}/ticked`));
    }

    private send(): void {
        const [next] = this.unsent();
        if (!next || this.sending) return;
        const [id, ticked] = next;
        this.sending = true;
        this.change(this.http.put<Answer>(`${this.url}/items/${id}`, { ticked })).subscribe({
            next: () => {
                this.sending = false;
                if (this.unsent().get(id) === ticked) {
                    this.unsent.update(unsent => new Map([...unsent].filter(([other]) => other !== id)));
                }
                this.send();
            },
            // Tried again with the next refresh.
            error: () => this.sending = false,
        });
    }

    private change(request: Observable<Answer>): Observable<Answer> {
        return request.pipe(tap({
            next: ({ items }) => {
                this.changes++;
                this.offline.set(false);
                this.stored.set(items);
            },
            error: () => this.offline.set(true),
        }));
    }
}
