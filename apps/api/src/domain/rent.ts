import { PAYMENT_METHODS } from '@rent-hub/contracts';
import type {
  AllocationRequest,
  PaymentMethod,
  RentStatus,
  RentSummary,
} from '@rent-hub/contracts';

export interface RentBalance {
  allocatedAmount: number;
  amount: number;
  dueDate: string;
  id: string;
  reducedAmount: number;
}

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return PAYMENT_METHODS.some((method) => method === value);
}

export function sum(amounts: number[]): number {
  return amounts.reduce((total, amount) => total + amount, 0);
}

// What is still owed: the expected amount less confirmed allocations and agreed reductions.
export function remaining(balance: RentBalance): number {
  return balance.amount - balance.allocatedAmount - balance.reducedAmount;
}

// Rent is late from the calendar day after its due date, while an amount remains.
export function isOverdue(balance: RentBalance, today: string): boolean {
  return remaining(balance) > 0 && today > balance.dueDate;
}

export function rentStatus(balance: RentBalance, today: string): RentStatus {
  if (remaining(balance) <= 0) return 'settled';

  if (isOverdue(balance, today)) return 'overdue';

  return balance.allocatedAmount + balance.reducedAmount > 0
    ? 'partial'
    : 'open';
}

function oldestFirst(first: RentBalance, second: RentBalance): number {
  return (
    first.dueDate.localeCompare(second.dueDate) ||
    first.id.localeCompare(second.id)
  );
}

// Proposes where an amount goes: the oldest rent with something left to pay first.
export function suggestAllocations(
  balances: RentBalance[],
  amount: number,
): AllocationRequest[] {
  const suggestions: AllocationRequest[] = [];

  let left = amount;

  for (const balance of [...balances].sort(oldestFirst)) {
    const share = Math.min(left, remaining(balance));

    if (share > 0) {
      suggestions.push({ amount: share, expectedRentId: balance.id });

      left -= share;
    }
  }

  return suggestions;
}

// Unallocated credit lowers no balance: it counts only once the landlord allocates it.
export function summarize(
  balances: RentBalance[],
  receiptAmounts: number[],
  today: string,
): RentSummary {
  const allocatedAmount = sum(
    balances.map((balance) => balance.allocatedAmount),
  );

  const receivedAmount = sum(receiptAmounts);

  return {
    allocatedAmount,
    creditAmount: receivedAmount - allocatedAmount,
    expectedAmount: sum(balances.map((balance) => balance.amount)),
    outstandingAmount: sum(balances.map(remaining)),
    overdueAmount: sum(
      balances.filter((balance) => isOverdue(balance, today)).map(remaining),
    ),
    receivedAmount,
    reducedAmount: sum(balances.map((balance) => balance.reducedAmount)),
  };
}
