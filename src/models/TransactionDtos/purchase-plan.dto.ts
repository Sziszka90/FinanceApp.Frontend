export interface PurchasePlan {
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
  recommendedReserve: number;
  canBuy: boolean;
  typicalMonthlyIncome: number;
  typicalMonthlySpending: number;
  typicalMonthlySurplus: number;
  additionalSavingMonths: number | null;
  earliestAffordableDate: string | null;
  qualification: string;
  explanation: string;
}
