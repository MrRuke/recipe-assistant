import { TestBed } from '@angular/core/testing';
import { ToastService } from '../../services/toast.service';
import { ToastComponent } from './toast.component';

describe('ToastComponent', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('hides a message after its duration', () => {
        const toast = TestBed.createComponent(ToastComponent).componentInstance;
        TestBed.inject(ToastService).show('Hello', 'info', 1000);
        expect(toast.message()).toBe('Hello');
        vi.advanceTimersByTime(1000);
        expect(toast.message()).toBeNull();
    });

    it('looks like its type', () => {
        const fixture = TestBed.createComponent(ToastComponent);
        TestBed.inject(ToastService).show('Saved', 'success');
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.toast.success').textContent).toContain('Saved');
    });

    it('keeps a newer message for its full duration', () => {
        const toast = TestBed.createComponent(ToastComponent).componentInstance;
        const service = TestBed.inject(ToastService);
        service.show('Generating', 'info', 1000);
        vi.advanceTimersByTime(900);
        service.show('Failed', 'error', 1000);
        vi.advanceTimersByTime(500);
        expect(toast.message()).toBe('Failed');
    });
});
