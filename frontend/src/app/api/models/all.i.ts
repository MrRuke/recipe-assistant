import { Meal, Nutrition } from './nutrition.i';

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
    servings?: number | null;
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

export interface CatalogGroup {
    groupName: string;
    values: string[];
}

export interface SavedRecipe {
    id: number;
    original_query: string;
    recipe_data: Recipe;
    /** Null until the calories have been calculated. */
    nutrition: Nutrition | null;
    created_at: string;
}