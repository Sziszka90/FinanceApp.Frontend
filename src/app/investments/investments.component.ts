import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe, KeyValuePipe, LowerCasePipe, UpperCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { InvestmentsApiService, InvestmentAnalysis, InvestmentInstrument, InvestmentPrice } from 'src/services/investments.api.service';
import { NotificationService } from 'src/services/notification.service';

@Component({
  selector: 'app-investments', standalone: true,
  imports: [FormsModule, DatePipe, DecimalPipe, CurrencyPipe, LowerCasePipe, UpperCasePipe, KeyValuePipe],
  templateUrl: './investments.component.html', styleUrl: './investments.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentsComponent implements OnInit {
  private readonly api = inject(InvestmentsApiService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private analysisRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  private activeRefreshId: string | null = null;
  private searchSequence = 0;
  readonly periods = ['1D', '7D', '30D', '90D', '1Y'];
  readonly period = signal('30D');
  readonly query = signal('');
  readonly instruments = signal<InvestmentInstrument[]>([]);
  readonly watchlist = signal<Record<string, unknown>[]>([]);
  readonly prices = signal<InvestmentPrice[]>([]);
  readonly benchmarkPrices = signal<InvestmentPrice[]>([]);
  readonly benchmarkSymbol = signal('SPY');
  readonly dataMode = signal('Synthetic demo');
  readonly analyses = signal<InvestmentAnalysis[]>([]);
  readonly selectedSymbol = signal('');
  readonly selectedAnalysis = signal<InvestmentAnalysis | null>(null);
  readonly loading = signal(false);
  readonly analysisSubmitting = signal(false);
  readonly deletingAnalysisId = signal<string | null>(null);
  readonly searchLoading = signal(false);
  readonly error = signal('');

  async ngOnInit(): Promise<void> {
    this.notifications.investmentAnalysisUpdated$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ analysisId }) => void this.refreshAnalysis(analysisId));
    this.destroyRef.onDestroy(() => {
      if (this.searchTimer) clearTimeout(this.searchTimer);
      if (this.analysisRefreshTimer) clearTimeout(this.analysisRefreshTimer);
    });
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true); this.error.set('');
    try {
      const [instruments, watchlist, analyses] = await Promise.all([
        firstValueFrom(this.api.search()), firstValueFrom(this.api.watchlist()), firstValueFrom(this.api.analyses())
      ]);
      this.instruments.set(instruments); this.watchlist.set(watchlist); this.analyses.set(analyses);
      if (instruments.length && instruments[0].dataMode) this.dataMode.set(instruments[0].dataMode);
      if (!this.selectedSymbol() && watchlist.length) await this.select(String(watchlist[0]['symbol']));
    } catch { this.error.set('Investments could not be loaded. Please try again.'); }
    finally { this.loading.set(false); }
  }
  search(): void {
    const query = this.query().trim();
    const sequence = ++this.searchSequence;
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.error.set('');
    this.searchLoading.set(query.length >= 2);
    if (query.length >= 1) this.instruments.set([]);
    if (query.length === 1) return;
    this.searchTimer = setTimeout(() => {
      void firstValueFrom(this.api.search(query)).then(instruments => {
        if (sequence !== this.searchSequence) return;
        this.instruments.set(instruments);
        if (instruments.length && instruments[0].dataMode) this.dataMode.set(instruments[0].dataMode);
      }).catch(() => {
        if (sequence === this.searchSequence) this.error.set('Stock search is temporarily unavailable.');
      }).finally(() => {
        if (sequence === this.searchSequence) this.searchLoading.set(false);
      });
    }, query.length ? 400 : 0);
  }
  async add(symbol: string): Promise<void> {
    try { await firstValueFrom(this.api.add(symbol)); await this.load(); await this.select(symbol); }
    catch { this.error.set('Could not add that instrument to your watchlist.'); }
  }
  async remove(id: string): Promise<void> {
    try {
      await firstValueFrom(this.api.remove(id));
      this.watchlist.update(items => items.filter(item => item['id'] !== id));
      if (!this.watchlist().some(item => item['symbol'] === this.selectedSymbol())) {
        this.selectedSymbol.set(''); this.prices.set([]); this.benchmarkPrices.set([]); this.selectedAnalysis.set(null);
      }
    } catch { this.error.set('Could not remove the instrument.'); }
  }
  async select(symbol: string): Promise<void> {
    this.selectedSymbol.set(symbol);
    try {
      const history = await firstValueFrom(this.api.prices(symbol, this.period()));
      this.prices.set(history.prices); this.benchmarkPrices.set(history.benchmarkPrices);
      this.benchmarkSymbol.set(history.benchmarkSymbol); this.dataMode.set(history.dataMode);
    }
    catch { this.error.set('Price history could not be loaded.'); }
  }
  async changePeriod(value: string): Promise<void> { this.period.set(value); if (this.selectedSymbol()) await this.select(this.selectedSymbol()); }
  async analyze(): Promise<void> {
    if (!this.selectedSymbol() || this.analysisSubmitting() || this.analysisInProgress()) return;
    this.analysisSubmitting.set(true); this.error.set('');
    try {
      const response = await firstValueFrom(this.api.analyze(this.selectedSymbol(), this.period()));
      const current = await firstValueFrom(this.api.analysis(response.id));
      this.selectedAnalysis.set(current);
      this.analyses.update(items => [current, ...items.filter(item => item.id !== current.id)]);
      if (current.status === 'Pending' || current.status === 'Running') this.scheduleAnalysisRefresh(current.id);
    } catch { this.error.set('The analysis could not be started. Please try again.'); }
    finally { this.analysisSubmitting.set(false); }
  }
  analysisInProgress(): boolean {
    const selected = this.selectedAnalysis();
    return selected?.symbol === this.selectedSymbol() && (selected.status === 'Pending' || selected.status === 'Running');
  }
  async openAnalysis(item: InvestmentAnalysis): Promise<void> {
    this.selectedAnalysis.set(item);
    if (item.status === 'Pending' || item.status === 'Running') this.scheduleAnalysisRefresh(item.id);
    if (item.symbol) await this.select(item.symbol);
    await this.refreshAnalysis(item.id);
  }
  async refreshAnalysis(id: string): Promise<void> {
    try {
      const items = await firstValueFrom(this.api.analyses()); this.analyses.set(items);
      const updated = items.find(item => item.id === id);
      if (updated && this.selectedAnalysis()?.id === id) this.selectedAnalysis.set(updated);
      if (updated?.status === 'Pending' || updated?.status === 'Running') this.scheduleAnalysisRefresh(id);
      else this.clearAnalysisRefresh(id);
    } catch {
      this.scheduleAnalysisRefresh(id, 5000);
    }
  }
  private scheduleAnalysisRefresh(id: string, delay = 2500): void {
    if (this.analysisRefreshTimer) clearTimeout(this.analysisRefreshTimer);
    this.activeRefreshId = id;
    this.analysisRefreshTimer = setTimeout(() => {
      this.analysisRefreshTimer = null;
      void this.refreshAnalysis(id);
    }, delay);
  }
  private clearAnalysisRefresh(id: string): void {
    if (this.activeRefreshId !== id) return;
    if (this.analysisRefreshTimer) clearTimeout(this.analysisRefreshTimer);
    this.analysisRefreshTimer = null;
    this.activeRefreshId = null;
  }
  async deleteAnalysis(analysis: InvestmentAnalysis): Promise<void> {
    if (analysis.status !== 'Completed' && analysis.status !== 'Failed') return;
    const label = `${analysis.symbol ?? 'Investment'} ${analysis.analysisPeriod} analysis`;
    if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return;
    this.deletingAnalysisId.set(analysis.id); this.error.set('');
    try {
      await firstValueFrom(this.api.deleteAnalysis(analysis.id));
      this.analyses.update(items => items.filter(item => item.id !== analysis.id));
      if (this.selectedAnalysis()?.id === analysis.id) this.selectedAnalysis.set(null);
      this.clearAnalysisRefresh(analysis.id);
    } catch { this.error.set('Could not delete that analysis. Please try again.'); }
    finally { this.deletingAnalysisId.set(null); }
  }
  chartLine(): string { return this.normalizedLine(this.prices().map(point => point.close)); }
  benchmarkLine(): string { return this.normalizedLine(this.benchmarkPrices().map(point => point.close)); }
  private normalizedLine(values: number[]): string {
    if (!values.length || values[0] === 0) return '';
    return this.polyline(values.map(value => ((value / values[0]) - 1) * 100));
  }
  private polyline(values: number[]): string {
    if (values.length < 2) return '';
    const min = Math.min(...values), max = Math.max(...values), spread = max - min || 1;
    return values.map((value, index) => `${(index / (values.length - 1)) * 100},${94 - ((value - min) / spread) * 84}`).join(' ');
  }
  getPriceChange(): number | null {
    const points = this.prices();
    return points.length < 2 ? null : ((points[points.length - 1].close / points[0].close) - 1) * 100;
  }
  valueOf(report: Record<string, unknown> | undefined, key: string): string {
    const value = this.fieldValue(this.reportRecord(report), key);
    return value === undefined || value === null ? '—' : this.displayText(value, report);
  }
  percentage(report: Record<string, unknown> | undefined, key: string): string {
    const value = this.fieldValue(this.reportRecord(report), key);
    if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) return '—';
    const numericValue = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(numericValue) ? numericValue.toFixed(2) : '—';
  }
  findings(report: Record<string, unknown>, key: string): { text: string }[] {
    const values = this.fieldValue(this.reportRecord(report), key);
    if (!Array.isArray(values)) return [];
    return values.filter((value): value is Record<string, unknown> => typeof value === 'object' && value !== null)
      .map(value => ({
        text: this.displayText(this.fieldValue(value, 'text') ?? '', report)
      }))
      .filter(value => value.text.length > 0);
  }
  strings(report: Record<string, unknown>, key: string): string[] {
    const values = this.fieldValue(this.reportRecord(report), key);
    return Array.isArray(values) ? values.map(value => this.displayText(value, report)) : [];
  }
  sources(report: Record<string, unknown>): Record<string, unknown>[] {
    const values = this.fieldValue(this.reportRecord(report), 'sources');
    if (!Array.isArray(values)) return [];
    return values.filter((value): value is Record<string, unknown> => typeof value === 'object' && value !== null)
      .map(value => Object.fromEntries(['source_id', 'source_type', 'title', 'url', 'published_at', 'filed_at', 'event_date', 'form']
        .map(key => [key, this.fieldValue(value, key)])));
  }
  private displayText(value: unknown, report: Record<string, unknown> | undefined): string {
    let text = String(value);
    for (const source of this.sources(this.reportRecord(report))) {
      const sourceId = source['source_id'];
      if (typeof sourceId === 'string' && sourceId) text = text.split(`[${sourceId}]`).join('');
    }
    return text.replace(/\s*\[[A-Za-z0-9][A-Za-z0-9_-]{23,}\]/g, '')
      .replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([,.;!?])/g, '$1').trim();
  }
  private reportRecord(value: unknown): Record<string, unknown> {
    if (typeof value === 'string') {
      try { return this.reportRecord(JSON.parse(value)); } catch { return {}; }
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
    const record = value as Record<string, unknown>;
    const nested = this.fieldValue(record, 'report');
    return nested && typeof nested === 'object' && !Array.isArray(nested)
      ? this.reportRecord(nested) : record;
  }
  private fieldValue(record: Record<string, unknown>, key: string): unknown {
    if (Object.prototype.hasOwnProperty.call(record, key)) return record[key];
    const normalizedKey = key.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const match = Object.keys(record).find(candidate => candidate.replace(/[^a-z0-9]/gi, '').toLowerCase() === normalizedKey);
    return match === undefined ? undefined : record[match];
  }
  stringify(value: unknown): string { return String(value ?? ''); }
  changeLabel(value: unknown): string {
    if (typeof value !== 'number') return '—';
    return `${value >= 0 ? '+' : ''}${value.toFixed(2)}% today`;
  }
}
