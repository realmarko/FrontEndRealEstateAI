import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, DestroyRef, ElementRef, inject, NgZone, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { SeoService } from '../../../core/services/seo.service';
import { TranslationService } from '../../../core/services/translation.service';
import { VerifiableChain, VerifiedStore, VerifiedStoreService } from '../../../core/services/verified-store.service';
import { loadGoogleMaps } from '../../../core/utils/load-google-maps';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

// Puebla city, where the map starts.
const DEFAULT_CENTER = { lat: 19.0414, lng: -98.2063 };

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// Stores confirmed first-hand, for what INEGI's DENUE misses. The data must not come from Google.
@Component({
  selector: 'app-admin-verified-stores',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, TranslatePipe],
  templateUrl: './admin-verified-stores.component.html',
  styleUrl: './admin-verified-stores.component.css'
})
export class AdminVerifiedStoresComponent {
  private readonly service = inject(VerifiedStoreService);
  private readonly translation = inject(TranslationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);
  private readonly mapEl = viewChild<ElementRef<HTMLDivElement>>('map');
  private map?: google.maps.Map;
  private marker?: google.maps.Marker;

  protected readonly form = new FormGroup({
    chainTerm: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    name: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(150)] }),
    lat: new FormControl<number | null>(null, [Validators.required, Validators.min(-90), Validators.max(90)]),
    lng: new FormControl<number | null>(null, [Validators.required, Validators.min(-180), Validators.max(180)]),
    source: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(200)] }),
    verifiedOn: new FormControl(today(), { nonNullable: true, validators: [Validators.required] })
  });

  protected readonly chains = signal<VerifiableChain[]>([]);
  protected readonly stores = signal<VerifiedStore[]>([]);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  // Only the dev site can send: production is the destination.
  protected readonly canSend = environment.isDevEnvironment;
  protected readonly sending = signal<string | null>(null);
  protected readonly sentKey = signal<string | null>(null);

  constructor() {
    inject(SeoService).set({ title: 'Tiendas verificadas', description: 'Tiendas confirmadas por el equipo que DENUE no registra.', path: '/admin/tiendas-verificadas' });
    this.service
      .chains()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (chains) => this.chains.set(chains),
        error: () => this.errorKey.set('verifiedStores.errorLoad')
      });
    this.load();
    afterNextRender(() => this.initMap());
  }

  protected chainLabel(term: string): string {
    return this.chains().find((c) => c.term === term)?.label ?? term;
  }

  protected useMyLocation(): void {
    this.errorKey.set(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => this.zone.run(() => this.setPoint(coords.latitude, coords.longitude, true)),
      () => this.zone.run(() => this.errorKey.set('verifiedStores.errorLocation')),
      { enableHighAccuracy: true }
    );
  }

  protected save(): void {
    this.saved.set(false);
    this.errorKey.set(null);
    if (this.form.invalid) {
      this.errorKey.set('verifiedStores.formError');
      return;
    }
    if (this.saving()) return;

    const value = this.form.getRawValue();
    this.saving.set(true);
    this.service
      .create({ ...value, name: value.name.trim() || null, lat: value.lat!, lng: value.lng! })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false))
      )
      .subscribe({
        next: () => {
          this.saved.set(true);
          // Chain, source and date usually repeat across a field visit.
          this.form.patchValue({ name: '', lat: null, lng: null });
          this.marker?.setMap(null);
          this.marker = undefined;
          this.load();
        },
        error: (error: HttpErrorResponse) =>
          this.errorKey.set(error.status === 409 ? 'verifiedStores.errorDuplicate' : 'verifiedStores.errorSave')
      });
  }

  protected send(store: VerifiedStore): void {
    if (this.sending()) return;
    this.sentKey.set(null);
    this.errorKey.set(null);
    this.sending.set(store.id);
    this.service
      .sendToProd(store.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.sending.set(null))
      )
      .subscribe({
        next: ({ alreadyExists }) => {
          this.sentKey.set(alreadyExists ? 'verifiedStores.alreadyInProd' : 'verifiedStores.sentOk');
          this.load();
        },
        error: () => this.errorKey.set('verifiedStores.errorSend')
      });
  }

  protected remove(store: VerifiedStore): void {
    if (!confirm(this.translation.t('verifiedStores.confirmRemove', { chain: this.chainLabel(store.chainTerm) }))) return;
    this.errorKey.set(null);
    this.service
      .delete(store.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.load(),
        error: () => this.errorKey.set('verifiedStores.errorRemove')
      });
  }

  private load(): void {
    this.service
      .list()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false))
      )
      .subscribe({
        next: (stores) => this.stores.set(stores),
        error: () => this.errorKey.set('verifiedStores.errorLoad')
      });
  }

  private setPoint(lat: number, lng: number, center = false): void {
    this.form.patchValue({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
    if (!this.map) return;
    this.marker ??= new google.maps.Marker({ map: this.map });
    this.marker.setPosition({ lat, lng });
    if (center) {
      this.map.setCenter({ lat, lng });
      this.map.setZoom(18);
    }
  }

  private initMap(): void {
    loadGoogleMaps()
      .then(() => {
        const element = this.mapEl()?.nativeElement;
        if (!element) return;
        this.map = new google.maps.Map(element, {
          center: DEFAULT_CENTER,
          zoom: 13,
          streetViewControl: false,
          // Google's own business labels are hidden so nobody copies a store from them.
          styles: [{ featureType: 'poi', stylers: [{ visibility: 'off' }] }]
        });
        this.map.addListener('click', (event: google.maps.MapMouseEvent) => {
          const point = event.latLng;
          if (point) this.zone.run(() => this.setPoint(point.lat(), point.lng()));
        });
      })
      .catch(() => this.errorKey.set('verifiedStores.errorMap'));
  }
}
