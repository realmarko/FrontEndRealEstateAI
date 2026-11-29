import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { FormErrorComponent } from '../../../shared/components/form-error/form-error.component';
import { PhoneInputDirective } from '../../../shared/directives/phone-input.directive';
import { SeoService } from '../../../core/services/seo.service';
import { TranslationService } from '../../../core/services/translation.service';
import { LeadService } from '../../../core/services/lead.service';

// Niche landing for land OWNERS — "Vende tu terreno a cadenas comerciales" — a short anonymous
// lead form (LeadService.createSellerLead), no account required. Counterpart to
// invest-land-landing (the buyer/investor side, which has no form of its own).
@Component({
  selector: 'app-sell-land-landing',
  standalone: true,
  imports: [ReactiveFormsModule, TranslatePipe, FormErrorComponent, PhoneInputDirective],
  templateUrl: './sell-land-landing.component.html',
  styleUrl: './sell-land-landing.component.css'
})
export class SellLandLandingComponent {
  private readonly fb = inject(FormBuilder);
  private readonly leadService = inject(LeadService);

  readonly sending = signal(false);
  readonly submitted = signal(false);
  readonly submitError = signal(false);

  // lotSizeSqm/askingPrice are left blank by whoever doesn't know them — never defaulted to a
  // guessed number (see Lead's own doc comment on the backend).
  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(200)]],
    phone: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(10)]],
    email: ['', [Validators.email, Validators.maxLength(320)]],
    location: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(300)]],
    // Accepts thousands-separator commas/spaces (someone typing "800,000" is the expected case,
    // not the exception) — stripped before parsing in submit() below.
    lotSizeSqm: ['', [Validators.pattern(/^[\d,\s]*$/)]],
    askingPrice: ['', [Validators.pattern(/^[\d,\s]*$/)]],
    notes: ['', [Validators.maxLength(2000)]]
  });

  constructor(protected readonly translation: TranslationService, seo: SeoService) {
    seo.set({
      title: 'Vende tu terreno a cadenas comerciales',
      description:
        'Conecta tu terreno en Puebla o Tlaxcala con cadenas como Oxxo, farmacias y gasolineras. Cuéntanos de tu terreno en menos de un minuto, sin compromiso.',
      path: translation.path('sellLand'),
      hreflang: translation.hreflangPaths('sellLand')
    });
  }

  submit(): void {
    if (this.sending()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { name, phone, email, location, lotSizeSqm, askingPrice, notes } = this.form.getRawValue();
    // Strips the thousands-separator commas/spaces the pattern validator above accepts —
    // Number("800,000") is NaN, Number("800000") isn't.
    const parseAmount = (raw: string): number | undefined => {
      const digits = raw.replace(/[,\s]/g, '');
      return digits ? Number(digits) : undefined;
    };

    this.sending.set(true);
    this.submitError.set(false);
    this.leadService
      .createSellerLead({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        location: location.trim(),
        lotSizeSqm: parseAmount(lotSizeSqm),
        askingPrice: parseAmount(askingPrice),
        notes: notes.trim() || undefined
      })
      .subscribe({
        next: () => {
          this.sending.set(false);
          this.submitted.set(true);
        },
        error: () => {
          this.sending.set(false);
          this.submitError.set(true);
        }
      });
  }
}
