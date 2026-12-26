import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Observable, Subscription } from 'rxjs';
import { DiaryDay } from '../../api/models/diary.i';
import { Snack } from '../../api/models/snack.i';
import { SnackService } from '../../api/snack.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { ToastService } from '../../services/toast.service';
import { IconComponent } from '../icon/icon.component';

/** The snacks at home: pick one that still fits into the day. */
@Component({
    selector: 'app-snacks',
    imports: [ReactiveFormsModule, IconComponent],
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
        this.editing.set(snack?.id ?? 'new');
    }

    protected save(): void {
        const { name, kcal, count } = this.form.getRawValue();
        const id = this.editing();
        if (id === null) return;
        if (!name.trim() || kcal === null || count === null) {
            this.toastService.show(this.t('Fill in the name, the calories and how many you have'), 'error');
            return;
        }
        const snack = { name: name.trim(), kcal, count };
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
