import { ComponentFixture } from '@angular/core/testing';
import { Label } from './api/models/label.i';
import { Recipe, SavedRecipe } from './api/models/all.i';
import { DiaryChoices, DiaryDay, DiaryEntry } from './api/models/diary.i';
import { Member, Nutrition } from './api/models/nutrition.i';
import { Product } from './api/models/product.i';
import { ShoppingItem } from './api/models/shopping.i';
import { Snack } from './api/models/snack.i';
import { UsualMeal } from './api/models/usual-meal.i';
import { WeightLog } from './api/models/weight.i';

/** An AI recipe as saved before own recipes existed. */
export function makeRecipe(title = 'Test soup'): Recipe {
    return {
        title,
        description: 'A soup',
        macros: { calories: 341, protein_g: 26, fat_g: 21, carbs_g: 11 },
        prep_time_minutes: 40,
        ingredients: [{ name: 'Salmon', amount: '200g' }],
        steps: ['Boil water'],
        substitutions: ['Trout'],
    };
}

/** A recipe the household wrote, with only some details filled in. */
export function makeOwnRecipe(title = 'Our eggs'): Recipe {
    return {
        title,
        description: '',
        macros: null,
        prep_time_minutes: null,
        ingredients: [{ name: 'Egg', amount: '' }],
        steps: [],
        substitutions: [],
        source: 'own',
        servings: 2,
        notes: 'Less salt',
    };
}

/** 400 g of USDA salmon, two cloves of garlic guessed by AI, and beef without an amount. */
export function makeNutrition(): Nutrition {
    return {
        macros: { calories: 847, protein_g: 82, fat_g: 54, carbs_g: 3 },
        items: [
            {
                name: 'Salmon', amount: '400 g', grams: 400, grams_source: 'amount', kcal: 832,
                food: {
                    name: 'Salmon', source: 'usda', usda_name: 'Fish, salmon, Atlantic, farmed, raw',
                    kcal: 208, protein_g: 20.4, fat_g: 13.4, carbs_g: 0,
                },
            },
            {
                name: 'Garlic', amount: '2 cloves', grams: 10, grams_source: 'ai', kcal: 15,
                food: {
                    name: 'Garlic', source: 'ai', usda_name: null,
                    kcal: 149, protein_g: 6.4, fat_g: 0.5, carbs_g: 33,
                },
            },
            { name: 'Beef', amount: '', grams: null, grams_source: 'missing', kcal: null, food: null },
        ],
    };
}

export function makeFavorite(changes: Partial<SavedRecipe> = {}): SavedRecipe {
    return {
        id: 7, original_query: 'soup', recipe_data: makeRecipe('Salmon soup'),
        created_at: '2026-06-13', nutrition: makeNutrition(), ...changes,
    };
}

export function makeEntry(changes: Partial<DiaryEntry> = {}): DiaryEntry {
    const { macros, items } = makeNutrition();
    return { id: 3, day: '2026-12-26', meal: 'lunch', title: 'Fish', macros, items: items.slice(0, 2), ...changes };
}

export function makeDay(changes: Partial<DiaryDay> = {}): DiaryDay {
    return {
        day: '2026-12-26', target_kcal: 2000, entries: [makeEntry()],
        macros: { calories: 847, protein_g: 82, fat_g: 54, carbs_g: 3 },
        week: [
            ...['20', '21', '22', '23', '24', '25'].map(day => ({ day: `2026-12-${day}`, calories: null })),
            { day: '2026-12-26', calories: 847 },
        ],
        ...changes,
    };
}

export function makeMember(id: number, name: string): Member {
    return {
        id, name, height_cm: null, weight_kg: null, age: null, sex: null, activity: null, goal: null,
        own_daily_kcal: 2000, daily_kcal: 2000, adjustment_kcal: 0,
    };
}

export function makeWeightLog(): WeightLog {
    return {
        weights: [
            { day: '2026-12-05', weight_kg: 80.8, trend_kg: 80.8 },
            { day: '2026-12-15', weight_kg: 81, trend_kg: 80.9 },
            { day: '2026-12-26', weight_kg: 80.2, trend_kg: 80.3 },
        ],
        advice: {
            status: 'suggestion', daily_kcal: 2000, suggested_kcal: 1850, rate_kg_week: -0.1, goal_kg_week: -0.36,
            weigh_ins_left: 0, days_left: 0, diary_days: 25, period_days: 27, too_fast: false, see_doctor: false,
        },
    };
}

/** Two of ten portions of a 2000 kcal dish, with 150 g of rice for 180 kcal. */
export function makeUsualMeal(changes: Partial<UsualMeal> = {}): UsualMeal {
    return {
        id: 4, title: 'Meatballs with rice', calories: 580,
        recipe: { recipe_id: 7, title: 'Meatballs', servings: 10, count: 2, dish_kcal: 2000, missing: false },
        items: [{
            name: 'Rice', amount: '', grams: 150, grams_source: 'amount', kcal: 180,
            food: { name: 'Rice', source: 'own', usda_name: null, kcal: 120, protein_g: 2, fat_g: 0, carbs_g: 28 },
        }],
        ...changes,
    };
}

export function makeChoices(): DiaryChoices {
    return {
        usual: [],
        recipes: [
            { recipe_id: 7, title: 'Chicken for the week', servings: 10, count: 2, dish_kcal: 2000 },
            { recipe_id: 8, title: 'Borscht', servings: null, count: null, dish_kcal: 600 },
            { recipe_id: 9, title: 'New soup', servings: 4, count: null, dish_kcal: null },
        ],
        meals: [{
            title: 'Porridge', meal: 'breakfast', calories: 230, items: [{ name: 'Oats', grams: 60, grams_source: 'own' }],
        }],
    };
}

export function makeShopping(): ShoppingItem[] {
    return [
        { id: 1, name: 'Chicken fillet', amount: '700 g', ticked: false },
        { id: 2, name: 'Milk', amount: '', ticked: false },
        { id: 3, name: 'Bread', amount: '', ticked: true },
    ];
}

export function makeProduct(changes: Partial<Product> = {}): Product {
    return {
        id: 1, name: 'Light cheese 35%', kcal: 264, protein_g: 30, fat_g: 16, carbs_g: 1,
        words: ['cheese', 'gouda'], macros_source: 'ai', ...changes,
    };
}

/** The last one is eaten up. */
/** Reads as 264 kcal in 100 g, with 30 g in one piece. */
export function makeLabel(changes: Partial<Label> = {}): Label {
    return {
        name: 'Light cheese', kcal: 264, per_g: 100, protein_g: 30, fat_g: 16, carbs_g: 0.5,
        words: ['cheese', 'grated cheese'], piece_g: 30, per_ml: false, doubtful: false, ...changes,
    };
}

export function makeSnacks(): Snack[] {
    return [
        { id: 1, name: 'Protein bar', kcal: 190, count: 2 },
        { id: 2, name: 'Chocolate', kcal: 540, count: 1 },
        { id: 3, name: 'Yoghurt', kcal: 120, count: 1 },
        { id: 4, name: 'Cookies', kcal: 90, count: 0 },
    ];
}

/** Chooses a picture in the file field, as the camera of a phone does. */
export async function pickPhoto(fixture: ComponentFixture<unknown>): Promise<void> {
    const field = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(field, 'files', { value: [new File(['x'], 'photo.jpg')], configurable: true });
    field.dispatchEvent(new Event('change'));
    await new Promise(done => setTimeout(done));
    await fixture.whenStable();
}
