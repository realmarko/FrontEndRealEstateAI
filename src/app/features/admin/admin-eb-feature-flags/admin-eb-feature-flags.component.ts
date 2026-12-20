import { Component, OnInit, signal } from '@angular/core';
import { finalize } from 'rxjs/operators';
import { EbEnvironment, EbFeatureFlag, EbFeatureFlagsService } from '../../../core/services/eb-feature-flags.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { SeoService } from '../../../core/services/seo.service';

// Identifies one toggle in the grid (one flag x one environment) — used both for the "are you
// sure" inline confirm step below and for per-toggle saving state, since two different
// (key, environment) pairs can be mid-save at the same time.
interface ToggleId {
  key: string;
  environment: EbEnvironment;
}

function sameToggle(a: ToggleId, b: ToggleId): boolean {
  return a.key === b.key && a.environment === b.environment;
}

@Component({
  selector: 'app-admin-eb-feature-flags',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './admin-eb-feature-flags.component.html',
  styleUrl: './admin-eb-feature-flags.component.css'
})
export class AdminEbFeatureFlagsComponent implements OnInit {
  // Iterated from the template's @for instead of an inline `['dev', 'prod'] as const` — the
  // Angular template compiler doesn't narrow that inline literal's element type, so every
  // call site below ends up typed as plain `string` and fails to match EbEnvironment.
  readonly environments: EbEnvironment[] = ['dev', 'prod'];

  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly flags = signal<EbFeatureFlag[]>([]);

  // A clicked toggle doesn't fire immediately — flipping one of these restarts a real EBS
  // environment, so it first arms an inline "¿seguro?" confirm instead of a native confirm()
  // dialog (consistent with no other admin page in this app using one).
  readonly pendingConfirm = signal<ToggleId | null>(null);
  readonly saving = signal<ToggleId | null>(null);

  constructor(
    private readonly ebFeatureFlags: EbFeatureFlagsService,
    private readonly notification: NotificationService,
    seo: SeoService
  ) {
    seo.set({ title: 'Banderas de Elastic Beanstalk (admin)', description: 'Prender o apagar banderas de EBS en dev y prod.', path: '/admin/eb-feature-flags' });
  }

  ngOnInit(): void {
    this.load();
  }

  isPending(key: string, environment: EbEnvironment): boolean {
    const pending = this.pendingConfirm();
    return pending !== null && sameToggle(pending, { key, environment });
  }

  isSaving(key: string, environment: EbEnvironment): boolean {
    const current = this.saving();
    return current !== null && sameToggle(current, { key, environment });
  }

  // First click on a toggle just arms the confirm row under it — nothing is sent to the backend
  // yet. A click on a DIFFERENT toggle while one is armed replaces it rather than stacking
  // confirms, since only one change makes sense to apply at a time here.
  requestToggle(key: string, environment: EbEnvironment): void {
    this.pendingConfirm.set({ key, environment });
  }

  cancelToggle(): void {
    this.pendingConfirm.set(null);
  }

  confirmToggle(flag: EbFeatureFlag, environment: EbEnvironment): void {
    const nextValue = environment === 'dev' ? !flag.devValue : !flag.prodValue;
    const toggleId: ToggleId = { key: flag.key, environment };
    this.pendingConfirm.set(null);
    this.saving.set(toggleId);

    this.ebFeatureFlags
      .setFlag(flag.key, environment, nextValue)
      .pipe(finalize(() => this.saving.set(null)))
      .subscribe({
        next: () => {
          // Optimistic: AWS applies this over the next ~1-2 min (environment restart), there's
          // nothing to re-read yet that would reflect the change sooner than that.
          this.flags.update((current) =>
            current.map((f) =>
              f.key === flag.key ? { ...f, [environment === 'dev' ? 'devValue' : 'prodValue']: nextValue } : f
            )
          );
          this.notification.success('adminEbFeatureFlags.applySuccess');
        },
        error: () => this.notification.error('adminEbFeatureFlags.applyError')
      });
  }

  private load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.pendingConfirm.set(null);

    this.ebFeatureFlags
      .getAll()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (result) => this.flags.set(result),
        error: () => this.loadError.set(true)
      });
  }
}
