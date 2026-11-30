import { Decimal } from '@prisma/client/runtime/library';

/**
 * Calculate total earned for a work log entry.
 *
 * Formula:
 *   baseEarning = dailyWage  (this represents the full-day rate)
 *   overtimeEarning = overtimeHours * overtimeRate
 *   total = baseEarning + overtimeEarning
 */
export function calculateTotalEarned(
  hoursWorked: number,
  dailyWage: number,
  overtimeHours: number = 0,
  overtimeRate: number = 0
): Decimal {
  const base = new Decimal(dailyWage);
  const ot = new Decimal(overtimeHours).mul(new Decimal(overtimeRate));
  return base.add(ot);
}

/**
 * Calculate outstanding balance.
 *
 *   outstanding = totalEarned − all money received (including advances)
 */
export function calculateOutstandingBalance(
  totalEarned: Decimal | number,
  totalReceived: Decimal | number
): Decimal {
  const earned = new Decimal(totalEarned.toString());
  const received = new Decimal(totalReceived.toString());
  return earned.sub(received);
}

/**
 * Safely convert a Prisma Decimal to a plain number for JSON responses.
 */
export function decimalToNumber(value: Decimal | null | undefined): number {
  if (value == null) return 0;
  return new Decimal(value.toString()).toNumber();
}
