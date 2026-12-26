import { TestBed } from '@angular/core/testing';
import { makeNutrition, makeOwnRecipe, makeRecipe } from '../../testing';
import { CardComponent } from './card.component';

describe('CardComponent', () => {
    it('shows the recipe with English units', async () => {
        const fixture = TestBed.createComponent(CardComponent);
        fixture.componentRef.setInput('recipe', makeRecipe('Salmon soup'));
        await fixture.whenStable();

        const text = fixture.nativeElement.textContent;
        expect(text).toContain('Salmon soup');
        expect(text).toContain('200g');
        expect(text).toContain('Boil water');
        expect(text).toContain('40 min');
        expect(text).toContain('341 kcal (AI estimate)');
        expect(text).not.toContain('Ours');
        expect(text).not.toContain('Feeds');
        expect(text).not.toContain('Notes');
    });

    it('shows calculated calories instead of the AI estimate', async () => {
        const fixture = TestBed.createComponent(CardComponent);
        fixture.componentRef.setInput('recipe', makeRecipe());
        fixture.componentRef.setInput('nutrition', makeNutrition());
        await fixture.whenStable();

        const text = fixture.nativeElement.textContent;
        expect(text).toContain('847 kcal in the whole dish');
        expect(text).toContain('82 g');
        expect(text).not.toContain('341');
        expect(text).not.toContain('AI estimate');
    });

    it('marks an adapted recipe and warns about amounts in its steps', async () => {
        const fixture = TestBed.createComponent(CardComponent);
        const adapted = { ...makeRecipe(), adapted: 'dinner' as const, steps: ['Add 400 g salmon'] };
        fixture.componentRef.setInput('recipe', adapted);
        await fixture.whenStable();
        expect(fixture.nativeElement.textContent).toContain('Adapted: dinner');
        expect(fixture.nativeElement.querySelector('.old-amounts')).not.toBeNull();

        fixture.componentRef.setInput('recipe', { ...adapted, steps: ['Boil for 5 minutes'] });
        await fixture.whenStable();
        expect(fixture.nativeElement.querySelector('.old-amounts')).toBeNull();
    });

    it('shows an own recipe without inventing what is unknown', async () => {
        const fixture = TestBed.createComponent(CardComponent);
        fixture.componentRef.setInput('recipe', makeOwnRecipe());
        await fixture.whenStable();

        const text = fixture.nativeElement.textContent;
        expect(text).toContain('Ours');
        expect(text).toContain('Portions: 2');
        expect(text).toContain('Less salt');
        expect(text).toContain('Calories not calculated yet');
        for (const absent of ['min', 'kcal', 'Protein', 'Substitutions', 'How to cook', '—']) {
            expect(text).not.toContain(absent);
        }
    });
});
