import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Observable, Subscription } from 'rxjs';
import { DiaryDay } from '../../api/models/diary.i';
import { Label } from '../../api/models/label.i';
import { Snack, SnackForm } from '../../api/models/snack.i';
import { SnackService } from '../../api/snack.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { ToastService } from '../../services/toast.service';
import { IconComponent } from '../icon/icon.component';
import { LabelPhotoComponent } from '../label-photo/label-photo.component';

/** The snacks at home: pick one that still fits into the day. */
@Component({
    selector: 'app-snacks',
    imports: [ReactiveFormsModule, IconComponent, LabelPhotoComponent],
    templateUrl: './snacks.component.html',
    styleUrls: ['../../forms.css', './snacks.component.css'],
})
export class SnacksComponent {
    private snackService = inject(SnackService);
    private toastService = inject(ToastService);
    private fb = inject(NonNullableFormBuilder);

    protected t = inject(LanguageService).t;
    memberId = input.required<number>();
    /** The day an eaten snack goes to. */
    shown = input.required<DiaryDay>();
    /** Something was added to the diary. */
    changed = output<void>();

    private snacks = signal<Snack[] | null>(null);
    protected loaded = computed(() => this.snacks() !== null);
    protected left = computed(() => this.shown().target_kcal - this.shown().macros.calories);
    /** The most filling ones that fit come first, then the rest from the smallest up. */
    protected atHome = computed(() => {
        const snacks = (this.snacks() ?? []).filter(snack => snack.count > 0);
        return [
            ...snacks.filter(snack => this.fits(snack)).sort((a, b) => b.kcal - a.kcal),
            ...snacks.filter(snack => !this.fits(snack)).sort((a, b) => a.kcal - b.kcal),
        ];
    });
    protected eatenUp = computed(() => (this.snacks() ?? []).filter(snack => snack.count === 0));

    /** The open form: a snack's id, or 'new'. */
    protected editing = signal<number | 'new' | null>(null);
    protected busy = signal(false);
    protected form = this.fb.group({
        name: '',
        kcal: new FormControl<number | null>(null),
        count: new FormControl<number | null>(1),
    });
    /** The label read for the open form. */
    protected label = signal<Label | null>(null);
    protected pieceG = signal<number | null>(null);
    private loading?: Subscription;

    constructor() {
        // A reloaded diary may also have put a snack back.
        toObservable(this.shown).pipe(takeUntilDestroyed()).subscribe(() => this.load());
    }

    protected fits(snack: Snack): boolean {
        return snack.kcal <= this.left();
    }

    protected eat(snack: Snack): void {
        this.run(this.snackService.eat(snack.id, this.memberId(), this.shown().day), () => {
            this.toastService.show(this.t('Added to the diary'), 'success');
            this.changed.emit();
        });
    }

    protected open(snack: Snack | null): void {
        this.form.reset({ count: 1 });
        if (snack) this.form.patchValue({ name: snack.name, kcal: snack.kcal, count: snack.count });
        this.label.set(null);
        this.pieceG.set(null);
        this.editing.set(snack?.id ?? 'new');
    }

    /** Fills the form from a label, except for what somebody typed. */
    protected fill(label: Label): void {
        const { name } = this.form.controls;
        if (name.pristine && (this.editing() === 'new' || !name.value) && label.name) name.setValue(label.name);
        if (label.kcal === null) return;
        this.label.set(label);
        this.weigh(this.pieceG() ?? label.piece_g);
    }

    /** Works out the calories of one piece from its weight. */
    protected weigh(grams: number | null): void {
        this.pieceG.set(grams);
        const { kcal } = this.form.controls;
        if (kcal.pristine) kcal.setValue(this.inPiece('kcal', 1));
    }

    private inPiece(value: 'kcal' | 'protein_g' | 'fat_g' | 'carbs_g', precision: number): number | null {
        const [label, grams] = [this.label(), this.pieceG()];
        const amount = label?.[value] ?? null;
        return !label || !grams || amount === null ? null : Math.round(amount * grams / label.per_g * precision) / precision;
    }

    /** Protein, fat and carbs of the label; they do not belong to calories that were typed. */
    private macros(): Partial<SnackForm> {
        if (!this.label() || !this.pieceG() || this.form.controls.kcal.dirty) return {};
        return { protein_g: this.inPiece('protein_g', 10), fat_g: this.inPiece('fat_g', 10), carbs_g: this.inPiece('carbs_g', 10) };
    }

    protected save(): void {
        const { name, kcal, count } = this.form.getRawValue();
        const id = this.editing();
        if (id === null) return;
        if (!name.trim() || kcal === null || count === null) {
            this.toastService.show(this.t('Fill in the name, the calories and how many you have'), 'error');
            return;
        }
        const snack = { name: name.trim(), kcal, count, ...this.macros() };
        this.change(id === 'new' ? this.snackService.add(snack) : this.snackService.change(id, snack));
    }

    protected remove(id: number | 'new'): void {
        if (id !== 'new') this.change(this.snackService.remove(id));
    }

    protected addAgain({ id, name, kcal }: Snack): void {
        this.change(this.snackService.change(id, { name, kcal, count: 1 }));
    }

    private change(request: Observable<unknown>): void {
        this.run(request, () => {
            this.editing.set(null);
            this.load();
        });
    }

    private run(request: Observable<unknown>, then: () => void): void {
        if (this.busy()) return;
        this.busy.set(true);
        request.subscribe({
            next: () => {
                this.busy.set(false);
                then();
            },
            error: (err: HttpErrorResponse) => {
                this.busy.set(false);
                if (err.status === 409 && this.editing() === null) {
                    this.report(err, 'This snack is already gone');
                    this.load();
                } else {
                    this.report(err, err.status === 409 ? 'There is already a snack with this name' : 'Could not save the snack');
                }
            },
        });
    }

    private load(): void {
        this.loading?.unsubscribe();
        this.loading = this.snackService.getAll().subscribe({
            next: ({ snacks }) => this.snacks.set(snacks),
            error: (err) => this.report(err, 'Could not load the snacks'),
        });
    }

    private report(err: unknown, problem: Text): void {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
    }
}
