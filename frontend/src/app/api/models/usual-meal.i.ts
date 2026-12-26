import { EatenFood } from './diary.i';
import { Meal, NutritionItem } from './nutrition.i';

/** Something always eaten the same way: portions of a recipe, foods, or both. */
export interface UsualMeal {
    id: number;
    title: string;
    recipe: UsualRecipe | null;
    items: NutritionItem[];
    /** Null while its recipe cannot be counted. */
    calories: number | null;
}

export interface UsualRecipe {
    recipe_id: number;
    title: string;
    servings: number | null;
    count: number;
    dish_kcal: number | null;
    /** The recipe was deleted. */
    missing: boolean;
}

export interface UsualMealForm {
    title: string;
    recipe_id: number | null;
    count: number | null;
    items: EatenFood[];
}

/** A usual meal with the amounts of today. */
export interface EatenUsualMeal {
    id: number;
    meal: Meal;
    count: number | null;
    /** For each food in order; 0 leaves it out. */
    grams: number[];
}
