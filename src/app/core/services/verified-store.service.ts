import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface VerifiedStore {
  id: string;
  chainTerm: string;
  name: string | null;
  lat: number;
  lng: number;
  source: string;
  verifiedOn: string;
  sentToProdAt?: string | null;
}

export interface VerifiableChain {
  term: string;
  label: string;
}

@Injectable({ providedIn: 'root' })
export class VerifiedStoreService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/admin/verified-stores`;

  list() {
    return this.http.get<VerifiedStore[]>(this.apiUrl);
  }

  chains() {
    return this.http.get<VerifiableChain[]>(`${this.apiUrl}/chains`);
  }

  create(store: Omit<VerifiedStore, 'id' | 'sentToProdAt'>) {
    return this.http.post<VerifiedStore>(this.apiUrl, store);
  }

  sendToProd(id: string) {
    return this.http.post<{ alreadyExists: boolean }>(`${this.apiUrl}/${id}/send-to-prod`, {});
  }

  delete(id: string) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}
