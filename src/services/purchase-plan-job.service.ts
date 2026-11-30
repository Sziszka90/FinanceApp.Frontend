import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { PurchasePlan } from 'src/models/TransactionDtos/purchase-plan.dto';
import { AuthenticationService } from './authentication.service';
import { TransactionApiService, type PurchasePlanJobStatus } from './transactions.api.service';

@Injectable({ providedIn: 'root' })
export class PurchasePlanJobService {
  private transactionApi = inject(TransactionApiService);
  private authenticationService = inject(AuthenticationService);

  readonly result = signal<PurchasePlan | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly waitingMessage = signal('Sending your request securely…');
  readonly correlationId = signal<string | null>(null);
  private messageTimer?: ReturnType<typeof setInterval>;
  private generation = 0;

  constructor() {
    this.authenticationService.userLoggedIn.subscribe(isAuthenticated => {
      if (!isAuthenticated) {
        this.clear();
      }
    });
  }

  async start(request: { item: string; price: number; currency: string; purchaseDate: string }): Promise<void> {
    if (this.loading()) {
      return;
    }

    const generation = ++this.generation;
    this.loading.set(true);
    this.error.set('');
    this.result.set(null);
    this.correlationId.set(null);

    try {
      const queued = await firstValueFrom(this.transactionApi.submitPurchasePlan(request));
      if (generation !== this.generation) {
        return;
      }
      this.correlationId.set(queued.correlationId);
      this.startMessageRotation();

      let status: PurchasePlanJobStatus;
      do {
        await new Promise(resolve => setTimeout(resolve, 1000));
        status = await firstValueFrom(this.transactionApi.getPurchasePlanStatus(queued.correlationId));
        if (generation !== this.generation) {
          return;
        }
      } while (status.status === 'queued' || status.status === 'processing');

      if (status.status !== 'completed' || !status.result) {
        throw new Error(status.error || 'The planner could not finish this request.');
      }

      this.result.set(JSON.parse(status.result) as PurchasePlan);
    } catch (error) {
      if (generation === this.generation) {
        this.error.set(
          error instanceof Error && error.message
            ? error.message
            : 'Purchase planning is temporarily unavailable. Please try again.'
        );
      }
    } finally {
      if (generation === this.generation) {
        this.stopMessageRotation();
        this.loading.set(false);
      }
    }
  }

  showPlan(plan: PurchasePlan, correlationId: string): void {
    this.generation++;
    this.stopMessageRotation();
    this.loading.set(false);
    this.error.set('');
    this.result.set(plan);
    this.correlationId.set(correlationId);
  }

  private clear(): void {
    this.generation++;
    this.stopMessageRotation();
    this.result.set(null);
    this.loading.set(false);
    this.error.set('');
    this.waitingMessage.set('Sending your request securely…');
    this.correlationId.set(null);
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
    if (this.messageTimer) {
      clearInterval(this.messageTimer);
    }
    this.messageTimer = undefined;
  }
}
