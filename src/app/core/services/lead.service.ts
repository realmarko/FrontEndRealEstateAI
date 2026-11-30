import { HttpClient, HttpParams } from '@angular/common/http';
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

// The seller funnel from the business plan's own "Embudo de referencia" — mirrors the backend's
// LeadStatus enum by name (System.Text.Json serializes a C# enum as its member name by default).
export type LeadStatus =
  | 'Nuevo'
  | 'Contactado'
  | 'FichaCompleta'
  | 'CumpleMinimos'
  | 'ExclusivaFirmada'
  | 'DossierEnviado'
  | 'Cerrado'
  | 'Descartado';

export const LEAD_STATUSES: LeadStatus[] = [
  'Nuevo',
  'Contactado',
  'FichaCompleta',
  'CumpleMinimos',
  'ExclusivaFirmada',
  'DossierEnviado',
  'Cerrado',
  'Descartado'
];

export interface Lead {
  id: string;
  createdAt: string;
  name: string;
  phone: string;
  email: string | null;
  location: string;
  lotSizeSqm: number | null;
  askingPrice: number | null;
  notes: string | null;
  status: LeadStatus;
  internalNotes: string | null;
  discardReason: string | null;
  updatedAt: string | null;
}

export interface PagedLeads {
  items: Lead[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface LeadUpdateInput {
  status?: LeadStatus;
  internalNotes?: string | null;
  discardReason?: string | null;
}

@Injectable({ providedIn: 'root' })
export class LeadService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/leads`;

  // POST /api/leads/sellers — anonymous, no account needed (see LeadsController on the backend).
  createSellerLead(input: SellerLeadInput): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/sellers`, input);
  }

  // POST /api/leads (Admin) — a terreno the operator got by phone, WhatsApp or in person,
  // entered straight into the CRM instead of going through the public /vende-tu-terreno form.
  create(input: SellerLeadInput): Observable<Lead> {
    return this.http.post<Lead>(this.apiUrl, input);
  }

  // GET /api/leads (Admin) — the CRM list behind /admin/captacion-terrenos.
  list(options: { status?: LeadStatus; page?: number; pageSize?: number } = {}): Observable<PagedLeads> {
    let params = new HttpParams();
    if (options.status) params = params.set('status', options.status);
    if (options.page) params = params.set('page', String(options.page));
    if (options.pageSize) params = params.set('pageSize', String(options.pageSize));

    return this.http.get<PagedLeads>(this.apiUrl, { params });
  }

  // PATCH /api/leads/{id} (Admin) — sends the lead's whole editable state (see LeadUpdateDto's
  // own comment on why this isn't a true partial patch).
  update(id: string, input: LeadUpdateInput): Observable<Lead> {
    return this.http.patch<Lead>(`${this.apiUrl}/${id}`, input);
  }
}
