import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, input, signal, viewChild } from '@angular/core';
import { CategoryScale, Chart, Legend, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js';
import type { ChartDataset } from 'chart.js';
import type { InvestmentPrice } from 'src/services/investments.api.service';

type DailyClose = Pick<InvestmentPrice, 'date' | 'close'>;

Chart.register(CategoryScale, LineController, LineElement, LinearScale, PointElement, Tooltip, Legend);

@Component({
  selector: 'app-investment-price-chart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (baseDate()) {
      <button type="button" class="custom-button" [attr.aria-pressed]="compare()" (click)="compare.set(!compare())">
        Compare with {{ benchmarkSymbol() }}
      </button>
    }
    <div class="chart">
      <canvas #canvas role="img"
        [attr.aria-label]="compare() && baseDate() ? symbol() + ' versus ' + benchmarkSymbol() + ' price return' : symbol() + ' daily closing prices in US dollars'">
      </canvas>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; margin: .75rem 0; }
    button { font-size: .8rem; }
    button[aria-pressed="true"] { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    .chart { position: relative; height: clamp(16rem, 35vw, 22rem); margin-top: .75rem; }
  `
})
export class InvestmentPriceChartComponent {
  readonly symbol = input.required<string>();
  readonly prices = input.required<readonly DailyClose[]>();
  readonly benchmarkSymbol = input.required<string>();
  readonly benchmarkPrices = input.required<readonly DailyClose[]>();
  readonly compare = signal(false);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly currency = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
  private readonly axisCurrency = new Intl.NumberFormat(undefined, {
    style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol'
  });
  private readonly shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  private readonly fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
  private readonly stock = computed(() => new Map(this.prices().map(point => [point.date, point.close])));
  private readonly benchmark = computed(() => new Map(this.benchmarkPrices().map(point => [point.date, point.close])));
  readonly baseDate = computed(() => this.symbol() !== this.benchmarkSymbol()
    ? this.prices().find(point => this.benchmark().has(point.date))?.date : undefined);

  constructor() {
    afterRenderEffect(onCleanup => {
      const canvas = this.canvas().nativeElement;
      const stock = this.stock();
      const benchmark = this.benchmark();
      const base = this.compare() ? this.baseDate() : undefined;
      const dates = base ? [...new Set([...stock.keys(), ...benchmark.keys()])].filter(date => date >= base).sort()
        : [...stock.keys()];
      const style = getComputedStyle(canvas);
      const textColor = style.getPropertyValue('--text-primary').trim() || style.color;
      const gridColor = style.getPropertyValue('--border-color').trim();
      const stockColor = style.getPropertyValue('--primary-hover').trim() || '#60a5fa';
      const datasets = [this.dataset(this.symbol(), dates, stock, stockColor, base ? stock.get(base) : undefined)];
      if (base) {
        datasets.push(this.dataset(this.benchmarkSymbol(), dates, benchmark, '#9c85d7', benchmark.get(base)));
      }

      const chart = new Chart(canvas, {
        type: 'line',
        data: { labels: dates, datasets },
        options: {
          animation: false,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          scales: {
            x: {
              grid: { display: false },
              ticks: {
                color: textColor, maxTicksLimit: 6, maxRotation: 0,
                callback: value => this.shortDate.format(new Date(dates[Number(value)]))
              }
            },
            y: {
              grid: { color: gridColor },
              ticks: {
                color: textColor, maxTicksLimit: 6,
                callback: value => base ? `${value}%` : this.axisCurrency.format(Number(value))
              }
            }
          },
          plugins: {
            legend: { display: Boolean(base), labels: { color: textColor, usePointStyle: true } },
            tooltip: {
              callbacks: {
                title: items => items.length ? this.fullDate.format(new Date(items[0].label)) : '',
                label: item => {
                  const closes = item.datasetIndex === 0 ? stock : benchmark;
                  const close = closes.get(dates[item.dataIndex]);
                  if (close === undefined) return '';
                  const label = `${item.dataset.label}: ${this.currency.format(close)}`;
                  return base && item.parsed.y !== null ? `${label} (${item.parsed.y.toFixed(2)}%)` : label;
                }
              }
            }
          }
        }
      });

      onCleanup(() => chart.destroy());
    });
  }

  private dataset(label: string, dates: string[], closes: ReadonlyMap<string, number>, color: string,
    baseline?: number): ChartDataset<'line', (number | null)[]> {
    return {
      label,
      data: dates.map(date => {
        const close = closes.get(date);
        if (close === undefined) return null;
        return baseline ? (close / baseline - 1) * 100 : close;
      }),
      borderColor: color,
      backgroundColor: color,
      borderWidth: 2,
      pointRadius: dates.length > 100 ? 1.5 : 3,
      pointHoverRadius: 5,
      spanGaps: true
    };
  }
}
