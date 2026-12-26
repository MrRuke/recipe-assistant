import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SessionService } from '../../services/session.service';
import { ToastService } from '../../services/toast.service';
import { AccountComponent } from './account.component';

describe('AccountComponent', () => {
    let fixture: ComponentFixture<AccountComponent>;
    let page: HTMLElement;
    let http: HttpTestingController;
    let toasts: string[];

    beforeEach(async () => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        http = TestBed.inject(HttpTestingController);
        toasts = [];
        TestBed.inject(ToastService).getToast$().subscribe(toast => toasts.push(toast.msg));
        TestBed.inject(SessionService).check();
        http.expectOne('/api/auth/me').flush({ name: 'Anna' });
        fixture = TestBed.createComponent(AccountComponent);
        page = fixture.nativeElement;
        await fixture.whenStable();
    });

    async function changePassword(current: string, next: string, again: string): Promise<void> {
        if (!page.querySelector('input')) page.querySelector<HTMLElement>('.change-password')!.click();
        await fixture.whenStable();
        page.querySelectorAll<HTMLInputElement>('input[type=password]').forEach((field, index) =>
            field.value = [current, next, again][index]);
        page.querySelector<HTMLElement>('.save-btn')!.click();
        await fixture.whenStable();
    }

    it('shows who is logged in and logs out', () => {
        expect(page.textContent).toContain('Anna');
        page.querySelector<HTMLElement>('.log-out')!.click();
        http.expectOne('/api/auth/logout').flush({});
        expect(TestBed.inject(SessionService).state()).toBe('out');
    });

    it('changes the password', async () => {
        await changePassword('old password', 'a new password', 'a new password');
        const request = http.expectOne('/api/auth/password');
        expect(request.request.body).toEqual({ current: 'old password', new: 'a new password' });
        request.flush({});
        await fixture.whenStable();
        expect(toasts).toEqual(['Password changed. Your other devices have to log in again.']);
        expect(page.querySelector('input')).toBeNull();
    });

    it('explains what is wrong with a new password', async () => {
        await changePassword('old password', 'short', 'short');
        await changePassword('old password', 'a new password', 'another password');
        http.expectNone('/api/auth/password');
        await changePassword('wrong', 'a new password', 'a new password');
        http.expectOne('/api/auth/password').flush(
            { detail: 'The current password is wrong' }, { status: 403, statusText: 'Forbidden' });
        await fixture.whenStable();
        expect(toasts).toEqual([
            'Use at least 10 characters', 'The two new passwords differ', 'The current password is wrong',
        ]);
        expect(page.querySelector('input')).not.toBeNull();
    });
});
