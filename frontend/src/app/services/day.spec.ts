import { mealNow, shiftDay, toDay } from './day';

describe('days', () => {
    it('uses the local calendar day, also just after midnight', () => {
        expect(toDay(new Date(2026, 0, 5, 0, 10))).toBe('2026-01-05');
        expect(toDay(new Date(2026, 0, 5, 23, 50))).toBe('2026-01-05');
    });

    it('crosses months, years and clock changes', () => {
        expect(shiftDay('2027-01-01', -1)).toBe('2026-12-31');
        expect(shiftDay('2028-02-28', 1)).toBe('2028-02-29');
        expect(shiftDay('2026-03-28', 1)).toBe('2026-03-29');
        expect(shiftDay('2026-03-29', 1)).toBe('2026-03-30');
    });

    it('guesses the meal from the hour', () => {
        expect([8, 13, 19, 23].map(mealNow)).toEqual(['breakfast', 'lunch', 'dinner', 'snack']);
    });
});
