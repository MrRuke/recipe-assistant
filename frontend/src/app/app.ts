import { Component, inject, OnInit, signal } from '@angular/core';
import { IsActiveMatchOptions, RouterModule } from '@angular/router';
import { IconComponent } from './components/icon/icon.component';
import { ToastComponent } from './components/toast.component/toast.component';
import { LanguageService } from './services/language.service';

@Component({
    selector: 'app-root',
    imports: [RouterModule, IconComponent, ToastComponent],
    templateUrl: './app.html',
    styleUrl: './app.css'
})
export class App implements OnInit {
    private language = inject(LanguageService);
    protected t = this.language.t;
    protected lang = this.language.language;
    protected isDark = signal(false);

    // The catalog opens this tab with a ?q= parameter, which must not affect highlighting.
    protected readonly createTabMatch: IsActiveMatchOptions = {
        paths: 'exact',
        queryParams: 'ignored',
        fragment: 'ignored',
        matrixParams: 'ignored',
    };

    ngOnInit() {
        const savedTheme = localStorage.getItem('theme');
        if (savedTheme === 'dark') {
            this.setTheme(true);
        } else {
            this.setTheme(false); // Default to light
        }
    }

    protected toggleTheme() {
        this.setTheme(!this.isDark());
    }

    protected setLanguage(language: string) {
        this.language.setLanguage(language === 'ru' ? 'ru' : 'en');
    }

    private setTheme(dark: boolean) {
        this.isDark.set(dark);
        const body = document.body;
        if (dark) {
            body.classList.add('dark-theme');
            localStorage.setItem('theme', 'dark');
        } else {
            body.classList.remove('dark-theme');
            localStorage.setItem('theme', 'light');
        }
    }
}
