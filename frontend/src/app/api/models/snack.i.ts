export interface SnackForm {
    name: string;
    /** For one piece. */
    kcal: number;
    count: number;
    /** Known from a label; estimated when they are left out. */
    protein_g?: number | null;
    fat_g?: number | null;
    carbs_g?: number | null;
}

/** A snack at home; at zero it is eaten up but can be bought again. */
export interface Snack extends SnackForm {
    id: number;
}
