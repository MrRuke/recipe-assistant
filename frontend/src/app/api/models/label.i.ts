/** What was read from a package; null for what was not readable. */
export interface Label {
    name: string;
    /** This and the macros are for `per_g` grams. */
    kcal: number | null;
    per_g: number;
    protein_g: number | null;
    fat_g: number | null;
    carbs_g: number | null;
    /** Everyday names a recipe would use for it. */
    words: string[];
    /** The weight of one piece, when it is printed. */
    piece_g: number | null;
    /** The package gives values for millilitres, which count as grams. */
    per_ml: boolean;
    /** The calories do not fit protein, fat and carbs. */
    doubtful: boolean;
}
