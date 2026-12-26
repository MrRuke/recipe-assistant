import { Injectable, signal } from '@angular/core';
import { RUSSIAN, Text } from './russian';

export type Language = 'en' | 'ru';

@Injectable({
    providedIn: 'root'
})
export class LanguageService {
    public language = signal<Language>(localStorage.getItem('language') === 'ru' ? 'ru' : 'en');

    setLanguage(language: Language): void {
        this.language.set(language);
        localStorage.setItem('language', language);
    }

    /** Shows an English text in the chosen language, with each {name} filled in. */
    readonly t = (text: Text, values: Record<string, string | number> = {}): string =>
        this.translate(text).replace(/\{(\w+)\}/g, (all, name) => String(values[name] ?? all));

    /** For texts that come from the server; unknown ones stay as they are. */
    translate(text: string): string {
        return (this.language() === 'ru' && (RUSSIAN as Record<string, string>)[text]) || text;
    }
}
