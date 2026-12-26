import { Component, OnInit, signal } from '@angular/core';
import { IsActiveMatchOptions, RouterModule } from '@angular/router';
import { ToastComponent } from './components/toast.component/toast.component';

@Component({
    selector: 'app-root',
    imports: [RouterModule, ToastComponent],
    templateUrl: './app.html',
    styleUrl: './app.css'
})
export class App implements OnInit {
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
