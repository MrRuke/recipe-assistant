import { afterEveryRender, Directive, ElementRef, inject } from '@angular/core';

/** Long text stays visible: the field grows with it. New browsers do this from styles.css alone. */
@Directive({
    selector: 'textarea',
    host: { '(input)': 'grow()' },
})
export class GrowDirective {
    private field = inject<ElementRef<HTMLTextAreaElement>>(ElementRef).nativeElement;
    private needed = !globalThis.CSS?.supports?.('field-sizing', 'content');
    private lastText: string | null = null;

    constructor() {
        afterEveryRender(() => {
            if (this.field.value !== this.lastText) this.grow();
        });
    }

    protected grow(): void {
        this.lastText = this.field.value;
        if (!this.needed) return;
        this.field.style.height = 'auto';
        // The border is not part of scrollHeight.
        this.field.style.height = `${this.field.scrollHeight + 2}px`;
    }
}
