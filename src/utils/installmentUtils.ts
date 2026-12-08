import type { CategoryId, InstallmentPlanSummary, Transaction, TransactionType } from '../types/finance';

export function stripInstallmentSuffix(title: string): string {
  return (title || '').replace(/\s*\(\d+\/\d+\)\s*$/, '').trim();
}

/**
 * Divide um montante total em N parcelas exatas usando aritmética de centavos inteiros.
 * Eventuais centavos de resto são distribuídos nas primeiras parcelas para que a soma
 * seja idêntica ao valor total original.
 */
export function splitInstallmentAmounts(totalAmount: number, count: number): number[] {
  const safeCount = Math.max(1, Math.min(60, Math.round(count)));
  const totalCents = Math.max(0, Math.round(totalAmount * 100));
  const baseCents = Math.floor(totalCents / safeCount);
  const remainder = totalCents - baseCents * safeCount;

  const result: number[] = [];
  for (let i = 0; i < safeCount; i++) {
    const cents = baseCents + (i < remainder ? 1 : 0);
    result.push(cents / 100);
  }
  return result;
}

/**
 * Soma meses preservando o horário e limitando ao último dia válido do mês destino
 * (ex.: 31/01 + 1 mês => 28/02 ou 29/02).
 */
export function addMonthsClamped(baseDate: Date, monthsToAdd: number): Date {
  const year = baseDate.getFullYear();
  const month = baseDate.getMonth() + monthsToAdd;
  const targetDay = baseDate.getDate();

  const firstOfTarget = new Date(year, month, 1);
  const lastDayOfTarget = new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth() + 1,
    0,
  ).getDate();

  return new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth(),
    Math.min(targetDay, lastDayOfTarget),
    baseDate.getHours(),
    baseDate.getMinutes(),
    baseDate.getSeconds(),
    baseDate.getMilliseconds(),
  );
}

/**
 * Indica se uma transação é uma parcela pertencente a uma competência mensal futura
 * em relação à data de referência.
 */
export function isFutureInstallment(
  tx: { timestamp: number; installmentTotal?: number },
  now: Date = new Date(),
): boolean {
  if (!tx.installmentTotal || tx.installmentTotal <= 1) {
    return false;
  }
  const d = new Date(tx.timestamp);
  const txMonthIndex = d.getFullYear() * 12 + d.getMonth();
  const nowMonthIndex = now.getFullYear() * 12 + now.getMonth();
  return txMonthIndex > nowMonthIndex;
}

export interface BuildInstallmentsParams {
  groupId: string;
  userId?: string;
  accountId?: string;
  title: string;
  totalAmount: number;
  installmentCount: number;
  firstDateTimestamp: number;
  type: TransactionType;
  category: CategoryId;
  bankName: string;
  paymentMethod?: 'PIX' | 'DEBIT' | 'CREDIT' | 'TRANSFER' | 'CASH';
  note?: string;
  isBusiness?: boolean;
  generateId: () => string;
}

export function buildInstallmentTransactions(params: BuildInstallmentsParams): Transaction[] {
  const count = Math.max(2, Math.min(60, Math.round(params.installmentCount)));
  const amounts = splitInstallmentAmounts(params.totalAmount, count);
  const baseDate = new Date(params.firstDateTimestamp || Date.now());
  const cleanTitle = stripInstallmentSuffix(params.title) || 'Compra Parcelada';

  return amounts.map((installmentAmount, idx) => {
    const installmentNumber = idx + 1;
    const dueDate = addMonthsClamped(baseDate, idx);
    const ts = dueDate.getTime();

    return {
      id: params.generateId(),
      userId: params.userId,
      accountId: params.accountId,
      account_id: params.accountId,
      title: `${cleanTitle} (${installmentNumber}/${count})`,
      amount: installmentAmount,
      type: params.type,
      paymentMethod: params.paymentMethod || 'CREDIT',
      category: params.category,
      bankName: params.bankName,
      note: params.note,
      isBusiness: Boolean(params.isBusiness),
      installmentGroupId: params.groupId,
      installmentNumber,
      installmentTotal: count,
      installmentTotalAmount: Math.round(params.totalAmount * 100) / 100,
      timestamp: ts,
      timeFormatted: dueDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      dateFormatted: dueDate.toLocaleDateString('pt-BR'),
      dateGroup: idx === 0 ? 'TODAY' : 'PAST',
    };
  });
}

export function summarizeInstallmentPlans(
  transactions: Transaction[],
  now: Date = new Date(),
): InstallmentPlanSummary[] {
  const currentMonthIndex = now.getFullYear() * 12 + now.getMonth();
  const grouped = new Map<string, Transaction[]>();

  for (const tx of transactions) {
    if (!tx.installmentGroupId || !tx.installmentTotal || tx.installmentTotal <= 1) {
      continue;
    }
    const list = grouped.get(tx.installmentGroupId) || [];
    list.push(tx);
    grouped.set(tx.installmentGroupId, list);
  }

  const summaries: InstallmentPlanSummary[] = [];

  grouped.forEach((items, groupId) => {
    const sorted = [...items].sort(
      (a, b) => (a.installmentNumber || 0) - (b.installmentNumber || 0) || a.timestamp - b.timestamp,
    );
    const first = sorted[0];
    const totalInstallments = Math.max(
      first.installmentTotal || sorted.length,
      sorted.length,
    );
    const totalAmount =
      first.installmentTotalAmount && first.installmentTotalAmount > 0
        ? first.installmentTotalAmount
        : sorted.reduce((acc, item) => acc + item.amount, 0);

    const futureItems = sorted.filter(item => {
      const d = new Date(item.timestamp);
      return d.getFullYear() * 12 + d.getMonth() > currentMonthIndex;
    });

    const currentMonthItem = sorted.find(item => {
      const d = new Date(item.timestamp);
      return d.getFullYear() * 12 + d.getMonth() === currentMonthIndex;
    });

    const elapsedItems = sorted.filter(item => {
      const d = new Date(item.timestamp);
      return d.getFullYear() * 12 + d.getMonth() <= currentMonthIndex;
    });

    const remainingCount = futureItems.length;
    const remainingAmount = Math.round(
      futureItems.reduce((sum, item) => sum + item.amount, 0) * 100,
    ) / 100;

    // Ignora planos já quitados em meses anteriores
    if (remainingCount === 0 && !currentMonthItem) {
      return;
    }

    const activeRef = currentMonthItem || elapsedItems[elapsedItems.length - 1] || first;

    summaries.push({
      groupId,
      title: stripInstallmentSuffix(first.title) || 'Compra Parcelada',
      bankName: first.bankName,
      category: first.category,
      totalAmount,
      totalInstallments,
      paidOrCurrentCount: elapsedItems.length,
      remainingCount,
      remainingAmount,
      currentInstallment: activeRef.installmentNumber || elapsedItems.length || 1,
      currentAmount: activeRef.amount,
      nextDueDate: futureItems[0]?.timestamp ?? null,
    });
  });

  return summaries.sort((a, b) => b.remainingAmount - a.remainingAmount);
}
