import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Label } from '../../api/models/label.i';
import { PhotoService } from '../../services/photo.service';
import { ToastService } from '../../services/toast.service';
import { makeLabel, pickPhoto } from '../../testing';
import { LabelPhotoComponent } from './label-photo.component';

describe('LabelPhotoComponent', () => {
    const url = '/api/products/read-label';
    const shrink = vi.fn();
    let fixture: ComponentFixture<LabelPhotoComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];
    let labels: Label[];

    beforeEach(async () => {
        shrink.mockReset().mockResolvedValueOnce('/9j/front').mockResolvedValueOnce('/9j/back');
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting(), { provide: PhotoService, useValue: { shrink } }],
        });
        http = TestBed.inject(HttpTestingController);
        [toasts, labels] = [[], []];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        fixture = TestBed.createComponent(LabelPhotoComponent);
        fixture.componentInstance.read.subscribe(label => labels.push(label));
        page = fixture.nativeElement;
        await fixture.whenStable();
    });
    afterEach(() => vi.restoreAllMocks());

    async function photograph(answer: Partial<Label> = {}): Promise<unknown> {
        await pickPhoto(fixture);
        const request = http.expectOne({ method: 'POST', url });
        request.flush(makeLabel(answer));
        await fixture.whenStable();
        return request.request.body;
    }

    it('reads a photo that keeps small print readable', async () => {
        expect(await photograph()).toEqual({ photos: ['/9j/front'], language: 'en' });
        expect(shrink.mock.calls[0][1]).toBe(2000);
        expect(labels).toEqual([makeLabel()]);
        expect(page.textContent).toContain('Check the numbers against the package');
        expect(page.querySelector('.warning')).toBeNull();
    });

    it('reads both sides together and takes no third photo', async () => {
        await photograph();
        expect(await photograph()).toEqual({ photos: ['/9j/front', '/9j/back'], language: 'en' });
        expect(page.querySelector('input[type=file]')).toBeNull();
    });

    it('warns when a number was probably misread', async () => {
        await photograph({ doubtful: true });
        expect(page.querySelector('.warning')!.textContent).toContain('do not fit');
    });

    it('explains values for 100 ml', async () => {
        await photograph({ per_ml: true });
        expect(page.textContent).toContain('100 ml');
    });

    it('says when there were no calories to read', async () => {
        await photograph({ kcal: null });
        expect(page.querySelector('.warning')!.textContent).toContain('No calories found');
    });

    it('starts again with one photo after a failure', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await pickPhoto(fixture);
        http.expectOne(url).flush({}, { status: 500, statusText: 'Error' });
        await fixture.whenStable();
        expect(toasts).toEqual(['Could not read the label. Try again in a moment.']);
        expect(await photograph()).toEqual({ photos: ['/9j/back'], language: 'en' });
    });

    it('explains when the picture cannot be opened', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        shrink.mockReset().mockRejectedValue(new Error('format'));
        await pickPhoto(fixture);
        http.expectNone(url);
        expect(toasts).toEqual(['Could not open this photo. Try a JPEG or PNG.']);
    });

    it('forgets an answer that comes after closing', async () => {
        await pickPhoto(fixture);
        const request = http.expectOne(url);
        fixture.destroy();
        expect(request.cancelled).toBe(true);
        expect(labels).toEqual([]);
    });
});
