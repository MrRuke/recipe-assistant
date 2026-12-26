import { FoodValues } from './nutrition.i';

/** A packaged food the household buys. Values are per 100 g. */
export interface Product extends FoodValues {
    id: number;
    name: string;
    /** Other names that mean this product, such as "cheese". */
    words: string[];
    /** Whether protein, fat and carbs were typed in or estimated; null when unknown. */
    macros_source: 'own' | 'ai' | null;
}

/** Values as on the label, for any weight. Without macros they are estimated. */
export interface ProductForm {
    name: string;
    kcal: number;
    per_g: number;
    protein_g: number | null;
    fat_g: number | null;
    carbs_g: number | null;
    words: string[];
}
