import { Component, computed, inject, signal } from '@angular/core';
import { finalize } from 'rxjs/operators';
import { BusinessTypeCriteriaDetail, BusinessTypeCriteriaService } from '../../../core/services/business-type-criteria.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SeoService } from '../../../core/services/seo.service';
import { StatePanelComponent } from '../../../shared/components/state-panel/state-panel.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

interface NumberField {
  key:
    | 'competitorExclusionRadiusMeters' | 'saturationGoodMax' | 'saturationModerateMax' | 'minLotSizeSqm' | 'maxLotSizeSqm'
    | 'minFrontageMeters' | 'populationRadiusKm' | 'minPopulationInRadius' | 'minCusRatio' | 'minBuildingHeightMeters'
    | 'minParkingSpaces' | 'minAnchorsNearby' | 'huffDistanceDecayExponentOverride';
  required?: boolean;
  integer?: boolean;
  min: number;
  max?: number;
}

export const RADIUS_FIELD: NumberField = { key: 'competitorExclusionRadiusMeters', integer: true, min: 1, max: 5000 };

// Every numeric range a giro's formulas read, besides the radius (edited on the row itself).
export const RANGE_FIELDS: NumberField[] = [
  { key: 'saturationGoodMax', integer: true, min: 0, max: 1000 },
  { key: 'saturationModerateMax', integer: true, min: 0, max: 1000 },
  { key: 'minLotSizeSqm', required: true, min: 0 },
  { key: 'maxLotSizeSqm', min: 0 },
  { key: 'minFrontageMeters', required: true, min: 0 },
  { key: 'populationRadiusKm', min: 0.1, max: 10 },
  { key: 'minPopulationInRadius', integer: true, min: 0 },
  { key: 'minCusRatio', min: 0 },
  { key: 'minBuildingHeightMeters', min: 0 },
  { key: 'minParkingSpaces', integer: true, min: 0 },
  { key: 'minAnchorsNearby', integer: true, min: 0 },
  { key: 'huffDistanceDecayExponentOverride', min: 0.1 }
];

type NumberKey = NumberField['key'];

// What's typed but not saved yet for one giro; a field that isn't here still shows the stored value.
export interface Draft {
  values: Partial<Record<NumberKey, string>>;
  usesGooglePlaces?: boolean;
  requiresThroughTraffic?: boolean;
}

// Builds the full update body (the API replaces every field) from the stored giro plus the draft.
// Returns the first invalid field instead when something typed can't be saved.
export function applyDraft(
  criterion: BusinessTypeCriteriaDetail,
  draft: Draft
): { value: BusinessTypeCriteriaDetail } | { invalid: NumberKey } {
  const value = {
    ...criterion,
    usesGooglePlaces: draft.usesGooglePlaces ?? criterion.usesGooglePlaces,
    requiresThroughTraffic: draft.requiresThroughTraffic ?? criterion.requiresThroughTraffic
  };
  for (const field of [RADIUS_FIELD, ...RANGE_FIELDS]) {
    const raw = draft.values[field.key];
    if (raw === undefined) continue;
    const text = raw.trim();
    if (text === '') {
      if (field.required) return { invalid: field.key };
      (value as Record<NumberKey, number | null>)[field.key] = null;
      continue;
    }
    const parsed = Number(text);
    if (!Number.isFinite(parsed) || parsed < field.min || (field.max !== undefined && parsed > field.max) || (field.integer && !Number.isInteger(parsed))) {
      return { invalid: field.key };
    }
    (value as Record<NumberKey, number | null>)[field.key] = parsed;
  }
  const { saturationGoodMax: good, saturationModerateMax: moderate } = value;
  if (good !== null && moderate !== null && good > moderate) return { invalid: 'saturationModerateMax' };
  return { value };
}

@Component({
  selector: 'app-admin-business-criteria',
  standalone: true,
  imports: [StatePanelComponent, SkeletonLoaderComponent, TranslatePipe],
  templateUrl: './admin-business-criteria.component.html',
  styleUrl: './admin-business-criteria.component.css'
})
export class AdminBusinessCriteriaComponent {
  private readonly service = inject(BusinessTypeCriteriaService);
  private readonly notification = inject(NotificationService);

