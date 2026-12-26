import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Product, ProductForm } from './models/product.i';

@Injectable({ providedIn: 'root' })
export class ProductService {
    private http = inject(HttpClient);
    private url = '/api/products';

    getAll(): Observable<{ products: Product[] }> {
        return this.http.get<{ products: Product[] }>(this.url);
    }

    add(product: ProductForm): Observable<Product> {
        return this.http.post<Product>(this.url, product);
    }

    change(id: number, product: ProductForm): Observable<Product> {
        return this.http.put<Product>(`${this.url}/${id}`, product);
    }

    remove(id: number): Observable<unknown> {
        return this.http.delete(`${this.url}/${id}`);
    }
}
