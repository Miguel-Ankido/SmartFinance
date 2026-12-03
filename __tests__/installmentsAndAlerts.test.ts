import {
  addMonthsClamped,
  buildInstallmentTransactions,
  isFutureInstallment,
  splitInstallmentAmounts,
  stripInstallmentSuffix,
  summarizeInstallmentPlans,
} from '../src/utils/installmentUtils';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  evaluateAppAlerts,
} from '../src/services/alertEngine';
import {
  decodeBankDescription,
  encodeBankDescription,
} from '../src/services/syncService';
import { calculateCurrentMonthExpensesByCategory } from '../src/context/FinanceContext';
import type { CategoryData } from '../src/types/finance';

describe('Parcelamento de Compras e Motor de Alertas', () => {
  describe('splitInstallmentAmounts & addMonthsClamped', () => {
    it('divide R$ 1.200,00 em 5x exatas de R$ 240,00', () => {
      const parts = splitInstallmentAmounts(1200, 5);
      expect(parts).toEqual([240, 240, 240, 240, 240]);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(1200);
    });

    it('distribui centavos corretamente em divisões inexatas (R$ 100 em 3x)', () => {
      const parts = splitInstallmentAmounts(100, 3);
      expect(parts).toEqual([33.34, 33.33, 33.33]);
      const sum = Math.round(parts.reduce((a, b) => a + b, 0) * 100) / 100;
      expect(sum).toBe(100);
    });

    it('avança datas no dia 31 sem pular fevereiro (31/01 -> 28/02 -> 31/03)', () => {
      const jan31 = new Date(2026, 0, 31, 14, 30, 0);
      const feb = addMonthsClamped(jan31, 1);
      const mar = addMonthsClamped(jan31, 2);

      expect(feb.getFullYear()).toBe(2026);
      expect(feb.getMonth()).toBe(1);
      expect(feb.getDate()).toBe(28);

      expect(mar.getFullYear()).toBe(2026);
      expect(mar.getMonth()).toBe(2);
      expect(mar.getDate()).toBe(31);
    });
  });

  describe('buildInstallmentTransactions & isolamento mensal', () => {
    it('gera 5 parcelas mensais para R$ 1.200,00 e contabiliza apenas R$ 240,00 no mês corrente', () => {
      let seq = 0;
      const now = new Date(2026, 11, 3, 10, 0, 0); // Dezembro de 2026
      const installments = buildInstallmentTransactions({
        groupId: 'group-notebook-1',
        userId: 'user-1',
        title: 'Notebook Dell',
        totalAmount: 1200,
        installmentCount: 5,
        firstDateTimestamp: now.getTime(),
        type: 'EXPENSE',
        category: 'shopping',
        bankName: 'Nubank',
        paymentMethod: 'CREDIT',
        generateId: () => `tx-${++seq}`,
      });

      expect(installments).toHaveLength(5);
      expect(installments.map(t => t.title)).toEqual([
        'Notebook Dell (1/5)',
        'Notebook Dell (2/5)',
        'Notebook Dell (3/5)',
        'Notebook Dell (4/5)',
        'Notebook Dell (5/5)',
      ]);
      expect(installments.every(t => t.amount === 240)).toBe(true);
      expect(installments.every(t => t.installmentTotalAmount === 1200)).toBe(true);

      // Parcela 1/5 está no mês atual; 2/5 a 5/5 são futuras
      expect(isFutureInstallment(installments[0], now)).toBe(false);
      expect(isFutureInstallment(installments[1], now)).toBe(true);
      expect(isFutureInstallment(installments[4], now)).toBe(true);

      expect(stripInstallmentSuffix('Notebook Dell (3/5)')).toBe('Notebook Dell');

      // Simula apenas parcelas realizadas no saldo
      const realizedExpenses = installments
        .filter(t => !isFutureInstallment(t, now))
        .reduce((sum, t) => sum + t.amount, 0);
      expect(realizedExpenses).toBe(240);

      // Cálculo de gasto mensal por categoria respeitando o mês corrente
      jest.useFakeTimers().setSystemTime(now);
      const monthTotals = calculateCurrentMonthExpensesByCategory(installments);
      jest.useRealTimers();
      expect(monthTotals.shopping).toBe(240);
    });
  });

  describe('encodeBankDescription / decodeBankDescription com metadados de parcelamento', () => {
    it('preserva banco, nota do usuário e metadados de parcelamento bidirecionalmente', () => {
      const encoded = encodeBankDescription('Nubank', 'Compra online', {
        groupId: 'grp-99',
        number: 2,
        total: 5,
        totalAmount: 1200,
      });

      const decoded = decodeBankDescription(encoded);
      expect(decoded.bankName).toBe('Nubank');
      expect(decoded.note).toBe('Compra online');
      expect(decoded.installment).toEqual({
        groupId: 'grp-99',
        number: 2,
        total: 5,
        totalAmount: 1200,
      });
    });

    it('mantém compatibilidade com descrições simples sem parcelamento', () => {
      const encoded = encodeBankDescription('PicPay', 'Almoço');
      const decoded = decodeBankDescription(encoded);
      expect(decoded.bankName).toBe('PicPay');
      expect(decoded.note).toBe('Almoço');
      expect(decoded.installment).toBeUndefined();
    });
  });

  describe('evaluateAppAlerts (Parcelas Restantes, Limite e Toggles)', () => {
    const baseCategories: CategoryData[] = [
      { id: 'food', name: 'Alimentação', color: '#F59E0B', budgetLimit: 1200, spent: 1020 }, // 85% -> faltam 180
      { id: 'shopping', name: 'Compras', color: '#EAB308', budgetLimit: 600, spent: 240 }, // 40%
      { id: 'salary', name: 'Salário/Renda', color: '#A3E635', budgetLimit: 0, spent: 0 },
    ];

    it('gera alerta exato de parcelas restantes e de limite próximo com valor faltante', () => {
      let seq = 0;
      const refNov = new Date(2026, 10, 10, 12, 0, 0); // Nov/2026 (1ª parcela)
      const refDez = new Date(2026, 11, 10, 12, 0, 0); // Dez/2026 (2ª parcela -> faltam 3 de 5)

      const txs = buildInstallmentTransactions({
        groupId: 'grp-tv',
        title: 'Smart TV',
        totalAmount: 1200,
        installmentCount: 5,
        firstDateTimestamp: refNov.getTime(),
        type: 'EXPENSE',
        category: 'shopping',
        bankName: 'Itaú',
        generateId: () => `tv-${++seq}`,
      });

      const plans = summarizeInstallmentPlans(txs, refDez);
      expect(plans).toHaveLength(1);
      expect(plans[0].currentInstallment).toBe(2);
      expect(plans[0].remainingCount).toBe(3);
      expect(plans[0].remainingAmount).toBe(720);

      const alerts = evaluateAppAlerts({
        transactions: txs,
        categories: baseCategories,
        monthlyBudget: { limit: 1800, spent: 1260, remaining: 540, percentage: 70 },
        preferences: DEFAULT_NOTIFICATION_PREFERENCES,
        now: refDez,
      });

      const instAlert = alerts.find(a => a.kind === 'INSTALLMENT_PROGRESS');
      const limitAlert = alerts.find(a => a.kind === 'BUDGET_LIMIT_WARNING');

      expect(instAlert).toBeDefined();
      expect(instAlert?.message).toContain('Faltam 3 de 5 parcelas');
      expect(instAlert?.message).toContain('720,00');

      expect(limitAlert).toBeDefined();
      expect(limitAlert?.message).toContain('85%');
      expect(limitAlert?.message).toContain('Alimentação');
      expect(limitAlert?.message).toContain('180,00');
    });

    it('suprime imediatamente os alertas correspondentes quando os toggles são desativados', () => {
      let seq = 0;
      const now = new Date(2026, 11, 10, 12, 0, 0);
      const txs = buildInstallmentTransactions({
        groupId: 'grp-cell',
        title: 'Celular',
        totalAmount: 1200,
        installmentCount: 5,
        firstDateTimestamp: now.getTime(),
        type: 'EXPENSE',
        category: 'shopping',
        bankName: 'Nubank',
        generateId: () => `c-${++seq}`,
      });

      const onlyLimits = evaluateAppAlerts({
        transactions: txs,
        categories: baseCategories,
        monthlyBudget: { limit: 1800, spent: 1260, remaining: 540, percentage: 70 },
        preferences: {
          ...DEFAULT_NOTIFICATION_PREFERENCES,
          alert_installments_enabled: false,
          alert_limit_enabled: true,
        },
        now,
      });
      expect(onlyLimits.some(a => a.kind === 'INSTALLMENT_PROGRESS')).toBe(false);
      expect(onlyLimits.some(a => a.kind === 'BUDGET_LIMIT_WARNING')).toBe(true);

      const onlyInstallments = evaluateAppAlerts({
        transactions: txs,
        categories: baseCategories,
        monthlyBudget: { limit: 1800, spent: 1260, remaining: 540, percentage: 70 },
        preferences: {
          ...DEFAULT_NOTIFICATION_PREFERENCES,
          alert_installments_enabled: true,
          alert_limit_enabled: false,
        },
        now,
      });
      expect(onlyInstallments.some(a => a.kind === 'INSTALLMENT_PROGRESS')).toBe(true);
      expect(onlyInstallments.some(a => a.kind.startsWith('BUDGET_LIMIT'))).toBe(false);
    });

    it('respeita alertas dispensados pelo ID estável', () => {
      const now = new Date(2026, 11, 10, 12, 0, 0);
      const firstRun = evaluateAppAlerts({
        transactions: [],
        categories: baseCategories,
        monthlyBudget: { limit: 1800, spent: 1260, remaining: 540, percentage: 70 },
        preferences: DEFAULT_NOTIFICATION_PREFERENCES,
        now,
      });
      expect(firstRun.length).toBeGreaterThan(0);

      const secondRun = evaluateAppAlerts({
        transactions: [],
        categories: baseCategories,
        monthlyBudget: { limit: 1800, spent: 1260, remaining: 540, percentage: 70 },
        preferences: DEFAULT_NOTIFICATION_PREFERENCES,
        dismissedIds: firstRun.map(a => a.id),
        now,
      });
      expect(secondRun).toHaveLength(0);
    });
  });
});
