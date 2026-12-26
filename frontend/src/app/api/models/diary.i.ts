import { Macros } from './all.i';
import { FoodValues, Meal, NutritionItem } from './nutrition.i';
import { UsualMeal } from './usual-meal.i';

export interface EatenFood {
    name: string;
    grams: number;
    grams_source: 'amount' | 'ai' | 'own';
    /** Calories written for this meal; they win over the food list. */
    values?: FoodValues;
}

/** A checked meal, ready for the diary. The server counts its calories. */
export interface DiaryMeal {
    /** The saved recipe this was a portion of. */
    recipe_id?: number;
    meal: Meal;
    title: string;
    items: EatenFood[];
}

export interface DiaryEntry {
    id: number;
    recipe_id?: number | null;
    /** Set when it was picked from the usual meals. */
    usual_id?: number | null;
    /** Set when it came from the snack fridge. */
    snack_id?: number | null;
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

/** What a person can add with a few taps. */
export interface DiaryChoices {
    usual: UsualMeal[];
    recipes: RecipeChoice[];
    meals: MealChoice[];
}

export interface RecipeChoice {
    recipe_id: number;
    title: string;
    /** How many portions it makes, when known. */
    servings: number | null;
    /** How many portions this person ate last time. */
    count: number | null;
    dish_kcal: number | null;
}

export interface MealChoice {
    title: string;
    meal: Meal;
    calories: number;
    items: EatenFood[];
}

export interface DiaryPortion {
    recipeId: number;
    count: number;
    meal: Meal;
}
