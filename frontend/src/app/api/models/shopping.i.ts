export interface ShoppingItem {
    id: number;
    name: string;
    /** As written in the recipes, added up where possible; may be empty. */
    amount: string;
    ticked: boolean;
}

export type NewShoppingItem = Pick<ShoppingItem, 'name' | 'amount'>;
