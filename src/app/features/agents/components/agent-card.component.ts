import { DecimalPipe } from '@angular/common';
import { Component, Input, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Agent } from '../../../core/models/agent.model';
import { toSlug } from '../../../core/services/agent-api.adapter';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { RatingStarsComponent } from '../../../shared/components/rating-stars/rating-stars.component';
import { AuthService } from '../../../core/services/auth.service';
import { TranslationService } from '../../../core/services/translation.service';

@Component({
  selector: 'app-agent-card',
  standalone: true,
  imports: [RouterLink, TranslatePipe, RatingStarsComponent, DecimalPipe],
  templateUrl: './agent-card.component.html',
  styleUrl: './agent-card.component.css'
})
export class AgentCardComponent {
  @Input({ required: true }) agent!: Agent;

  protected readonly auth = inject(AuthService);
  protected readonly translation = inject(TranslationService);
  // A truthy photoUrl only means the agent has one on file, not that it still resolves — see
  // AgencyCardComponent.logoFailed for the S3-403 case this guards against.
  protected readonly photoFailed = signal(false);

  get slug(): string {
    return toSlug(this.agent.name);
  }

  get initials(): string {
    return this.agent.name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('');
  }
}
