import { Component } from '@angular/core';
import { WhatsAppButtonComponent } from '../../../shared/components/whatsapp-button/whatsapp-button.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { SeoService } from '../../../core/services/seo.service';
import { TranslationService } from '../../../core/services/translation.service';

// General, business-wide contact page (SEO point 3: the site previously had no contact channel
// that wasn't tied to a specific listing/agent/agency). The WhatsApp number is Espacial's own
// business line, not a per-listing one.
@Component({
  selector: 'app-contact-landing',
  standalone: true,
  imports: [WhatsAppButtonComponent, TranslatePipe],
  templateUrl: './contact-landing.component.html',
  styleUrl: './contact-landing.component.css'
})
export class ContactLandingComponent {
  readonly whatsappPhone = '525634221593';
  readonly contactEmail = 'contacto@espacial.com.mx';

  constructor(translation: TranslationService, seo: SeoService) {
    seo.set({
      title: 'Contacto — Espacial.com.mx',
      description: 'Escríbenos por WhatsApp o correo para dudas sobre propiedades, cuentas o cualquier otro tema.',
      path: translation.path('contact'),
      hreflang: translation.hreflangPaths('contact')
    });
  }
}
