import { TestBed } from '@angular/core/testing';
import { LanguageService } from './language.service';

describe('LanguageService', () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => localStorage.clear());

    it('starts in English', () => {
        expect(TestBed.inject(LanguageService).t('Save')).toBe('Save');
    });

    it('switches to Russian and remembers it', () => {
        TestBed.inject(LanguageService).setLanguage('ru');
        expect(TestBed.inject(LanguageService).t('Save')).toBe('Сохранить');

        TestBed.resetTestingModule();
        expect(TestBed.inject(LanguageService).t('Save')).toBe('Сохранить');
    });

    it('fills in values', () => {
        const language = TestBed.inject(LanguageService);
        expect(language.t('Remove {name}?', { name: 'Anna' })).toBe('Remove Anna?');
        language.setLanguage('ru');
        expect(language.t('Remove {name}?', { name: 'Анна' })).toBe('Удалить запись «Анна»?');
    });

    it('shows an unknown server message as it is', () => {
        const language = TestBed.inject(LanguageService);
        language.setLanguage('ru');
        expect(language.translate('Something new')).toBe('Something new');
    });
});
