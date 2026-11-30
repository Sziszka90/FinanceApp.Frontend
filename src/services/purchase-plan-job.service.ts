import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { PurchasePlan } from 'src/models/TransactionDtos/purchase-plan.dto';
import { TransactionApiService, type PurchasePlanJobStatus } from './transactions.api.service';

@Injectable({ providedIn: 'root' })
export class PurchasePlanJobService {
  private transactionApi = inject(TransactionApiService);

  readonly result = signal<PurchasePlan | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly waitingMessage = signal('Sending your request securely…');
  readonly correlationId = signal<string | null>(null);
  private messageTimer?: ReturnType<typeof setInterval>;

  async start(request: {
    item: string;
    price: number;
    currency: string;
    purchaseDate: string;
  }): Promise<void> {
    if (this.loading()) return;

    this.loading.set(true);
    this.error.set('');
    this.result.set(null);
    this.correlationId.set(null);

    try {
      const queued = await firstValueFrom(this.transactionApi.submitPurchasePlan(request));
      this.correlationId.set(queued.correlationId);
      this.startMessageRotation();

      let status: PurchasePlanJobStatus;
      do {
        await new Promise(resolve => setTimeout(resolve, 1000));
        status = await firstValueFrom(this.transactionApi.getPurchasePlanStatus(queued.correlationId));
      } while (status.status === 'queued' || status.status === 'processing');

      if (status.status !== 'completed' || !status.result) {
        throw new Error(status.error || 'The planner could not finish this request.');
      }

      this.result.set(JSON.parse(status.result) as PurchasePlan);
    } catch (error) {
      this.error.set(
        error instanceof Error && error.message
          ? error.message
          : 'Purchase planning is temporarily unavailable. Please try again.'
      );
    } finally {
      this.stopMessageRotation();
      this.loading.set(false);
    }
  }

  showPlan(plan: PurchasePlan, correlationId: string): void {
    this.stopMessageRotation();
    this.loading.set(false);
    this.error.set('');
    this.result.set(plan);
    this.correlationId.set(correlationId);
  }

  private startMessageRotation(): void {
    const messages = [
      'Sending your request securely…',
      'Checking your balance and recent transactions…',
      'Calculating the purchase impact…',
      'Preparing your estimate…'
    ];
    let messageIndex = 0;
    this.waitingMessage.set(messages[0]);
    this.messageTimer = setInterval(() => {
      messageIndex = (messageIndex + 1) % messages.length;
      this.waitingMessage.set(messages[messageIndex]);
    }, 1800);
  }

  private stopMessageRotation(): void {
    if (this.messageTimer) clearInterval(this.messageTimer);
    this.messageTimer = undefined;
  }
}
