import { Component, Input, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Agency } from '../../../core/models/agency.model';
import { toSlug } from '../../../core/services/brokerage-api.adapter';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { TranslationService } from '../../../core/services/translation.service';

@Component({
  selector: 'app-agency-card',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './agency-card.component.html',
  styleUrl: './agency-card.component.css'
})
export class AgencyCardComponent {
  @Input({ required: true }) agency!: Agency;

  protected readonly translation = inject(TranslationService);
  // A truthy logoUrl only means the agency has one on file, not that it still resolves — a
  // deleted/inaccessible S3 object (seen live: a 403, not a 404) renders the browser's broken-image
  // icon forever instead of falling back to the initials avatar below. This flips that fallback on
  // the actual <img> load failure, not just on an empty URL.
  protected readonly logoFailed = signal(false);

  get slug(): string {
    return toSlug(this.agency.name);
  }

  get initials(): string {
    return this.agency.name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('');
  }

  get location(): string {
    return [this.agency.city, this.agency.state].filter(Boolean).join(', ');
  }
}
