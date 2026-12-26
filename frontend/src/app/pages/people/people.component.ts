import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NutritionService } from '../../api/nutrition.service';
import { Member, MemberForm } from '../../api/models/nutrition.i';
import { AccountComponent } from '../../components/account/account.component';
import { WeightService } from '../../api/weight.service';
import { toDay } from '../../services/day';
import { ToastService } from '../../services/toast.service';
import { LanguageService } from '../../services/language.service';
import { Text } from '../../services/russian';

type BodyControls = { [K in keyof Omit<MemberForm, 'name' | 'own_daily_kcal'>]: FormControl<MemberForm[K]> };

/** The people who share meals, and how much each should eat in a day. */
@Component({
    selector: 'app-people',
    imports: [AccountComponent, ReactiveFormsModule],
    templateUrl: './people.component.html',
    styleUrls: ['../../forms.css', './people.component.css'],
})
export class PeopleComponent implements OnInit {
    private nutritionService = inject(NutritionService);
    private weightService = inject(WeightService);
    private toastService = inject(ToastService);
    private fb = inject(NonNullableFormBuilder);

    private language = inject(LanguageService);
    protected t = this.language.t;
    protected members = signal<Member[]>([]);
    /** Null while the form is closed; the id is null for a new person. */
    protected editing = signal<{ id: number | null } | null>(null);
    protected knowsNumber = signal(false);
    protected saving = signal(false);

    protected name = this.fb.control('', Validators.required);
    protected ownNumber = new FormControl<number | null>(null, [
        Validators.required, Validators.min(1000), Validators.max(6000),
    ]);
    protected body = new FormGroup<BodyControls>({
        height_cm: new FormControl(null, [Validators.required, Validators.min(120), Validators.max(230)]),
        weight_kg: new FormControl(null, [Validators.required, Validators.min(30), Validators.max(300)]),
        age: new FormControl(null, [Validators.required, Validators.min(18), Validators.max(110)]),
        sex: new FormControl(null, Validators.required),
        activity: new FormControl(null, Validators.required),
        goal: new FormControl(null, Validators.required),
    });

    ngOnInit(): void {
        this.load();
    }

    protected edit(member: Member | null): void {
        this.name.reset(member?.name ?? '');
        this.ownNumber.reset(member?.own_daily_kcal ?? null);
        this.body.reset(member ?? {});
        this.knowsNumber.set(!!member?.own_daily_kcal);
        this.editing.set({ id: member?.id ?? null });
    }

    protected save(): void {
        const editing = this.editing();
        if (!editing || this.saving()) return;
        const problem = this.findProblem();
        if (problem) {
            this.toastService.show(this.t(problem), 'error');
            return;
        }
        const nothing = { height_cm: null, weight_kg: null, age: null, sex: null, activity: null, goal: null };
        const member: MemberForm = {
            name: this.name.value.trim(),
            ...(this.knowsNumber() ? nothing : this.body.getRawValue()),
            own_daily_kcal: this.knowsNumber() ? this.ownNumber.value : null,
        };

        this.saving.set(true);
        this.nutritionService.saveMember(member, editing.id).subscribe({
            next: () => {
                this.saving.set(false);
                this.editing.set(null);
                this.load();
            },
            error: (err: HttpErrorResponse) => {
                console.error(err);
                this.saving.set(false);
                const reason: string | undefined = err.error?.detail?.[0]?.msg;
                this.toastService.show(reason?.startsWith('Value error, ')
                    ? this.language.translate(reason.slice('Value error, '.length))
                    : this.t('Could not save this person'), 'error');
            },
        });
    }

    protected remove(member: Member): void {
        if (!confirm(this.t('Remove {name} and their food diary?', { name: member.name }))) return;
        this.nutritionService.deleteMember(member.id).subscribe({
            next: () => this.load(),
            error: (err) => {
                console.error(err);
                this.toastService.show(this.t('Could not remove this person'), 'error');
            },
        });
    }

    protected undoTarget(member: Member): void {
        this.weightService.undoTarget(member.id, toDay()).subscribe({
            next: () => this.load(),
            error: (err) => {
                console.error(err);
                this.toastService.show(this.t('Could not save the change'), 'error');
            },
        });
    }

    private findProblem(): Text | null {
        if (!this.name.value.trim()) return 'Give this person a name';
        if (this.knowsNumber()) {
            return this.ownNumber.valid ? null : 'The daily number must be between 1000 and 6000 kcal';
        }
        const whole = [this.body.value.height_cm, this.body.value.age].every(Number.isInteger);
        return this.body.valid && whole
            ? null
            : 'Fill in every field: height 120-230 cm, weight 30-300 kg, age 18-110';
    }

    private load(): void {
        this.nutritionService.getMembers().subscribe({
            next: ({ members }) => this.members.set(members),
            error: (err) => {
                console.error(err);
                this.toastService.show(this.t('Could not load the people'), 'error');
            },
        });
    }
}
