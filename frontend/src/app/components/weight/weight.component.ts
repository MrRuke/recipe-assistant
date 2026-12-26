import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, Observable, of, switchMap } from 'rxjs';
import { WeighIn, WeightAdvice, WeightLog } from '../../api/models/weight.i';
import { WeightService } from '../../api/weight.service';
import { fromDay, shiftDay, toDay } from '../../services/day';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { ToastService } from '../../services/toast.service';
import { IconComponent } from '../icon/icon.component';

const LATER_DAYS = 7;
/** Keeps small ups and downs from filling the whole height. */
const SMALLEST_RANGE_KG = 2;

const EXPLANATIONS: Partial<Record<WeightAdvice['status'], Text>> = {
    no_goal: 'For suggestions, let the app calculate the daily calories: choose that on the People page.',
    on_track: 'This matches the goal, so nothing needs to change.',
    above_target: 'On most days you ate more than the target. Getting closer to it comes before changing it.',
    below_target: 'On most days you ate less than the target. Getting closer to it comes before changing it.',
    low_weight: 'This weight is already low, so the app does not suggest eating less. If the goal is to lose weight, please choose another one.',
    at_minimum: 'The target is already at 1200 kcal, and the app does not go lower.',
};

/** Weight log of one person: chart, trend, and a suggested change to the daily calories. */
@Component({
    selector: 'app-weight',
    imports: [RouterLink, IconComponent],
    templateUrl: './weight.component.html',
    styleUrl: './weight.component.css',
})
export class WeightComponent {
    private weightService = inject(WeightService);
    private toastService = inject(ToastService);
    private language = inject(LanguageService);

    protected t = this.language.t;
    memberId = input.required<number>();
    /** The day a new weight is saved for. */
    day = input.required<string>();
    /** The daily calories may be different now. */
    changed = output<void>();

    protected log = signal<WeightLog | null>(null);
    protected busy = signal(false);
    /** The weigh-in under the pointer. */
    protected pointed = signal<WeighIn | null>(null);
    private postponed = signal(false);
    private asked = signal(0);
    private shownMember: number | null = null;

    protected today = computed(() => this.log()?.weights.find(entry => entry.day === this.day()));
    protected newestFirst = computed(() => [...this.log()?.weights ?? []].reverse());
    protected explanation = computed(() => EXPLANATIONS[this.log()!.advice.status]);
    protected offers = computed(() => this.log()?.advice.suggested_kcal != null && !this.postponed());
    protected patchyDiary = computed(() => {
        const { diary_days, period_days } = this.log()!.advice;
        return diary_days < period_days * 0.7;
    });

    /** Positions in percent of the plot. */
    protected chart = computed(() => {
        const weights = this.log()?.weights ?? [];
        if (!weights.length) return null;
        const all = weights.flatMap(entry => [entry.weight_kg, entry.trend_kg]);
        const middle = (Math.max(...all) + Math.min(...all)) / 2;
        const half = Math.max(SMALLEST_RANGE_KG, Math.max(...all) - Math.min(...all)) / 2;
        const [low, high] = [Math.floor((middle - half) * 2) / 2, Math.ceil((middle + half) * 2) / 2];
        const times = weights.map(entry => fromDay(entry.day).getTime());
        const [first, last] = [times[0], times[times.length - 1]];
        const height = (kg: number) => (high - kg) / (high - low) * 100;
        const dots = weights.map((entry, index) => ({
            entry,
            x: last > first ? (times[index] - first) / (last - first) * 100 : 50,
            y: height(entry.weight_kg),
            trend: height(entry.trend_kg),
        }));
        return { low, high, dots, line: dots.map(dot => `${dot.x},${dot.trend}`).join(' ') };
    });

    constructor() {
        const question = computed(() => ({ member: this.memberId(), asked: this.asked() }));
        toObservable(question).pipe(
            switchMap(({ member }) => {
                if (member !== this.shownMember) this.log.set(null);
                this.shownMember = member;
                this.postponed.set((localStorage.getItem(this.laterKey()) ?? '') > shiftDay(toDay(), -LATER_DAYS));
                return this.weightService.get(member, toDay()).pipe(
                    catchError(err => this.report(err, 'Could not load the weight')));
            }),
            takeUntilDestroyed(),
        ).subscribe(log => {
            this.pointed.set(null);
            this.log.set(log);
        });
    }

    protected save(field: HTMLInputElement): void {
        const kg = field.valueAsNumber;
        if (!(kg >= 30 && kg <= 300)) {
            this.toastService.show(this.t('The weight must be between 30 and 300 kg'), 'error');
            return;
        }
        this.store(this.weightService.save(this.memberId(), this.day(), kg), 'Weight saved');
    }

    protected remove(entry: WeighIn): void {
        this.store(this.weightService.remove(this.memberId(), entry.day), 'Weight removed');
    }

    protected useTarget(kcal: number): void {
        this.store(this.weightService.useTarget(this.memberId(), toDay(), kcal), 'The daily calories were changed');
    }

    protected postpone(): void {
        localStorage.setItem(this.laterKey(), toDay());
        this.postponed.set(true);
    }

    protected point(event: PointerEvent, plot: HTMLElement): void {
        const box = plot.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width * 100;
        const nearest = this.chart()!.dots.reduce((best, dot) =>
            Math.abs(dot.x - x) < Math.abs(best.x - x) ? dot : best);
        this.pointed.set(nearest.entry);
    }

    protected kg(value: number): string {
        return value.toLocaleString(this.language.language(), { maximumFractionDigits: 1 });
    }

    protected date(day: string): string {
        return fromDay(day).toLocaleDateString(this.language.language(), { day: 'numeric', month: 'short' });
    }

    /** "0.3 kg down a week" */
    protected rate(perWeek: number): string {
        const n = this.kg(Math.abs(perWeek));
        if (Math.abs(perWeek) < 0.05) return this.t('no change');
        return perWeek < 0 ? this.t('{n} kg down a week', { n }) : this.t('{n} kg up a week', { n });
    }

    private laterKey(): string {
        return `weight-later-${this.memberId()}`;
    }

    private store(request: Observable<unknown>, message: Text): void {
        if (this.busy()) return;
        this.busy.set(true);
        request.subscribe({
            next: () => {
                this.busy.set(false);
                this.toastService.show(this.t(message), 'success');
                this.asked.update(n => n + 1);
                this.changed.emit();
            },
            error: (err) => {
                this.busy.set(false);
                this.report(err, 'Could not save the change');
            },
        });
    }

    private report(err: unknown, problem: Text) {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
        return of(null);
    }
}
