import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthenticationService } from 'src/services/authentication.service';
import { TransactionApiService, type PurchasePlanJobStatus } from 'src/services/transactions.api.service';

interface PurchasePlan {
  item: string;
  price: number;
  currency: string;
  convertedPrice: number;
  balanceCurrency: string;
  purchaseDate: string;
  balanceAsOf: string;
  historyThrough: string;
  historyMonths: number;
  estimatedBalanceNow: number;
  estimatedBalanceBeforePurchase: number;
  estimatedBalanceAfterPurchase: number;
  typicalMonthlyIncome: number;
  typicalMonthlySpending: number;
  typicalMonthlySurplus: number;
  additionalSavingMonths: number | null;
  earliestAffordableDate: string | null;
  qualification: string;
  explanation: string;
  canBuy: boolean;
}

@Component({
  selector: 'purchase-planner',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './purchase-planner.component.html',
  styleUrl: './purchase-planner.component.scss'
})
export class PurchasePlannerComponent {
  private authService = inject(AuthenticationService);
  private transactionApi = inject(TransactionApiService);

  readonly result = signal<PurchasePlan | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly waitingMessage = signal('Sending your request securely…');
  private pollTimer?: ReturnType<typeof setInterval>;
  readonly earliestDate = this.localDate(new Date());
  readonly latestDate = this.localDate(
    new Date(new Date().getFullYear() + 5, new Date().getMonth(), new Date().getDate())
  );
  readonly currencies = ['EUR', 'USD', 'GBP', 'HUF'];

  item = '';
  price: number | null = null;
  currency = 'EUR';
  purchaseDate = this.earliestDate;

  async signOut(): Promise<void> {
    await this.authService.logoutAsync();
  }

  async calculate(): Promise<void> {
    if (
      !this.item.trim() ||
      this.price === null ||
      !Number.isFinite(this.price) ||
      this.price <= 0 ||
      !this.purchaseDate
    )
      return;
    this.loading.set(true);
    this.error.set('');
    this.result.set(null);
    try {
      const queued = await firstValueFrom(
        this.transactionApi.submitPurchasePlan({
          item: this.item.trim(),
          price: this.price,
          currency: this.currency,
          purchaseDate: this.purchaseDate
        })
      );
      const messages = [
        'Sending your request securely…',
        'Checking your balance and recent transactions…',
        'Calculating the purchase impact…',
        'Preparing your estimate…'
      ];
      let messageIndex = 0;
      this.waitingMessage.set(messages[0]);
      this.pollTimer = setInterval(() => {
        messageIndex = (messageIndex + 1) % messages.length;
        this.waitingMessage.set(messages[messageIndex]);
      }, 1800);

      let status: PurchasePlanJobStatus;
      do {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        status = await firstValueFrom(this.transactionApi.getPurchasePlanStatus(queued.correlationId));
      } while (status.status === 'queued' || status.status === 'processing');

      if (status.status !== 'completed' || !status.result) {
        throw new Error(status.error || 'The planner could not finish this request.');
      }
      this.result.set(JSON.parse(status.result) as PurchasePlan);
    } catch (error) {
      this.error.set(error instanceof Error && error.message
        ? error.message
        : 'Purchase planning is temporarily unavailable. Please try again.');
    } finally {
      if (this.pollTimer) clearInterval(this.pollTimer);
      this.pollTimer = undefined;
      this.loading.set(false);
    }
  }

  formatMoney(amount: number, currency: string): string {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  }

  private localDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}

export type { PurchasePlan };
