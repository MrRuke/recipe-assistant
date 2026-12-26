import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Label } from '../../api/models/label.i';
import { ProductService } from '../../api/product.service';
import { LanguageService } from '../../services/language.service';
import { PhotoService } from '../../services/photo.service';
import { Text } from '../../services/russian';
import { ToastService } from '../../services/toast.service';
import { IconComponent } from '../icon/icon.component';

/** The print on a label is small, so it needs a larger photo than a meal. */
const LONGEST_SIDE = 2000;
const MOST_PHOTOS = 2;

/** Reads a package from a photo of its label. Emits the values; does not store them. */
@Component({
    selector: 'app-label-photo',
    imports: [IconComponent],
    templateUrl: './label-photo.component.html',
    styleUrl: './label-photo.component.css',
})
export class LabelPhotoComponent {
    private productService = inject(ProductService);
    private photoService = inject(PhotoService);
    private toastService = inject(ToastService);
    private language = inject(LanguageService);
    private destroyRef = inject(DestroyRef);

    protected t = this.language.t;
    read = output<Label>();
    /** The sides of the package that were read together. */
    private photos = signal<string[]>([]);
    protected label = signal<Label | null>(null);
    protected reading = signal(false);

    protected canAdd(): boolean {
        return this.photos().length < MOST_PHOTOS;
    }

    protected async add(field: HTMLInputElement): Promise<void> {
        const file = field.files?.[0];
        if (!file || this.reading()) return;
        this.reading.set(true);
        let photo: string;
        try {
            photo = await this.photoService.shrink(file, LONGEST_SIDE);
        } catch (err) {
            this.fail(err, 'Could not open this photo. Try a JPEG or PNG.');
            return;
        } finally {
            // Lets the same file be chosen again.
            field.value = '';
        }
        // The form may have been closed meanwhile.
        if (this.destroyRef.destroyed) return;
        const photos = [...this.photos(), photo];
        this.productService.readLabel(photos, this.language.language()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (label) => {
                this.reading.set(false);
                this.photos.set(photos);
                this.label.set(label);
                this.read.emit(label);
            },
            error: (err) => this.fail(err, 'Could not read the label. Try again in a moment.'),
        });
    }

    private fail(err: unknown, problem: Text): void {
        this.reading.set(false);
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
    }
}
