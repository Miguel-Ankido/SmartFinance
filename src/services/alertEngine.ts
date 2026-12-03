import type {
  AppAlert,
  CategoryData,
  NotificationPreferences,
  Transaction,
} from '../types/finance';
import { summarizeInstallmentPlans } from '../utils/installmentUtils';

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  alert_installments_enabled: true,
  alert_limit_enabled: true,
  limit_alert_threshold: 80,
  local_push_enabled: true,
};

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export interface EvaluateAppAlertsInput {
  transactions: Transaction[];
  categories: CategoryData[];
  monthlyBudget: {
    limit: number;
    spent: number;
    remaining: number;
    percentage: number;
  };
  preferences: NotificationPreferences;
  dismissedIds?: string[];
  now?: Date;
}

export function evaluateAppAlerts({
  transactions,
  categories,
  monthlyBudget,
  preferences,
  dismissedIds = [],
  now = new Date(),
}: EvaluateAppAlertsInput): AppAlert[] {
  const alerts: AppAlert[] = [];
  const dismissedSet = new Set(dismissedIds);
  const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const nowTs = now.getTime();

  // 1. Alertas de Proximidade / Estouro de Limite por Categoria e Consolidado
  if (preferences.alert_limit_enabled) {
    const threshold = Math.min(
      100,
      Math.max(50, Number(preferences.limit_alert_threshold) || 80),
    );

    for (const cat of categories) {
      if (cat.id === 'salary' || cat.budgetLimit <= 0 || cat.spent <= 0) {
        continue;
      }

      const pct = Math.round((cat.spent / cat.budgetLimit) * 100);
      const remaining = Math.max(0, Math.round((cat.budgetLimit - cat.spent) * 100) / 100);

      if (cat.spent > cat.budgetLimit) {
        const excess = Math.round((cat.spent - cat.budgetLimit) * 100) / 100;
        const id = `limit:${cat.id}:${yearMonth}:exceeded:${Math.round(cat.spent)}`;
        if (!dismissedSet.has(id)) {
          alerts.push({
            id,
            kind: 'BUDGET_LIMIT_EXCEEDED',
            severity: 'danger',
            title: `Limite de ${cat.name} atingido (${pct}%)`,
            message: `Você gastou ${formatBRL(cat.spent)} e ultrapassou o teto de ${formatBRL(cat.budgetLimit)} em ${formatBRL(excess)}.`,
            targetScreen: 'Limites',
            targetTabWeb: 'budgets',
            relatedId: cat.id,
            createdAt: nowTs,
          });
        }
      } else if (pct >= threshold) {
        const band = Math.floor(pct / 5) * 5;
        const id = `limit:${cat.id}:${yearMonth}:warn:${band}`;
        if (!dismissedSet.has(id)) {
          alerts.push({
            id,
            kind: 'BUDGET_LIMIT_WARNING',
            severity: pct >= 95 ? 'danger' : 'warning',
            title: `Limite de ${cat.name} em ${pct}%`,
            message:
              remaining === 0
                ? `Você atingiu exatamente o teto de ${formatBRL(cat.budgetLimit)} em ${cat.name}.`
                : `Você já usou ${pct}% do limite de ${cat.name}; faltam ${formatBRL(remaining)} para atingir o teto.`,
            targetScreen: 'Limites',
            targetTabWeb: 'budgets',
            relatedId: cat.id,
            createdAt: nowTs,
          });
        }
      }
    }

    if (monthlyBudget.limit > 0 && monthlyBudget.spent > 0) {
      const pct = monthlyBudget.percentage;
      const remaining = Math.max(
        0,
        Math.round((monthlyBudget.limit - monthlyBudget.spent) * 100) / 100,
      );

      if (monthlyBudget.spent > monthlyBudget.limit) {
        const excess = Math.round((monthlyBudget.spent - monthlyBudget.limit) * 100) / 100;
        const id = `limit:total:${yearMonth}:exceeded:${Math.round(monthlyBudget.spent)}`;
        if (!dismissedSet.has(id)) {
          alerts.push({
            id,
            kind: 'BUDGET_LIMIT_EXCEEDED',
            severity: 'danger',
            title: `Orçamento mensal total excedido (${pct}%)`,
            message: `O gasto consolidado do mês (${formatBRL(monthlyBudget.spent)}) passou do teto total em ${formatBRL(excess)}.`,
            targetScreen: 'Limites',
            targetTabWeb: 'budgets',
            relatedId: 'total',
            createdAt: nowTs,
          });
        }
      } else if (pct >= threshold) {
        const band = Math.floor(pct / 5) * 5;
        const id = `limit:total:${yearMonth}:warn:${band}`;
        if (!dismissedSet.has(id)) {
          alerts.push({
            id,
            kind: 'BUDGET_LIMIT_WARNING',
            severity: pct >= 95 ? 'danger' : 'warning',
            title: `Orçamento mensal em ${pct}%`,
            message: `Você já comprometeu ${pct}% do orçamento total do mês; faltam ${formatBRL(remaining)} para atingir o limite geral.`,
            targetScreen: 'Limites',
            targetTabWeb: 'budgets',
            relatedId: 'total',
            createdAt: nowTs,
          });
        }
      }
    }
  }

  // 2. Alertas de Parcelas Restantes
  if (preferences.alert_installments_enabled) {
    const plans = summarizeInstallmentPlans(transactions, now);

    for (const plan of plans) {
      if (plan.remainingCount > 0) {
        const id = `inst:${plan.groupId}:${yearMonth}:${plan.remainingCount}`;
        if (!dismissedSet.has(id)) {
          const plural = plan.remainingCount === 1 ? 'parcela' : 'parcelas';
          const statusPrefix =
            plan.paidOrCurrentCount > 0
              ? `Parcela ${plan.currentInstallment}/${plan.totalInstallments} (${formatBRL(plan.currentAmount)}) neste mês. `
              : '';
          alerts.push({
            id,
            kind: 'INSTALLMENT_PROGRESS',
            severity: 'info',
            title: `Parcelamento: ${plan.title} (${plan.currentInstallment}/${plan.totalInstallments})`,
            message: `${statusPrefix}Faltam ${plan.remainingCount} de ${plan.totalInstallments} ${plural} (${formatBRL(plan.remainingAmount)} restantes).`,
            targetScreen: 'Extrato',
            targetTabWeb: 'transactions',
            relatedId: plan.groupId,
            createdAt: nowTs,
          });
        }
      } else {
        const id = `inst:${plan.groupId}:${yearMonth}:final`;
        if (!dismissedSet.has(id)) {
          alerts.push({
            id,
            kind: 'INSTALLMENT_PROGRESS',
            severity: 'info',
            title: `Última parcela: ${plan.title} (${plan.totalInstallments}/${plan.totalInstallments})`,
            message: `Esta é a última parcela (${formatBRL(plan.currentAmount)}) de ${plan.totalInstallments}. Compra quitada após este mês!`,
            targetScreen: 'Extrato',
            targetTabWeb: 'transactions',
            relatedId: plan.groupId,
            createdAt: nowTs,
          });
        }
      }
    }
  }

  const severityWeight: Record<AppAlert['severity'], number> = {
    danger: 0,
    warning: 1,
    info: 2,
  };

  return alerts.sort((a, b) => severityWeight[a.severity] - severityWeight[b.severity]);
}
