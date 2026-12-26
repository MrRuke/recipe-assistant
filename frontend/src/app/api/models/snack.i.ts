export interface SnackForm {
    name: string;
    /** For one piece. */
    kcal: number;
    count: number;
}

/** A snack at home; at zero it is eaten up but can be bought again. */
export interface Snack extends SnackForm {
    id: number;
}
