import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface SellerLeadInput {
  name: string;
  phone: string;
  email?: string;
  location: string;
  lotSizeSqm?: number;
  askingPrice?: number;
  notes?: string;
}

@Injectable({ providedIn: 'root' })
export class LeadService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/leads`;

  // POST /api/leads/sellers — anonymous, no account needed (see LeadsController on the backend).
  createSellerLead(input: SellerLeadInput): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/sellers`, input);
  }
}
