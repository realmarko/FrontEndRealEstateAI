import { Component } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../../core/services/translation.service';

// Sitewide floating WhatsApp entry point (SEO point 3) — Espacial's own business number, not a
// per-listing/agent one. Mounted once in app.html, which hides it on /mapa (Google Maps already
// renders its own controls — street view — in the same bottom-right corner; see
// map-view.component.ts's streetViewControlOptions) and until the visitor scrolls past the
// current page's first fold.
@Component({
  selector: 'app-whatsapp-fab',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './whatsapp-fab.component.html',
  styleUrl: './whatsapp-fab.component.css'
})
export class WhatsAppFabComponent {
  private readonly phone = '525634221593';

  constructor(protected readonly translation: TranslationService) {}

  get whatsappUrl(): string {
    const text = this.translation.t('whatsappFab.message');
    return `https://wa.me/${this.phone}?text=${encodeURIComponent(text)}`;
  }
}
