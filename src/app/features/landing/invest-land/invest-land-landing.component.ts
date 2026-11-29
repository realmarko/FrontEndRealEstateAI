import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { SeoService } from '../../../core/services/seo.service';
import { TranslationService } from '../../../core/services/translation.service';

// Niche landing for commercial-land investors/chains (Oxxo, farmacias, gasolineras) — a pure
// CTA page into the already-built map/zone-analysis tools, no form of its own: an investor
// evaluating a specific parcel is better served by the real interactive map than by a lead form,
// unlike sell-land-landing (a land OWNER, who has no existing tool to use instead).
@Component({
  selector: 'app-invest-land-landing',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './invest-land-landing.component.html',
  styleUrl: './invest-land-landing.component.css'
})
export class InvestLandLandingComponent {
  constructor(protected readonly translation: TranslationService, seo: SeoService) {
    seo.set({
      title: 'Terrenos con viabilidad comercial en Puebla, Tlaxcala y Querétaro',
      description:
        'Encuentra terrenos para tu próxima tienda, farmacia o gasolinera con datos reales de población y competencia (INEGI/DENUE), no estimaciones.',
      path: translation.path('investLand'),
      hreflang: translation.hreflangPaths('investLand')
    });
  }
}
