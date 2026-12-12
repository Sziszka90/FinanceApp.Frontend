import { Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { CurrencyEnum } from 'src/models/Enums/currency.enum';
import type { PurchasePlan } from 'src/models/TransactionDtos/purchase-plan.dto';
import { PurchasePlanJobService } from 'src/services/purchase-plan-job.service';
import { UserApiService } from 'src/services/user.api.service';
import { TransactionApiService, type SavedPurchasePlanDto } from 'src/services/transactions.api.service';

interface SavedPurchasePlan {
  id: string;
  sourceCorrelationId: string;
  savedAt: string;
  plan: PurchasePlan;
}

@Component({
  selector: 'purchase-planner',
  standalone: true,
  imports: [DatePipe, FormsModule, MatDatepickerModule, MatFormFieldModule, MatInputModule],
  templateUrl: './purchase-planner.component.html',
  styleUrl: './purchase-planner.component.scss'
})
export class PurchasePlannerComponent implements OnInit {
  private transactionApi = inject(TransactionApiService);
  private userApi = inject(UserApiService);
  private purchasePlanJob = inject(PurchasePlanJobService);

  readonly result = this.purchasePlanJob.result;
  readonly loading = this.purchasePlanJob.loading;
  readonly savingPlan = signal(false);
  readonly error = this.purchasePlanJob.error;
  readonly savedPlans = signal<SavedPurchasePlan[]>([]);
  readonly savedPlansError = signal('');
  readonly waitingMessage = this.purchasePlanJob.waitingMessage;
  readonly currencyPreferenceLoaded = signal(false);
  readonly balanceCurrency = signal('');
  readonly earliestDate = this.startOfDay(new Date());
  readonly latestDate = this.startOfDay(
    new Date(new Date().getFullYear() + 5, new Date().getMonth(), new Date().getDate())
  );
  readonly currencies = ['EUR', 'USD', 'GBP', 'HUF'];

  item = '';
  price: number | null = null;
  minimumBalance: number | null = null;
  currency = '';
  purchaseDate: Date | null = this.earliestDate;

  ngOnInit(): void {
    void this.loadSavedPlans();
    this.userApi.getActiveUser().subscribe({
      next: user => {
        const currency = this.toCurrencyCode(user.baseCurrency);
        this.balanceCurrency.set(this.currencies.includes(currency) ? currency : '');
        this.currency = this.balanceCurrency() || 'EUR';
        this.currencyPreferenceLoaded.set(true);
      },
      error: () => {
        this.currency = 'EUR';
        this.currencyPreferenceLoaded.set(true);
      }
    });
  }

  async saveCurrentPlan(): Promise<void> {
    const result = this.result();
    const correlationId = this.purchasePlanJob.correlationId();
    if (!correlationId || !result || this.isSaved(result) || this.savingPlan()) return;
    this.savingPlan.set(true);
    try {
      const saved = await firstValueFrom(this.transactionApi.savePurchasePlan(correlationId));
      this.savedPlans.update(plans => [this.toSavedPlan(saved), ...plans.filter(plan => plan.id !== saved.id)]);
      this.savedPlansError.set('');
    } catch {
      this.savedPlansError.set('This calculation could not be saved to your account. Please try again.');
    } finally {
      this.savingPlan.set(false);
    }
  }

  isSaved(plan: PurchasePlan): boolean {
    return this.savedPlans().some(saved => JSON.stringify(saved.plan) === JSON.stringify(plan));
  }

  openSavedPlan(saved: SavedPurchasePlan): void {
    this.item = saved.plan.item;
    this.price = saved.plan.price;
    this.currency = saved.plan.currency;
    this.minimumBalance =
      saved.plan.balanceCurrency === this.balanceCurrency() ? (saved.plan.minimumBalance ?? null) : null;
    this.purchaseDate = this.parseLocalDate(saved.plan.purchaseDate);
    this.purchasePlanJob.showPlan(saved.plan, saved.sourceCorrelationId);
  }

  async deleteSavedPlan(id: string): Promise<void> {
    try {
      await firstValueFrom(this.transactionApi.deleteSavedPurchasePlan(id));
      this.savedPlans.update(plans => plans.filter(saved => saved.id !== id));
      this.savedPlansError.set('');
    } catch {
      this.savedPlansError.set('This calculation could not be deleted. Please try again.');
    }
  }

  async calculate(): Promise<void> {
    const purchaseDate = this.purchaseDate;
    const minimumBalance = this.minimumBalance;
    if (
      !this.item.trim() ||
      !this.currencyPreferenceLoaded() ||
      this.price === null ||
      !Number.isFinite(this.price) ||
      this.price <= 0 ||
      minimumBalance === null ||
      !Number.isFinite(minimumBalance) ||
      minimumBalance < 0 ||
      minimumBalance > 999_999_999_999.99 ||
      !purchaseDate
    )
      return;
    await this.purchasePlanJob.start({
      item: this.item.trim(),
      price: this.price,
      currency: this.currency,
      purchaseDate: this.localDate(purchaseDate),
      minimumBalance
    });
  }

  formatMoney(amount: number, currency: string): string {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  }

  private toCurrencyCode(value: CurrencyEnum | string): string {
    if (typeof value === 'number') return CurrencyEnum[value];
    const numericValue = Number(value);
    if (Number.isInteger(numericValue) && numericValue >= 0 && numericValue < CurrencyEnum.XXX) {
      return CurrencyEnum[numericValue as CurrencyEnum];
    }
    return value;
  }

  private localDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private startOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  private parseLocalDate(value: string): Date {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  private async loadSavedPlans(): Promise<void> {
    try {
      const plans = await firstValueFrom(this.transactionApi.getSavedPurchasePlans());
      this.savedPlans.set(plans.map(plan => this.toSavedPlan(plan)));
    } catch {
      this.savedPlansError.set('Saved calculations could not be loaded. Please try again later.');
    }
  }

  private toSavedPlan(saved: SavedPurchasePlanDto): SavedPurchasePlan {
    return {
      id: saved.id,
      sourceCorrelationId: saved.sourceCorrelationId,
      savedAt: saved.savedAt,
      plan: JSON.parse(saved.result) as PurchasePlan
    };
  }
}

export type { PurchasePlan } from 'src/models/TransactionDtos/purchase-plan.dto';