  protected readonly rangeFields = RANGE_FIELDS;

  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly criteria = signal<BusinessTypeCriteriaDetail[]>([]);
  readonly search = signal('');
  readonly drafts = signal<Record<number, Draft>>({});
  readonly expandedId = signal<number | null>(null);
  readonly savingIds = signal<ReadonlySet<number>>(new Set());
  // The field that failed validation, per giro.
  readonly errors = signal<Record<number, NumberKey | undefined>>({});

  readonly filtered = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.criteria().filter((c) => c.displayName.toLowerCase().includes(term));
  });

  constructor() {
    inject(SeoService).set({ title: 'Giros y fórmulas (admin)', description: 'Radios, uso de Google y rangos de cada giro.', path: '/admin/giros' });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.service
      .fetchDetailed()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (list) => this.criteria.set([...list].sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'))),
        error: () => this.loadError.set(true)
      });
  }

  text(criterion: BusinessTypeCriteriaDetail, key: NumberKey): string {
    return this.drafts()[criterion.id]?.values[key] ?? String(criterion[key] ?? '');
  }

  usesGoogle(criterion: BusinessTypeCriteriaDetail): boolean {
    return this.drafts()[criterion.id]?.usesGooglePlaces ?? criterion.usesGooglePlaces;
  }

  needsThroughTraffic(criterion: BusinessTypeCriteriaDetail): boolean {
    return this.drafts()[criterion.id]?.requiresThroughTraffic ?? criterion.requiresThroughTraffic;
  }

  setThroughTraffic(id: number, requiresThroughTraffic: boolean): void {
    this.patchDraft(id, (draft) => ({ ...draft, requiresThroughTraffic }));
  }

  dirty(id: number): boolean {
    return this.drafts()[id] !== undefined;
  }

  setValue(id: number, key: NumberKey, value: string): void {
    this.patchDraft(id, (draft) => ({ ...draft, values: { ...draft.values, [key]: value } }));
  }

  setUsesGoogle(id: number, usesGooglePlaces: boolean): void {
    this.patchDraft(id, (draft) => ({ ...draft, usesGooglePlaces }));
  }

  toggle(id: number): void {
    this.expandedId.update((current) => (current === id ? null : id));
  }

  discard(id: number): void {
    this.drafts.update(({ [id]: _, ...rest }) => rest);
    this.errors.update(({ [id]: _, ...rest }) => rest);
  }

  save(criterion: BusinessTypeCriteriaDetail): void {
    const id = criterion.id;
    const draft = this.drafts()[id];
    if (!draft || this.savingIds().has(id)) return;

    const result = applyDraft(criterion, draft);
    if ('invalid' in result) {
      this.errors.update((e) => ({ ...e, [id]: result.invalid }));
      // The radius is on the row; every other field needs its panel open to be seen.
      if (result.invalid !== RADIUS_FIELD.key) this.expandedId.set(id);
      return;
    }

    this.setSaving(id, true);
    this.service
      .update(result.value)
      .pipe(finalize(() => this.setSaving(id, false)))
      .subscribe({
        next: (saved) => {
          this.criteria.update((list) => list.map((c) => (c.id === id ? saved : c)));
          // Keep anything typed while the request was in flight.
          if (this.drafts()[id] === draft) this.discard(id);
          this.notification.success('adminBusinessCriteria.saveSuccess');
        },
        error: () => this.notification.error('adminBusinessCriteria.saveError')
      });
  }

  private patchDraft(id: number, change: (draft: Draft) => Draft): void {
    this.drafts.update((all) => ({ ...all, [id]: change(all[id] ?? { values: {} }) }));
    this.errors.update(({ [id]: _, ...rest }) => rest);
  }

  private setSaving(id: number, saving: boolean): void {
    this.savingIds.update((current) => {
      const next = new Set(current);
      if (saving) next.add(id);
      else next.delete(id);
      return next;
    });
  }
}
