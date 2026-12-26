import { Meal, Nutrition, Portions } from './nutrition.i';

export interface Macros {
    calories: number;
    protein_g: number;
    fat_g: number;
    carbs_g: number;
}

export interface Ingredient {
    name: string;
    amount: string;
}

export interface Recipe {
    title: string;
    description: string;
    /** Null when the calories are not known. */
    macros: Macros | null;
    prep_time_minutes: number | null;
    ingredients: Ingredient[];
    steps: string[];
    substitutions: string[];
    /** 'own' for recipes the household wrote; absent for AI recipes. */
    source?: 'own';
    /** How many portions it makes; for an adapted recipe, how many people it is for. */
    servings?: number | null;
    /** How many portions each person ate last time, by person id. */
    eaten_portions?: Record<number, number>;
    /** What the whole cooked dish weighs, and whether AI guessed it or the household weighed it. */
    cooked_weight_g?: number;
    cooked_weight_source?: 'ai' | 'own';
    /** The meal whose targets set the amounts; absent when the recipe was not adapted. */
    adapted?: Meal;
    notes?: string;
}

/** The fields people can fill in; the server decides the rest of a Recipe. */
export interface RecipeForm {
    title: string;
    servings: number | null;
    prep_time_minutes: number | null;
    ingredients: Ingredient[];
    steps: string[];
    notes: string;
}

/** A new recipe, counted and shared but not saved. */
export interface PortionedRecipe {
    recipe_data: Recipe;
    /** Null when the calories could not be counted. */
    nutrition: Nutrition | null;
    portions: Portions | null;
}

/** Who a new recipe is for. */
export interface RecipeChoice {
    query: string;
    member_ids: number[];
    meal: Meal;
    /** Fits the meal to what is left of this day; null for the usual portions. */
    day: string | null;
}

export interface SavedRecipe {
    id: number;
    original_query: string;
    recipe_data: Recipe;
    /** Null until the calories have been calculated. */
    nutrition: Nutrition | null;
    created_at: string;
}