import { Macros } from './all.i';
import { Meal, NutritionItem } from './nutrition.i';

export interface EatenFood {
    name: string;
    grams: number;
    grams_source: 'amount' | 'ai' | 'own';
}

/** A checked meal, ready for the diary. The server counts its calories. */
export interface DiaryMeal {
    meal: Meal;
    title: string;
    items: EatenFood[];
}

export interface DiaryEntry {
    id: number;
    day: string;
    meal: Meal;
    title: string;
    macros: Macros;
    items: NutritionItem[];
}

export interface DiaryDay {
    /** Local calendar day, as YYYY-MM-DD. */
    day: string;
    target_kcal: number;
    macros: Macros;
    entries: DiaryEntry[];
    /** Seven days ending on this one; null where nothing was written down. */
    week: { day: string; calories: number | null }[];
}

export interface MealToRead {
    text: string;
    /** A JPEG in base64. */
    photo: string | null;
    language: 'en' | 'ru';
}
