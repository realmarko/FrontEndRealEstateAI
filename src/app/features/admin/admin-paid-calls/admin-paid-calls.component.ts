import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { PaidCalls, PaidCallsGroup, PaidCallsService } from '../../../core/services/paid-calls.service';
import { SeoService } from '../../../core/services/seo.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

interface SiteTotal {
  period: string;
  accepted: number;
  rejected: number;
  failed: number;
}

// How many billed requests the site made, by whom and from which page.
@Component({
  selector: 'app-admin-paid-calls',
  standalone: true,
  imports: [DatePipe, TranslatePipe],
  templateUrl: './admin-paid-calls.component.html',
  styleUrl: './admin-paid-calls.component.css'
})
export class AdminPaidCallsComponent {
  private readonly service = inject(PaidCallsService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;

  protected readonly groups: PaidCallsGroup[] = ['day', 'week', 'month'];
  protected readonly group = signal<PaidCallsGroup>('day');
  protected readonly data = signal<PaidCalls | null>(null);
  protected readonly failed = signal(false);

  // The whole site's history: the per-user rows added up by period.
  protected readonly totals = computed<SiteTotal[]>(() => {
    const byPeriod = new Map<string, SiteTotal>();
    for (const row of this.data()?.periods ?? []) {
      const total = byPeriod.get(row.period) ?? { period: row.period, accepted: 0, rejected: 0, failed: 0 };
      total.accepted += row.accepted;
      total.rejected += row.rejected;
      total.failed += row.failed;
      byPeriod.set(row.period, total);
    }
    return [...byPeriod.values()];
  });

  // The longest bar in the chart.
  protected readonly peak = computed(() => Math.max(1, ...this.totals().map((t) => t.accepted)));

  constructor() {
    inject(SeoService).set({ title: 'Consultas de pago', description: 'Consultas a servicios de pago por usuario, página y fecha.', path: '/admin/consultas-de-pago' });
    this.load('day');
  }

  protected load(group: PaidCallsGroup): void {
    this.group.set(group);
    this.failed.set(false);
    this.request?.unsubscribe();
    this.request = this.service
      .get(group)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => this.data.set(data),
        error: () => this.failed.set(true)
      });
  }
}
