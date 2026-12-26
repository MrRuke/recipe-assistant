import { TestBed } from '@angular/core/testing';
import { MacrosComponent } from './macros.component';

describe('MacrosComponent', () => {
    it('sizes the bar by calories, not by grams, and leaves out what is zero', async () => {
        const fixture = TestBed.createComponent(MacrosComponent);
        fixture.componentRef.setInput('macros', { calories: 170, protein_g: 20, fat_g: 10, carbs_g: 0 });
        await fixture.whenStable();

        const bar: HTMLElement[] = [...fixture.nativeElement.querySelectorAll('.bar span')];
        expect(bar.map(part => [part.className, part.style.flexGrow])).toEqual([['protein', '80'], ['fat', '90']]);
        expect(fixture.nativeElement.querySelector('.parts').textContent).toContain('0 g');
    });
});
