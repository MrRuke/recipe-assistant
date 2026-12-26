import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { IconComponent } from './components/icon/icon.component';
import { LoginComponent } from './components/login/login.component';
import { ToastComponent } from './components/toast.component/toast.component';
import { LanguageService } from './services/language.service';
import { SessionService } from './services/session.service';

@Component({
    selector: 'app-root',
    imports: [RouterModule, IconComponent, LoginComponent, ToastComponent],
    templateUrl: './app.html',
    styleUrl: './app.css'
})
export class App implements OnInit {
    private language = inject(LanguageService);
    protected t = this.language.t;
    protected lang = this.language.language;
    protected session = inject(SessionService);
    protected isDark = signal(false);

    ngOnInit() {
        this.session.check();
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
