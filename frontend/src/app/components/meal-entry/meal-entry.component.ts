import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { DiaryService } from '../../api/diary.service';
import { DiaryEntry, DiaryMeal, EatenFood } from '../../api/models/diary.i';
import { Food, Meal, NutritionItem } from '../../api/models/nutrition.i';
import { mealNow } from '../../services/day';
import { LanguageService } from '../../services/language.service';
import { PhotoService } from '../../services/photo.service';
import { Text } from '../../services/russian';
import { ToastService } from '../../services/toast.service';
import { FoodPickerComponent } from '../food-picker/food-picker.component';
import { GrowDirective } from '../grow.directive';
import { IconComponent } from '../icon/icon.component';

type DraftFood = EatenFood & { food: Food };

/** The foods that can be counted; to the diary and back. */
export function toEaten(items: NutritionItem[]): DraftFood[] {
    return items.flatMap(({ name, grams, grams_source, food, values }) =>
        grams && food && grams_source !== 'missing'
            ? [{ name, grams, grams_source, food, ...(values ? { values } : {}) }] : []);
}

/** Without the food, which the server knows by its name. */
export function toStore(foods: DraftFood[]): EatenFood[] {
    return foods.map(({ name, grams, grams_source, values }) =>
        ({ name, grams, grams_source, ...(values ? { values } : {}) }));
}

/** Reads a meal from words or a photo and lets the person check it. Emits it; does not store it. */
@Component({
    selector: 'app-meal-entry',
    imports: [GrowDirective, FoodPickerComponent, IconComponent],
    templateUrl: './meal-entry.component.html',
    styleUrls: ['../../forms.css', './meal-entry.component.css'],
})
export class MealEntryComponent implements OnInit {
    private diaryService = inject(DiaryService);
    private photoService = inject(PhotoService);
    private toastService = inject(ToastService);
    private language = inject(LanguageService);

    protected t = this.language.t;
    /** A saved meal to change; null for a new one. */
    entry = input<Pick<DiaryEntry, 'title' | 'meal' | 'items'> | null>(null);
    /** Prepares a usual meal instead of one for the diary. */
    usual = input(false);
    /** Portions of a recipe that belong to the meal besides its foods. */
    base = input<{ title: string; kcal: number } | null>(null);
    saving = input(false);
    save = output<DiaryMeal>();
    cancelled = output<void>();
    /** The person would rather choose a saved dish. */
    pick = output<void>();

    protected readonly meals: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];
    protected text = signal('');
    protected photo = signal<string | null>(null);
    protected reading = signal(false);

    protected title = signal('');
    protected meal = signal<Meal>(mealNow());
    protected foods = signal<DraftFood[]>([]);
    /** The food whose values are being replaced. */
    protected editing = signal<number | null>(null);
    protected total = computed(() =>
        Math.round(this.foods().reduce((sum, { grams, food }) => sum + grams * food.kcal / 100, this.base()?.kcal ?? 0)));

    ngOnInit(): void {
        const entry = this.entry();
        if (!entry) return;
        this.title.set(entry.title);
        this.meal.set(entry.meal);
        this.foods.set(toEaten(entry.items));
    }

    protected async addPhoto(field: HTMLInputElement): Promise<void> {
        const file = field.files?.[0];
        if (!file) return;
        try {
            this.photo.set(await this.photoService.shrink(file));
        } catch (err) {
            this.report(err, 'Could not open this photo. Try a JPEG or PNG.');
        }
        // Lets the same file be chosen again.
        field.value = '';
    }

    protected read(): void {
        const text = this.text().trim();
        const photo = this.photo();
        if ((!text && !photo) || this.reading()) return;
        this.reading.set(true);
        this.diaryService.read({ text, photo, language: this.language.language() }).subscribe({
            next: ({ title, items }) => {
                this.reading.set(false);
                const found = toEaten(items);
                if (!found.length) {
                    this.toastService.show(this.t('No food was found. Try describing it in other words.'), 'error');
                    return;
                }
                this.foods.update(foods => [...foods, ...found]);
                const base = this.base()?.title;
                if (!this.title()) this.title.set(base ? `${base} + ${title}` : title);
                this.text.set('');
                this.photo.set(null);
            },
            error: (err) => {
                this.reading.set(false);
                this.report(err, 'Could not read the meal. Try again in a moment.');
            },
        });
    }

    protected setGrams(index: number, field: HTMLInputElement): void {
        const grams = field.valueAsNumber;
        if (!(grams > 0 && grams <= 5000)) {
            field.value = String(this.foods()[index].grams);
            return;
        }
        this.change(index, { grams, grams_source: 'own' });
    }

    protected setFood(index: number, food: Food): void {
        const name = this.foods()[index].name;
        // The correction is stored by name, so it holds for every row with that name.
        this.foods.update(foods => foods.map(row => row.name === name ? { ...row, food, values: undefined } : row));
        this.editing.set(null);
    }

    protected remove(index: number): void {
        this.editing.set(null);
        this.foods.update(foods => foods.filter((_, other) => other !== index));
    }

    protected setMeal(meal: string): void {
        this.meal.set(meal as Meal);
    }

    protected confirm(): void {
        const items = toStore(this.foods());
        const name = this.title().trim() || this.base()?.title || items[0]?.name;
        if (!name || this.saving()) return;
        this.save.emit({ meal: this.meal(), title: name, items });
    }

    protected kcal({ grams, food }: DraftFood): number {
        return Math.round(grams * food.kcal / 100);
    }

    private change(index: number, changes: Partial<DraftFood>): void {
        this.foods.update(foods => foods.map((row, other) => other === index ? { ...row, ...changes } : row));
    }

    private report(err: unknown, problem: Text): void {
        console.error(err);
        this.toastService.show(this.t(problem), 'error');
    }
}
