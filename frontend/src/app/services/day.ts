import { Meal } from '../api/models/nutrition.i';

/** The local calendar day as YYYY-MM-DD; toISOString would give the day in London. */
export function toDay(date = new Date()): string {
    const two = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function fromDay(day: string): Date {
    const [year, month, date] = day.split('-').map(Number);
    return new Date(year, month - 1, date);
}

export function shiftDay(day: string, by: number): string {
    const date = fromDay(day);
    date.setDate(date.getDate() + by);
    return toDay(date);
}

export function mealNow(hour = new Date().getHours()): Meal {
    if (hour < 11) return 'breakfast';
    if (hour < 16) return 'lunch';
    return hour < 22 ? 'dinner' : 'snack';
}
