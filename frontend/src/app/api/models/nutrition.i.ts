import { Macros } from './all.i';

/** Values per 100 g. */
export interface FoodValues {
    kcal: number;
    protein_g: number;
    fat_g: number;
    carbs_g: number;
}

export interface UsdaFood extends FoodValues {
    id: number;
    name: string;
}

export interface Food extends FoodValues {
    name: string;
    /** Where the values come from; 'own' is a correction by the household. */
    /** 'product' is one of the household's products, 'label' was written into the name. */
    source: 'usda' | 'ai' | 'own' | 'product' | 'label';
    usda_name: string | null;
}

export type FoodCorrection = { name: string } & (FoodValues | { usda_id: number });

export interface NutritionItem {
    name: string;
    amount: string;
    /** Null when the recipe gives no amount. */
    grams: number | null;
    grams_source: 'amount' | 'ai' | 'own' | 'missing';
    kcal: number | null;
    food: Food | null;
    /** Set when the calories hold for this meal only. */
    values?: FoodValues;
}

/** Calculated for the whole dish. */
export interface Nutrition {
    macros: Macros;
    items: NutritionItem[];
}

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface Portion {
    member_id: number;
    name: string;
    target_kcal: number;
    percent: number;
    macros: Macros;
    grams: number | null;
    /** What the target follows from; null when the diary was not used. */
    today: {
        /** Null when no other meal was written down. */
        eaten_kcal: number | null;
        left_kcal: number;
        usual_kcal: number;
    } | null;
}

/** Who eats which meal. The day is given to fit the meal to what is left of it. */
export interface Eating {
    people: number[];
    meal: Meal;
    day: string | null;
    /** How many portions each of the people eats, when they count instead of following targets. */
    counts?: number[];
}

export interface Portions {
    /** The whole cooked dish; null when nobody weighed or estimated it. */
    cooked: { grams: number; estimated: boolean } | null;
    portions: Portion[];
    leftover: { percent: number; calories: number; grams: number | null; portions?: number | null } | null;
}

/** What a recipe would become for the chosen people and meal. */
export interface AdaptedPreview {
    factor: number;
    target_kcal: number;
    calories: number;
    ingredients: { name: string; before: string; after: string }[];
}

export interface MemberForm {
    name: string;
    height_cm: number | null;
    weight_kg: number | null;
    age: number | null;
    sex: 'male' | 'female' | null;
    activity: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active' | null;
    goal: 'lose' | 'maintain' | 'gain' | null;
    own_daily_kcal: number | null;
}

export interface Member extends MemberForm {
    id: number;
    daily_kcal: number;
    /** What the weight trend added to the formula. */
    adjustment_kcal: number;
}
