import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthenticationService } from 'src/services/authentication.service';
import { TransactionApiService } from 'src/services/transactions.api.service';

interface SpendingGroup {
  group: string;
  classification: 'protected' | 'flexible';
  monthlyAverage: number;
}

interface PurchasePlan {
  item: string;
  price: number;
  purchaseDate: string;
  historyMonths: number;
  historyThrough: string;
  estimatedBalanceNow: number;
  estimatedBalanceBeforePurchase: number;
  estimatedBalanceAfterPurchase: number;
  typicalMonthlySurplus: number;
  additionalSavingMonths: number | null;
  earliestAffordableDate: string | null;
  qualification: string;
  suggestions: Array<{ group: string; monthlySaving: number; evidence: string }>;
}

@Component({
  selector: 'purchase-planner',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './purchase-planner.component.html',
  styleUrl: './purchase-planner.component.scss'
})
export class PurchasePlannerComponent implements OnInit {
  private authService = inject(AuthenticationService);
  private transactionApi = inject(TransactionApiService);

  readonly balance = signal<number | null>(null);
  readonly balanceAsOf = signal('');
  readonly historyMonths = signal(0);
  readonly historyThrough = signal('');
  readonly monthlySurplus = signal(0);
  readonly spendingGroups = signal<SpendingGroup[]>([]);
  readonly result = signal<PurchasePlan | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly earliestDate = this.localDate(new Date());
  readonly latestDate = this.localDate(new Date(new Date().getFullYear() + 5, new Date().getMonth(), new Date().getDate()));

  item = '';
  price: number | null = null;
  purchaseDate = this.earliestDate;

  ngOnInit(): void {
    void this.loadContext();
  }

  async signOut(): Promise<void> {
    await this.authService.logoutAsync();
  }

  calculate(): void {
    if (!this.item.trim() || this.price === null || this.price <= 0 || !this.purchaseDate) return;
    this.error.set('');
    const balance = this.balance();
    if (balance === null) return;
    const today = new Date();
    const purchaseDate = new Date(`${this.purchaseDate}T00:00:00`);
    const asOf = new Date(`${this.balanceAsOf()}T23:59:59`);
    const daysToToday = Math.max(0, (today.getTime() - asOf.getTime()) / 86_400_000);
    const daysToPurchase = Math.max(0, (purchaseDate.getTime() - asOf.getTime()) / 86_400_000);
    const surplus = this.monthlySurplus();
    const estimatedBalanceNow = Math.round((balance + surplus * daysToToday / 30.4375) * 100) / 100;
    const estimatedBalanceBeforePurchase = Math.round((balance + surplus * daysToPurchase / 30.4375) * 100) / 100;
    const estimatedBalanceAfterPurchase = Math.round((estimatedBalanceBeforePurchase - this.price) * 100) / 100;
    const additionalSavingMonths = this.price > estimatedBalanceNow && surplus > 0
      ? Math.ceil((this.price - estimatedBalanceNow) / surplus) : null;
    const earliestAffordableDate = additionalSavingMonths === null ? null : this.localDate(new Date(
      today.getFullYear(), today.getMonth() + additionalSavingMonths, today.getDate()
    ));
    const isStale = today.getTime() - asOf.getTime() > 45 * 86_400_000;
    const qualification = isStale
      ? `The demo history ends ${this.historyThrough()}. Later activity is estimated from its ${this.historyMonths()}-month average.`
      : `Estimate uses ${this.historyMonths()} months of average income and spending.`;
    const suggestions = this.spendingGroups()
      .filter(group => group.classification === 'flexible')
      .map(group => ({
        group: group.group,
        monthlySaving: Math.round(group.monthlyAverage * 0.25 * 100) / 100,
        evidence: `25% of the ${this.historyMonths()}-month average of EUR ${group.monthlyAverage.toFixed(2)}/month.`
      }));
    this.result.set({
      item: this.item.trim(), price: this.price, purchaseDate: this.purchaseDate,
      historyMonths: this.historyMonths(), historyThrough: this.historyThrough(),
      estimatedBalanceNow, estimatedBalanceBeforePurchase, estimatedBalanceAfterPurchase,
      typicalMonthlySurplus: surplus, additionalSavingMonths, earliestAffordableDate,
      qualification, suggestions
    });
  }

  formatEur(amount: number): string {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR' }).format(amount);
  }

  private async loadContext(): Promise<void> {
    try {
      const [transactions, groups] = await Promise.all([
        firstValueFrom(this.transactionApi.getAllTransactions()),
        firstValueFrom(this.transactionApi.getAllTransactionGroups())
      ]);
      const from = new Date('2025-11-01T00:00:00Z');
      const through = new Date('2026-10-31T23:59:59Z');
      const history = transactions.filter(transaction => {
        const date = new Date(transaction.transactionDate);
        return date >= from && date <= through;
      });
      if (history.length === 0) throw new Error('Demo transactions are not available.');
      const monthCount = new Set(history.map(transaction => {
        const date = new Date(transaction.transactionDate);
        return `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
      })).size;
      const income = history.filter(transaction => String(transaction.transactionType) === 'Income')
        .reduce((sum, transaction) => sum + transaction.value.amount, 0);
      const expenses = history.filter(transaction => String(transaction.transactionType) === 'Expense')
        .reduce((sum, transaction) => sum + transaction.value.amount, 0);
      const groupById = new Map(groups.map(group => [group.id, group]));
      const spending = new Map<string, number>();
      for (const transaction of history.filter(item => String(item.transactionType) === 'Expense')) {
        const group = transaction.transactionGroup ? groupById.get(transaction.transactionGroup.id) : undefined;
        const name = group?.name ?? 'Unclassified';
        spending.set(name, (spending.get(name) ?? 0) + transaction.value.amount);
      }
      const classifiedGroups = Array.from(spending, ([name, total]) => {
        const group = groups.find(item => item.name === name);
        return {
          group: name,
          classification: group?.description === 'flexible' ? 'flexible' as const : 'protected' as const,
          monthlyAverage: Math.round(total / monthCount * 100) / 100
        };
      }).sort((a, b) => a.group.localeCompare(b.group));
      const averageSurplus = Math.round((income - expenses) / monthCount * 100) / 100;
      this.historyMonths.set(monthCount);
      this.historyThrough.set('2026-10-31');
      this.balanceAsOf.set('2026-10-31');
      this.balance.set(3000 + income - expenses);
      this.monthlySurplus.set(averageSurplus);
      this.spendingGroups.set(classifiedGroups);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Demo financial data could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  private localDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
