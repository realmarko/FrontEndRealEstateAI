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

  create(store: Omit<VerifiedStore, 'id'>) {
    return this.http.post<VerifiedStore>(this.apiUrl, store);
  }

  delete(id: string) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}
