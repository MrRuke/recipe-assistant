import { TestBed } from '@angular/core/testing';
import { ToastService } from '../../services/toast.service';
import { ToastComponent } from './toast.component';

describe('ToastComponent', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('hides a message after its duration', () => {
        const toast = TestBed.createComponent(ToastComponent).componentInstance;
        TestBed.inject(ToastService).show('Hello', 1000);
        expect(toast.message()).toBe('Hello');
        vi.advanceTimersByTime(1000);
        expect(toast.message()).toBeNull();
    });

    it('keeps a newer message for its full duration', () => {
        const toast = TestBed.createComponent(ToastComponent).componentInstance;
        const service = TestBed.inject(ToastService);
        service.show('Generating', 1000);
        vi.advanceTimersByTime(900);
        service.show('Failed', 1000);
        vi.advanceTimersByTime(500);
        expect(toast.message()).toBe('Failed');
    });
});
