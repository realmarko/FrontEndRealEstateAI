import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { BrokerageService } from '../../../core/services/brokerage.service';
import { ListingService } from '../../../core/services/listing.service';
import { Agency } from '../../../core/models/agency.model';
import { Listing, ListingType } from '../../../core/models/listing.model';
import { ListingGridComponent } from '../../../shared/components/listing-grid/listing-grid.component';
import { QrCodeModalComponent } from '../../../shared/components/qr-code-modal/qr-code-modal.component';
import { WhatsAppButtonComponent } from '../../../shared/components/whatsapp-button/whatsapp-button.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { TranslationService } from '../../../core/services/translation.service';
import { SeoService } from '../../../core/services/seo.service';
import { toSlug } from '../../../core/services/brokerage-api.adapter';

@Component({
  selector: 'app-agency-detail',
  standalone: true,
  imports: [RouterLink, ListingGridComponent, TranslatePipe, QrCodeModalComponent, WhatsAppButtonComponent],
  templateUrl: './agency-detail.component.html',
  styleUrl: './agency-detail.component.css'
})
export class AgencyDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly brokerageService = inject(BrokerageService);
  private readonly listingService = inject(ListingService);
  protected readonly translation = inject(TranslationService);
  private readonly seo = inject(SeoService);
  protected readonly auth = inject(AuthService);

  readonly agency = signal<Agency | null>(null);
  // Same reasoning as AgencyCardComponent.logoFailed — a truthy logoUrl doesn't mean the image
  // still resolves (seen live: a 403 from S3, not just an empty URL).
  readonly logoFailed = signal(false);
  readonly notFound = signal(false);
  private readonly agencyListings = signal<Listing[]>([]);

  readonly showQrModal = signal(false);
  // Same slug every generated link to this brokerage already uses (see the constructor comment
  // below) — the QR has to encode that public URL, not an internal numeric-id one, since it's
  // meant to be scanned by a stranger with no session.
  readonly agencySlug = computed(() => toSlug(this.agency()?.name ?? ''));
  // seo.origin, not document.location.origin directly — the latter doesn't exist during SSR/
  // prerendering and is meaningless there anyway (no real request host at build time).
  readonly qrCodeUrl = computed(() => `${this.seo.origin}/inmobiliarias/${this.agencySlug()}`);

  // Same filter shape as /listings (ListingListComponent) minus the company filter, which would
  // be redundant here — every listing on this page already belongs to this one agency.
  readonly typeFilter = signal<ListingType | 'all'>('all');
  readonly search = signal('');

  readonly location = computed(() => {
    const a = this.agency();
    return a ? [a.city, a.state].filter(Boolean).join(', ') : '';
  });

  readonly listings = computed(() => {
    const type = this.typeFilter();
    const term = this.search().trim().toLowerCase();

    return this.agencyListings().filter((listing) => {
      const matchesType = type === 'all' || listing.type === type;
      const matchesTerm =
        !term ||
        listing.title.toLowerCase().includes(term) ||
        listing.address.toLowerCase().includes(term);
      return matchesType && matchesTerm;
    });
  });

  constructor() {
    // Every link built elsewhere in the app now points here with toSlug(name) (spaces replaced
    // with underscores — see brokerage-api.adapter.ts), not the numeric id, so the id is never
    // shown in the URL. A bare numeric param — an old bookmark/link, or a direct id someone
    // types — still resolves too, via fetchById; nothing currently generates that form on
    // purpose, but there's no reason to break it.
    const param = this.route.snapshot.paramMap.get('id') ?? '';
    const numericId = /^\d+$/.test(param) ? Number(param) : null;
    const lookup = numericId !== null ? this.brokerageService.fetchById(numericId) : this.brokerageService.fetchBySlug(param);

    lookup.subscribe({
      next: (agency) => {
        this.agency.set(agency);
        this.listingService.fetchByAgency(agency.id).subscribe((listings) => this.agencyListings.set(listings));

        this.seo.set({
          title: agency.name,
          description: agency.description
            ? agency.description
            : `Propiedades en venta y renta de ${agency.name} en Espacial.com.mx.`,
          path: this.translation.path('agencies', toSlug(agency.name)),
          hreflang: this.translation.hreflangPaths('agencies', toSlug(agency.name)),
          image: agency.logoUrl,
          structuredData: this.buildStructuredData(agency)
        });
      },
      error: () => this.notFound.set(true)
    });
  }

  setTypeFilter(type: ListingType | 'all'): void {
    this.typeFilter.set(type);
  }

  onSearchChange(term: string): void {
    this.search.set(term);
  }

  openQrModal(): void {
    this.showQrModal.set(true);
  }

  closeQrModal(): void {
    this.showQrModal.set(false);
  }

  whatsappMessage(name: string): string {
    return this.translation.t('agencyDetail.whatsappMessage', { name });
  }

  // schema.org RealEstateAgent (a brokerage, not an individual person, but the closest
  // schema.org vocabulary fit for a real estate business) — telephone is safe to include here,
  // unlike AgentDetailComponent's: a brokerage's phone is shown plainly to every visitor, never
  // redacted for anonymous ones (see BrokeragesController).
  private buildStructuredData(agency: Agency): Record<string, unknown> {
    return {
      '@type': 'RealEstateAgent',
      name: agency.name,
      image: agency.logoUrl || undefined,
      url: `${this.seo.origin}${this.translation.path('agencies', toSlug(agency.name))}`,
      telephone: agency.phone || undefined,
      address:
        agency.city || agency.state
          ? { '@type': 'PostalAddress', addressLocality: agency.city || undefined, addressRegion: agency.state || undefined }
          : undefined,
      geo:
        agency.latitude != null && agency.longitude != null
          ? { '@type': 'GeoCoordinates', latitude: agency.latitude, longitude: agency.longitude }
          : undefined
    };
  }
}
