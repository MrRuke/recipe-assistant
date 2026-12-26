import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GrowDirective } from './grow.directive';

@Component({ imports: [GrowDirective], template: '<textarea></textarea>' })
class HostComponent {}

describe('GrowDirective', () => {
    function type(height: number): string {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        const field = fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
        Object.defineProperty(field, 'scrollHeight', { value: height });
        field.dispatchEvent(new Event('input'));
        return field.style.height;
    }

    afterEach(() => vi.unstubAllGlobals());

    it('makes the field as high as its text', () => {
        vi.stubGlobal('CSS', { supports: () => false });
        expect(type(140)).toBe('142px');
    });

    it('leaves it to the browser where the browser can do it', () => {
        vi.stubGlobal('CSS', { supports: () => true });
        expect(type(140)).toBe('');
    });
});
