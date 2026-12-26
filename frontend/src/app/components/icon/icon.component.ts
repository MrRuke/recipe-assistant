import { Component, input } from '@angular/core';

/** Outline icons on a 24 x 24 grid, one path each. */
const ICONS = {
    pot: 'M5 10h14v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM3 10h18M9.5 6.5c-1-1.2 1-2 0-3.5M14.5 6.5c-1-1.2 1-2 0-3.5',
    book: 'M19 17.5H7a2 2 0 0 0 0 4h12V3H7a2 2 0 0 0-2 2v14.5M9 7.5h6',
    people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6'
        + 'M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.5c2.2.8 3.5 2.9 3.5 5.5',
    sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2'
        + 'M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
    moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
    flame: 'M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5.3 1.5 1 2.2 2 2.5C10 9 10.5 5.5 12 3z',
    basket: 'M3.5 10h17l-1.7 8.4a2 2 0 0 1-2 1.6H7.2a2 2 0 0 1-2-1.6zM8 10l3-6M16 10l-3-6M10 14v2.5M14 14v2.5',
    swap: 'M4 8h15l-3.5-3.5M20 16H5l3.5 3.5',
    note: 'M6 3.5h12A1.5 1.5 0 0 1 19.5 5v9L14 20.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5zM8.5 8.5h7M8.5 12.5h4',
    cutlery: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2.5 1-3.5 4-3.5 7v3H17',
    diary: 'M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19V5A1.5 1.5 0 0 1 6 3.5zM8 9l1.2 1.2L11.5 8M14 9h2.5M8 15l1.2 1.2 2.3-2.2M14 15h2.5',
    camera: 'M4.5 7.5h3L9 5h6l1.5 2.5h3A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V9a1.5 1.5 0 0 1 1.5-1.5z'
        + 'M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
    trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.5h6.4a1.5 1.5 0 0 0 1.5-1.5l.8-12M10 11v5.5M14 11v5.5',
    back: 'M19 12H5M11 6l-6 6 6 6',
    close: 'M6 6l12 12M18 6L6 18',
};

export type IconName = keyof typeof ICONS;

/** A decorative icon; the text or label next to it carries the meaning. */
@Component({
    selector: 'app-icon',
    template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
      stroke-linejoin="round" aria-hidden="true"><path [attr.d]="paths[name()]" /></svg>
  `,
    styles: `
    :host { display: inline-flex; flex: none; }
    svg { width: 1.25em; height: 1.25em; }
  `,
})
export class IconComponent {
    readonly name = input.required<IconName>();
    protected readonly paths = ICONS;
}
