import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ToastService } from '../../services/toast.service';
import { CatalogComponent } from './catalog.component';

describe('CatalogComponent', () => {
    let fixture: ComponentFixture<CatalogComponent>;
    let http: HttpTestingController;
    let toasts: string[];

    beforeEach(async () => {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([{ path: '**', children: [] }]),
                provideHttpClient(),
                provideHttpClientTesting(),
            ],
        });
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        http = TestBed.inject(HttpTestingController);
        fixture = TestBed.createComponent(CatalogComponent);
        fixture.detectChanges();
    });

    it('opens the generator with the clicked recipe', async () => {
        http.expectOne('/api/recipes/catalog').flush({
            catalog: [{ groupName: 'Soups', values: ['Salmon soup', 'Milk soup'] }],
        });
        await fixture.whenStable();

        const tags: HTMLElement[] = [...fixture.nativeElement.querySelectorAll('.catalog-tag')];
        expect(tags.map(tag => tag.textContent?.trim())).toEqual(['Salmon soup', 'Milk soup']);

        tags[1].click();
        await fixture.whenStable();
        expect(TestBed.inject(Router).url).toBe('/?q=Milk%20soup');
    });

    it('reports a failed load', () => {
        http.expectOne('/api/recipes/catalog').flush('', { status: 500, statusText: 'Error' });
        expect(toasts).toEqual(['Could not load the catalog']);
    });
});
