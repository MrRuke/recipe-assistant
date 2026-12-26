import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, concatMap, Observable, of, Subject, switchMap, tap } from 'rxjs';
import { DiaryService } from '../../api/diary.service';
import { NutritionService } from '../../api/nutrition.service';
import { SavedRecipe } from '../../api/models/all.i';
import { AdaptedPreview, Eating, Meal, Member, Portions } from '../../api/models/nutrition.i';
import { toDay } from '../../services/day';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';
import { EatersComponent } from '../eaters/eaters.component';
import { IconComponent } from '../icon/icon.component';
import { PlatesComponent } from '../plates/plates.component';

/** Shares a dish with known calories between the people eating it. */
@Component({
    selector: 'app-portions',
    imports: [EatersComponent, IconComponent, PlatesComponent],
    templateUrl: './portions.component.html',
    styleUrls: ['../../forms.css', './portions.component.css'],
})
export class PortionsComponent implements OnInit {
    private nutritionService = inject(NutritionService);
    private diaryService = inject(DiaryService);
    private toastService = inject(ToastService);

    private language = inject(LanguageService);
    protected t = this.language.t;
    favorite = input.required<SavedRecipe>();
    /** Who eats at first; everyone when not given. */
    eaters = input<number[] | null>(null);
    /** The first meal; otherwise the one the recipe was adapted to. */
    startMeal = input<Meal | null>(null);
    /** Whether to start with portions that follow the diary. */
    startFit = input(true);
    /** A new recipe was saved with amounts for these people. */
    adapted = output<SavedRecipe>();

    protected members = signal<Member[] | null>(null);
    protected eating = signal<number[]>([]);
    protected meal = signal<Meal>('dinner');
    protected fit = signal(true);
    /** Whether people say how many portions they eat, instead of following their targets. */
    protected countMode = signal(false);
    private chosen = signal<Record<number, number>>({});
    private changedCounts = new Subject<{ recipeId: number; counts: Record<number, number> }>();
    /** Whether the field for the weighed dish is open. */
    protected weighing = signal(false);
    /** Grows when the stored weight changes, so that the portions are asked for again. */
    private weightChanges = signal(0);
    protected result = signal<Portions | null>(null);

    protected preview = signal<AdaptedPreview | null>(null);
    protected busy = signal(false);
    /** People whose portion was added to the diary. */
    protected logged = signal<number[]>([]);

    /** Whether the dish is noticeably too small or too large for the people eating. */
    protected canAdapt = computed(() => {
        const shared = this.result();
        return !!shared && !this.counting() && (!!shared.leftover
            || shared.portions.some(portion => portion.macros.calories < portion.target_kcal * 0.98));
    });

    protected counting = computed(() => this.countMode() && !!this.favorite().recipe_data.servings);
    protected perPortion = computed(() =>
        Math.round((this.favorite().nutrition?.macros.calories ?? 0) / (this.favorite().recipe_data.servings || 1)));
    /** Portions of the people eating: one at first, and never more than the dish makes. */
    protected counts = computed(() => {
        let left = this.favorite().recipe_data.servings ?? 0;
        const counts: Record<number, number> = {};
        for (const person of this.eating()) {
            counts[person] = Math.min(this.chosen()[person] ?? 1, left);
            left -= counts[person];
        }
        return counts;
    });
    protected canAddMore = computed(() =>
        Object.values(this.counts()).reduce((sum, count) => sum + count, 0.5) <= (this.favorite().recipe_data.servings ?? 0));

    private question = computed(() => ({
        recipe: this.favorite(),
        eating: {
            people: this.eating(),
            meal: this.meal(),
            day: this.fit() || this.counting() ? toDay() : null,
            ...(this.counting() ? { counts: this.eating().map(person => this.counts()[person]) } : {}),
        },
        weight: this.weightChanges(),
    }));

