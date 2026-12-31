import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';

export type PaidCallsGroup = 'day' | 'week' | 'month';

export interface PaidCalls {
  dailyLimit: number;
  totals?: { range: 'today' | 'week' | 'month'; accepted: number; rejected: number; failed: number }[];
  quotas: { method: 'text' | 'nearby'; accepted: number; rejected: number }[];
  periods: { period: string; user: string | null; accepted: number; rejected: number; failed: number }[];
  pages: { page: string; service: string; count: number }[];
  history: { at: string; user: string | null; service: string; page: string; status: number }[];
}

@Injectable({ providedIn: 'root' })
export class PaidCallsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/admin/paid-calls`;

  get(group: PaidCallsGroup) {
    return this.http.get<PaidCalls>(this.apiUrl, { params: { group } });
  }
}
