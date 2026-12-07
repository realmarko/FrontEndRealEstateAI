import { Component, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { finalize } from 'rxjs/operators';
import { GeomarketingService, OportunidadSettings } from '../../../core/services/geomarketing.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { SeoService } from '../../../core/services/seo.service';

// Plain percentages in the form (0-100), converted to/from the backend's 0-1 fraction — a visitor
// (well, admin) thinks in "25%", not "0.25".
interface FormValue {
  vialidadWeightPercent: string;
  huffDistanceDecayExponent: string;
  huffMinDistanceMeters: string;
}

function toFormValue(settings: OportunidadSettings): FormValue {
  return {
    vialidadWeightPercent: String(Math.round(settings.vialidadWeight * 100)),
    huffDistanceDecayExponent: String(settings.huffDistanceDecayExponent),
    huffMinDistanceMeters: String(settings.huffMinDistanceMeters)
  };
}

@Component({
  selector: 'app-admin-oportunidad-settings',
  standalone: true,
  imports: [DatePipe, TranslatePipe],
  templateUrl: './admin-oportunidad-settings.component.html',
  styleUrl: './admin-oportunidad-settings.component.css'
})
export class AdminOportunidadSettingsComponent implements OnInit {
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly loadError = signal(false);
  readonly settings = signal<OportunidadSettings | null>(null);
  readonly form = signal<FormValue>({ vialidadWeightPercent: '25', huffDistanceDecayExponent: '2', huffMinDistanceMeters: '150' });

  constructor(
    private readonly geomarketingService: GeomarketingService,
    private readonly notification: NotificationService,
    seo: SeoService
  ) {
    seo.set({ title: 'Pesos de mapa de oportunidad (admin)', description: 'Ajustar el peso de vialidad y los parámetros del modelo de Huff.', path: '/admin/mapa-oportunidad' });
  }

  ngOnInit(): void {
    this.load();
  }

  updateForm<K extends keyof FormValue>(field: K, value: FormValue[K]): void {
    this.form.update((current) => ({ ...current, [field]: value }));
  }

  private load(): void {
    this.loading.set(true);
    this.loadError.set(false);

    this.geomarketingService
      .getOportunidadSettings()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (result) => {
          this.settings.set(result);
          this.form.set(toFormValue(result));
        },
        error: () => this.loadError.set(true)
      });
  }

  save(): void {
    // Same "numeric field can be emptied mid-edit" guard as admin-infrastructure-projects' own
    // form — Number('') is 0, not NaN, so an emptied field would silently save as 0 without this.
    const form = this.form();
    const vialidadWeightPercent = Number(form.vialidadWeightPercent);
    const huffDistanceDecayExponent = Number(form.huffDistanceDecayExponent);
    const huffMinDistanceMeters = Number(form.huffMinDistanceMeters);

    if (form.vialidadWeightPercent.trim() === '' || Number.isNaN(vialidadWeightPercent) || vialidadWeightPercent < 0 || vialidadWeightPercent > 100) {
      this.notification.error('adminOportunidadSettings.invalidVialidadWeight');
      return;
    }
    if (form.huffDistanceDecayExponent.trim() === '' || Number.isNaN(huffDistanceDecayExponent) || huffDistanceDecayExponent <= 0) {
      this.notification.error('adminOportunidadSettings.invalidDecayExponent');
      return;
    }
    if (form.huffMinDistanceMeters.trim() === '' || Number.isNaN(huffMinDistanceMeters) || huffMinDistanceMeters <= 0) {
      this.notification.error('adminOportunidadSettings.invalidMinDistance');
      return;
    }

    this.saving.set(true);
    this.geomarketingService
      .updateOportunidadSettings({
        vialidadWeight: vialidadWeightPercent / 100,
        huffDistanceDecayExponent,
        huffMinDistanceMeters
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (result) => {
          this.settings.set(result);
          this.form.set(toFormValue(result));
          this.notification.success('adminOportunidadSettings.saveSuccess');
        },
        error: () => this.notification.error('adminOportunidadSettings.saveError')
      });
  }
}
