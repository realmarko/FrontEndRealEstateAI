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

  // "Ficha" fields for the cadena-criteria evaluation (see LeadsController.Evaluaciones) — null
  // until an admin fills them in from the edit panel.
  frenteM: number | null;
  fondoM: number | null;
  esEsquina: boolean | null;
  numVialidadesPrincipales: number | null;
  // The enum's PascalCase member name (e.g. "Privado") — see LeadDto.Regimen's own comment on
  // why this is a string, not the LandTenureType union directly.
  regimen: string | null;
  libreGravamen: boolean | null;
  usoSueloCompatible: boolean | null;
  callePavimentada: boolean | null;

  // Null until an admin resolves a pasted Google Maps link (see LeadService.setLocation) — the
  // public sell-land form has no map picker, so this is captured later from the CRM panel.
  latitude: number | null;
  longitude: number | null;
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
  lotSizeSqm?: number | null;
  frenteM?: number | null;
  fondoM?: number | null;
  esEsquina?: boolean | null;
  numVialidadesPrincipales?: number | null;
  // The raw number LandTenureType's own TO_NUMBER map sends — matches ListingUpdateInput's own
  // request-body convention for this same enum (see LAND_TENURE_TO_NUMBER in listing-api.adapter).
  regimen?: number | null;
  libreGravamen?: boolean | null;
  usoSueloCompatible?: boolean | null;
  callePavimentada?: boolean | null;
}

// Mirrors the backend's EstadoCriterio/VeredictoCadena enums by name (both serialize as their
// member name — see Enums.cs's own JsonStringEnumConverter comments).
export type EstadoCriterio = 'Cumple' | 'NoCumple' | 'FaltaDato';
export type VeredictoCadena = 'Cumple' | 'NoCumple' | 'Posible' | 'SinPerfil';

export interface ResultadoCriterio {
  codigo: string;
  etiqueta: string;
  estado: EstadoCriterio;
  valorReal: string | null;
  requerido: string | null;
  excluyente: boolean;
  explicacion: string | null;
}

export interface EvaluacionCadena {
  cadenaId: string;
  cadenaNombre: string;
  veredicto: VeredictoCadena;
  puntaje: number;
  confianza: number;
  criterios: ResultadoCriterio[];
  datosPorCapturar: string[];
  perfilVerificadoEn: string;
  fuenteUrl: string | null;
}

export interface PoiExample {
  name: string;
  distanceMeters: number;
  lat: number;
  lng: number;
}

// Mirrors the backend's PoiCategoryResultDto — one "ancla" category (mercado, iglesia, escuela...)
// with how many DENUE-registered establishments sit within 500 m / 1000 m of the lead's location.
export interface PoiCategoryResult {
  key: string;
  displayName: string;
  count500m: number;
  count1000m: number;
  // Nearest first, capped at 2 (see backend's PoiProximityService.MaxEjemplos) — empty when
  // count1000m is 0.
  ejemplos: PoiExample[];
  // False when this category's own DENUE search failed server-side — counts are meaningless (left
  // at 0) in that case, so the UI must show "no se pudo consultar", never the raw 0.
  disponible: boolean;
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

  // GET /api/leads/{id}/evaluaciones (Admin) — "cumple mínimos" breakdown per active cadena,
  // computed live from the lead's current ficha fields.
  evaluaciones(id: string): Observable<EvaluacionCadena[]> {
    return this.http.get<EvaluacionCadena[]>(`${this.apiUrl}/${id}/evaluaciones`);
  }

  // PUT /api/leads/{id}/location (Admin) — resolves a pasted Google Maps link into Latitude/
  // Longitude; the server rejects it (400) if the link can't be found or resolved.
  setLocation(id: string, mapsLink: string): Observable<Lead> {
    return this.http.put<Lead>(`${this.apiUrl}/${id}/location`, { mapsLink });
  }

  // GET /api/leads/{id}/poi-proximity (Admin) — "qué hay cerca" report; the server returns 400 if
  // the lead has no resolved location yet (see setLocation above).
  poiProximity(id: string): Observable<PoiCategoryResult[]> {
    return this.http.get<PoiCategoryResult[]>(`${this.apiUrl}/${id}/poi-proximity`);
  }
}
