import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, timeout } from 'rxjs';
import { environment } from 'src/environments/environment';

export interface InvestmentInstrument {
  id?: string;
  symbol: string;
  companyName: string;
  exchange?: string;
  sector?: string;
  currency?: string;
  dataMode?: string;
}
export interface InvestmentPrice { date: string; close: number; volume: number; }
export interface InvestmentHistory {
  prices: InvestmentPrice[];
  benchmarkPrices: Pick<InvestmentPrice, 'date' | 'close'>[];
  benchmarkSymbol: string;
  dataMode: string;
}
export interface InvestmentAnalysis {
  id: string; instrumentId: string; symbol?: string; companyName?: string; status: 'Pending' | 'Running' | 'Completed' | 'Failed';
  analysisPeriod: string; created: string; errorMessage?: string; report?: Record<string, unknown>;
  modelConfiguration?: Record<string, unknown>; skillVersions?: Record<string, string>;
}

@Injectable({ providedIn: 'root' })
export class InvestmentsApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl.replace(/\/$/, '')}/api/v1/investments`;

  search(query = ''): Observable<InvestmentInstrument[]> {
    return this.http.get<InvestmentInstrument[]>(`${this.url}/instruments`, { params: { query }, withCredentials: true })
      .pipe(timeout({ first: 20_000 }));
  }
  watchlist(): Observable<Record<string, unknown>[]> {
    return this.http.get<Record<string, unknown>[]>(`${this.url}/watchlist`, { withCredentials: true });
  }
  add(symbol: string): Observable<unknown> {
    return this.http.post(`${this.url}/watchlist`, { symbol }, { withCredentials: true });
  }
  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/watchlist/${id}`, { withCredentials: true });
  }
  prices(symbol: string, period: string): Observable<InvestmentHistory> {
    return this.http.get<InvestmentHistory>(`${this.url}/${symbol}/prices`, { params: { period }, withCredentials: true });
  }
  analyze(symbol: string, period: string): Observable<{ id: string }> {
    return this.http.post<{ id: string }>(`${this.url}/analyses`, { symbol, period }, { withCredentials: true });
  }
  analysis(id: string): Observable<InvestmentAnalysis> {
    return this.http.get<InvestmentAnalysis>(`${this.url}/analyses/${id}`, { withCredentials: true });
  }
  analyses(): Observable<InvestmentAnalysis[]> {
    return this.http.get<InvestmentAnalysis[]>(`${this.url}/analyses`, { withCredentials: true });
  }
  deleteAnalysis(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/analyses/${id}`, { withCredentials: true });
  }
}
