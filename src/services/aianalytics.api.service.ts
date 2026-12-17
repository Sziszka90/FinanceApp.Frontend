import { inject, Injectable } from '@angular/core';
import { environment } from '../environments/environment';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, shareReplay, throwError } from 'rxjs';
import { PromptResponseDto } from 'src/models/ChatDtos/prompt-response.dto';
import { PromptRequestDto } from 'src/models/ChatDtos/prompt-request.dto';
import { MonthlyInsightsRequestDto, MonthlyInsightsResponseDto } from 'src/models/AIAnalytics/monthly-insights.dto';

@Injectable({
  providedIn: 'root'
})
export class AIAnalyticsApiService {
  private http = inject(HttpClient);
  private readonly monthlyInsightsRequests = new Map<string, Observable<MonthlyInsightsResponseDto>>();

  private readonly apiUrl = environment?.aiAnalyticsUrl ?? '';
  private readonly backendApiUrl = environment?.apiUrl ?? '';

  promptRequest(request: PromptRequestDto): Observable<PromptResponseDto> {
    return this.http.post<PromptResponseDto>(`${this.apiUrl}/aianalytics/prompt`, request);
  }

  getMonthlyInsights(
    request: MonthlyInsightsRequestDto,
    refresh = false
  ): Observable<MonthlyInsightsResponseDto> {
    const key = `${request.year}-${request.month}-${request.lookbackMonths}`;
    if (refresh) {
      this.monthlyInsightsRequests.delete(key);
    }

    const cachedRequest = this.monthlyInsightsRequests.get(key);
    if (cachedRequest) {
      return cachedRequest;
    }

    const insightsRequest = this.http.post<MonthlyInsightsResponseDto>(
      `${this.backendApiUrl}/api/v1/transactions/monthly-insights`,
      request,
      { withCredentials: true }
    ).pipe(
      catchError(error => {
        this.monthlyInsightsRequests.delete(key);
        return throwError(() => error);
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.monthlyInsightsRequests.set(key, insightsRequest);
    return insightsRequest;
  }
}
