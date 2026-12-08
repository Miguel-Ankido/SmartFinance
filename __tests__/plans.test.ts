import {
  PLAN_CONFIG,
  canPlanUseFeature,
  getAnnualSavingsPercent,
  getWebPricingUrl,
  isPlanExpired,
  normalizePlanSource,
  normalizePlanTier,
  resolveEffectivePlan,
} from '../src/lib/plans';

describe('plans.ts — Paridade Web × Mobile', () => {
  it('define corretamente os limites de carteiras e histórico por plano', () => {
    expect(PLAN_CONFIG.free.walletLimit).toBe(2);
    expect(PLAN_CONFIG.free.historyDaysLimit).toBe(90);

    expect(PLAN_CONFIG.pro.walletLimit).toBeNull();
    expect(PLAN_CONFIG.pro.historyDaysLimit).toBeNull();
    expect(PLAN_CONFIG.pro.monthlyPrice).toBe(14.9);
    expect(PLAN_CONFIG.pro.annualPrice).toBe(119);

    expect(PLAN_CONFIG.ultra.walletLimit).toBeNull();
    expect(PLAN_CONFIG.ultra.historyDaysLimit).toBeNull();
    expect(PLAN_CONFIG.ultra.monthlyPrice).toBe(29.9);
    expect(PLAN_CONFIG.ultra.annualPrice).toBe(249);
  });

  it('resolve o plano efetivo tratando datas vencidas como free e null como vitalício', () => {
    const now = new Date('2026-12-08T12:00:00.000Z');

    expect(resolveEffectivePlan('ultra', null, now)).toBe('ultra');
    expect(resolveEffectivePlan('pro', '2027-01-01T00:00:00.000Z', now)).toBe('pro');
    expect(resolveEffectivePlan('pro', '2026-12-07T23:59:59.000Z', now)).toBe('free');
    expect(isPlanExpired('ultra', '2026-12-08T12:00:00.000Z', now)).toBe(true);
    expect(isPlanExpired('free', '2020-01-01T00:00:00.000Z', now)).toBe(false);
  });

  it('aplica corretamente as feature flags entre Free, Pro e Ultra', () => {
    expect(canPlanUseFeature('free', 'csv_export')).toBe(true);
    expect(canPlanUseFeature('free', 'unlimited_wallets')).toBe(false);
    expect(canPlanUseFeature('free', 'full_history')).toBe(false);
    expect(canPlanUseFeature('free', 'business_mode')).toBe(false);

    expect(canPlanUseFeature('pro', 'unlimited_wallets')).toBe(true);
    expect(canPlanUseFeature('pro', 'full_history')).toBe(true);
    expect(canPlanUseFeature('pro', 'business_mode')).toBe(false);

    expect(canPlanUseFeature('ultra', 'unlimited_wallets')).toBe(true);
    expect(canPlanUseFeature('ultra', 'full_history')).toBe(true);
    expect(canPlanUseFeature('ultra', 'business_mode')).toBe(true);
    expect(canPlanUseFeature('ultra', 'shared_profiles')).toBe(true);
  });

  it('normaliza valores desconhecidos com segurança e monta URL #pricing', () => {
    expect(normalizePlanTier('invalid')).toBe('free');
    expect(normalizePlanTier('ultra')).toBe('ultra');
    expect(normalizePlanSource('admin_grant')).toBe('admin_grant');
    expect(normalizePlanSource('unknown')).toBe('free');
    expect(getAnnualSavingsPercent('pro')).toBeGreaterThan(25);
    expect(getAnnualSavingsPercent('ultra')).toBeGreaterThan(25);
    expect(getWebPricingUrl()).toMatch(/\/#pricing$/);
  });
});