    constructor() {
        let last: { recipe: SavedRecipe; eating: Eating; weight: number } | null = null;
        // switchMap drops answers to questions that are no longer current.
        toObservable(this.question).pipe(
            tap(({ recipe, eating, weight }) => {
                this.preview.set(null);
                // Changing one person's number or weighing the dish leaves what was already logged.
                const same = last?.recipe === recipe && last.eating.people === eating.people && last.eating.meal === eating.meal
                    && (last.weight !== weight || (!!eating.counts && !!last.eating.counts));
                if (!same) this.logged.set([]);
                last = { recipe, eating, weight };
            }),
            switchMap(({ recipe, eating }) => eating.people.length
                ? this.nutritionService.getPortions(recipe.id, eating).pipe(
                    catchError((err) => this.report(err, 'Could not work out the portions')))
                : of(null)),
            takeUntilDestroyed(),
        ).subscribe(result => this.result.set(result));
        // One at a time, so that the last number is the one kept; also when the page is left at once.
        this.changedCounts.pipe(
            concatMap(({ recipeId, counts }) => this.nutritionService.rememberPortions(recipeId, counts).pipe(
                catchError((err) => this.report(err, 'Could not remember the portions')))),
        ).subscribe();
    }

    ngOnInit(): void {
        this.meal.set(this.startMeal() ?? this.favorite().recipe_data.adapted ?? 'dinner');
        this.fit.set(this.startFit());
        this.nutritionService.getMembers().subscribe({
            next: ({ members }) => {
                this.members.set(members);
                const { servings, eaten_portions: before, adapted } = this.favorite().recipe_data;
                this.chosen.set(before ?? {});
                // A dinner made for the family fits the calories, also when the diary counted its portions.
                this.countMode.set((!!before && !adapted) || (servings ?? 0) > members.length);
                this.eating.set(this.eaters() ?? members.map(member => member.id));
            },
            error: (err) => this.report(err, 'Could not load the people'),
        });
    }

    protected estimateWeight(): void {
        this.ask(
            this.nutritionService.estimateWeight(this.favorite().id),
            'Could not estimate the weight',
            () => this.weightChanges.update(n => n + 1),
        );
    }

    protected saveWeight(grams: number): void {
        if (!(grams >= 1 && grams <= 50_000)) {
            this.toastService.show(this.t('Enter the weight in grams, up to 50,000'), 'error');
            return;
        }
        this.ask(
            this.nutritionService.saveWeight(this.favorite().id, grams),
            'Could not save the weight',
            () => {
                this.weighing.set(false);
                this.weightChanges.update(n => n + 1);
            },
        );
    }

    protected number(value: number): string {
        return value.toLocaleString(this.language.language());
    }

    protected changeCount(person: number, by: number): void {
        // Quick taps arrive before the buttons are redrawn, so the limits are checked here too.
        const count = this.counts()[person] + by;
        if (count < 0.5 || (by > 0 && !this.canAddMore())) return;
        this.chosen.update(chosen => ({ ...chosen, ...this.counts(), [person]: count }));
        this.logged.update(done => done.filter(id => id !== person));
        const { id, recipe_data: recipe } = this.favorite();
        const counts = Object.fromEntries(Object.entries(this.chosen()).filter(([, number]) => number > 0));
        // The list of recipes holds this same object, and opens it again without asking the server.
        recipe.eaten_portions = counts;
        this.changedCounts.next({ recipeId: id, counts });
    }

    protected showAdapted(): void {
        const asked = this.question();
        this.ask(
            this.nutritionService.previewAdapted(asked.recipe.id, asked.eating),
            'Could not work out the new amounts',
            // The choice may have changed while the answer was on its way.
            (preview) => { if (asked === this.question()) this.preview.set(preview); },
        );
    }

    protected addToDiary(memberId: number): void {
        const asked = this.question();
        this.ask(
            this.diaryService.addPortion(memberId, toDay(), asked.recipe.id, asked.eating),
            'Could not save the meal',
            () => {
                if (asked === this.question()) this.logged.update(done => [...done, memberId]);
                this.toastService.show(this.t('Added to today'), 'success');
            },
        );
    }

    protected saveAdapted(): void {
        const { recipe, eating } = this.question();
        this.ask(
            this.nutritionService.saveAdapted(recipe.id, eating),
            'Could not save the recipe',
            (saved) => {
                this.toastService.show(this.t('Saved as a new recipe. The original is unchanged.'), 'success');
                this.adapted.emit(saved);
            },
        );
    }

    private ask<T>(request: Observable<T>, problem: Text, then: (answer: T) => void): void {
        if (this.busy()) return;
        this.busy.set(true);
        request.subscribe({
            next: (answer) => {
                this.busy.set(false);
                then(answer);
            },
            error: (err) => {
                this.busy.set(false);
                this.report(err, problem);
            },
        });
    }

    private report(err: unknown, problem: Text) {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
        return of(null);
    }
}
