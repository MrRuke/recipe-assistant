export interface WeighIn {
    day: string;
    weight_kg: number;
    /** Smoothed over about a week. */
    trend_kg: number;
}

export interface WeightAdvice {
    status: 'collecting' | 'no_goal' | 'on_track' | 'suggestion' | 'above_target' | 'below_target'
        | 'low_weight' | 'at_minimum';
    daily_kcal: number;
    suggested_kcal: number | null;
    rate_kg_week: number | null;
    goal_kg_week: number | null;
    weigh_ins_left: number;
    days_left: number;
    /** Days with something in the diary, out of the days compared. */
    diary_days: number;
    period_days: number;
    too_fast: boolean;
    see_doctor: boolean;
}

export interface WeightLog {
    weights: WeighIn[];
    advice: WeightAdvice;
}
