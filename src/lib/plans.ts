import { SYNCPAY_WEB_URL } from '@env';

export type PlanTier = 'free' | 'pro' | 'ultra';
export type PlanSource = 'free' | 'checkout' | 'admin_grant';
export type BillingCycle = 'monthly' | 'annual';

export type PlanFeatureKey =
  | 'basic_alerts'
  | 'csv_export'
  | 'unlimited_wallets'
  | 'unlimited_banks'
  | 'unlimited_goals'
  | 'full_history'
  | 'auto_rules'
  | 'card_invoices_projection'
  | 'balance_forecast'
  | 'advanced_export'
  | 'business_mode'
  | 'shared_profiles'
  | 'ofx_csv_import'
  | 'attachments';

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  shortLabel: string;
  tagline: string;
  badge?: string;
  monthlyPrice: number;
  annualPrice: number;
  walletLimit: number | null;
  historyDaysLimit: number | null;
  features: PlanFeatureKey[];
  highlights: string[];
  ctaLabel: string;
}

export const MEI_ANNUAL_LIMIT_BRL = 81_000;

export const DEFAULT_SYNCPAY_WEB_URL = 'https://syncpaywebsite00.vercel.app';

export function getWebPricingUrl(): string {
  const configured = typeof SYNCPAY_WEB_URL === 'string' ? SYNCPAY_WEB_URL.trim() : '';
  const base = (configured || DEFAULT_SYNCPAY_WEB_URL).replace(/\/+$/, '');
  return `${base}/#pricing`;
}

export const PLAN_ORDER: PlanTier[] = ['free', 'pro', 'ultra'];

export const PLAN_CONFIG: Record<PlanTier, PlanDefinition> = {
  free: {
    tier: 'free',
    name: 'SyncPay Free',
    shortLabel: 'FREE',
    tagline: 'Essencial para começar a organizar suas finanças com captura automática.',
    monthlyPrice: 0,
    annualPrice: 0,
    walletLimit: 2,
    historyDaysLimit: 90,
    features: ['basic_alerts', 'csv_export'],
    highlights: [
      'Até 2 carteiras / contas ativas',
      'Histórico dos últimos 90 dias',
      'Alertas básicos de limite e parcelas',
      'Exportação de extrato em CSV',
      'Sincronização em tempo real App + Web',
    ],
    ctaLabel: 'Plano Atual / Gratuito',
  },
  pro: {
    tier: 'pro',
    name: 'SyncPay Pro',
    shortLabel: 'PRO',
    tagline: 'Automação completa, previsibilidade de faturas e controle total sem limites.',
    badge: 'Mais Popular',
    monthlyPrice: 14.9,
    annualPrice: 119.0,
    walletLimit: null,
    historyDaysLimit: null,
    features: [
      'basic_alerts',
      'csv_export',
      'unlimited_wallets',
      'unlimited_banks',
      'unlimited_goals',
      'full_history',
      'auto_rules',
      'card_invoices_projection',
      'balance_forecast',
      'advanced_export',
    ],
    highlights: [
      'Carteiras, bancos e metas ilimitados',
      'Histórico financeiro completo sem limite de dias',
      'Regras automáticas de categorização e apelidos',
      'Gestão de faturas e projeção de parcelas futuras',
      'Previsão de saldo e fluxo de caixa',
      'Exportação avançada em PDF e Excel (.xlsx)',
    ],
    ctaLabel: 'Ver Planos na Web',
  },
  ultra: {
    tier: 'ultra',
    name: 'SyncPay Ultra',
    shortLabel: 'ULTRA',
    tagline: 'Tudo do Pro + ferramentas dedicadas para Família, MEI e operações PJ.',
    badge: 'PF + PJ / MEI',
    monthlyPrice: 29.9,
    annualPrice: 249.0,
    walletLimit: null,
    historyDaysLimit: null,
    features: [
      'basic_alerts',
      'csv_export',
      'unlimited_wallets',
      'unlimited_banks',
      'unlimited_goals',
      'full_history',
      'auto_rules',
      'card_invoices_projection',
      'balance_forecast',
      'advanced_export',
      'business_mode',
      'shared_profiles',
      'ofx_csv_import',
      'attachments',
    ],
    highlights: [
      'Tudo incluído no plano SyncPay Pro',
      'Modo PJ / MEI (lançamentos PJ + teto anual R$ 81 mil)',
      'Perfis compartilhados (casal, família ou sócios)',
      'Importação de extratos e faturas OFX / CSV',
      'Anexos de comprovantes e notas fiscais',
      'Prioridade em novos recursos e suporte',
    ],
    ctaLabel: 'Ver Planos na Web',
  },
};

export const FEATURE_LABELS: Record<PlanFeatureKey, { title: string; description: string }> = {
  basic_alerts: {
    title: 'Alertas Básicos',
    description: 'Avisos de parcelas restantes e proximidade de limite.',
  },
  csv_export: {
    title: 'Exportação CSV',
    description: 'Baixe suas movimentações em planilha CSV.',
  },
  unlimited_wallets: {
    title: 'Carteiras & Contas Ilimitadas',
    description: 'Cadastre quantas contas bancárias, cartões e investimentos quiser.',
  },
  unlimited_banks: {
    title: 'Bancos Ilimitados',
    description: 'Monitore todos os seus bancos e carteiras digitais sem limite.',
  },
  unlimited_goals: {
    title: 'Metas Ilimitadas',
    description: 'Crie e personalize tetos de gastos sem restrições.',
  },
  full_history: {
    title: 'Histórico Completo',
    description: 'Consulte e compare transações além dos últimos 90 dias.',
  },
  auto_rules: {
    title: 'Regras Automáticas & Apelidos',
    description: 'Renomeie e categorize estabelecimentos automaticamente.',
  },
  card_invoices_projection: {
    title: 'Gestão de Faturas & Projeção de Parcelas',
    description: 'Visualize faturas futuras e compras parceladas nos próximos meses.',
  },
  balance_forecast: {
    title: 'Previsão de Saldo',
    description: 'Projete seu caixa futuro considerando contas fixas e parcelas.',
  },
  advanced_export: {
    title: 'Exportação PDF & Excel',
    description: 'Relatórios gerenciais prontos em PDF e Excel (.xlsx).',
  },
  business_mode: {
    title: 'Modo PJ / MEI (Teto R$ 81 mil)',
    description: 'Separe movimentações PF × PJ e acompanhe o faturamento anual MEI.',
  },
  shared_profiles: {
    title: 'Perfis Compartilhados',
    description: 'Compartilhe finanças com família, cônjuge ou sócios.',
  },
  ofx_csv_import: {
    title: 'Importação OFX / CSV',
    description: 'Importe extratos bancários completos em poucos segundos.',
  },
  attachments: {
    title: 'Anexos & Comprovantes',
    description: 'Guarde recibos e notas fiscais vinculados às transações.',
  },
};

export function normalizePlanTier(value: unknown): PlanTier {
  if (value === 'pro' || value === 'ultra') {
    return value;
  }
  return 'free';
}

export function normalizePlanSource(value: unknown): PlanSource {
  if (value === 'checkout' || value === 'admin_grant') {
    return value;
  }
  return 'free';
}

export function isPlanExpired(
  planTier: PlanTier,
  planExpiresAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (planTier === 'free' || !planExpiresAt) {
    return false;
  }
  const expiresMs = Date.parse(planExpiresAt);
  if (Number.isNaN(expiresMs)) {
    return false;
  }
  return expiresMs <= now.getTime();
}

export function resolveEffectivePlan(
  planTier: PlanTier,
  planExpiresAt: string | null | undefined,
  now: Date = new Date(),
): PlanTier {
  if (planTier === 'free') {
    return 'free';
  }
  if (isPlanExpired(planTier, planExpiresAt, now)) {
    return 'free';
  }
  return planTier;
}

export function canPlanUseFeature(plan: PlanTier, feature: PlanFeatureKey): boolean {
  return PLAN_CONFIG[plan].features.includes(feature);
}

export function getRequiredPlanForFeature(feature: PlanFeatureKey): PlanTier {
  if (PLAN_CONFIG.free.features.includes(feature)) return 'free';
  if (PLAN_CONFIG.pro.features.includes(feature)) return 'pro';
  return 'ultra';
}

export function getAnnualSavingsPercent(tier: PlanTier): number {
  const def = PLAN_CONFIG[tier];
  if (def.monthlyPrice <= 0 || def.annualPrice <= 0) return 0;
  const fullYear = def.monthlyPrice * 12;
  return Math.max(0, Math.round(((fullYear - def.annualPrice) / fullYear) * 100));
}

export function getPlanBadgeColors(plan: PlanTier): {
  label: string;
  backgroundColor: string;
  borderColor: string;
  textColor: string;
} {
  switch (plan) {
    case 'ultra':
      return {
        label: 'ULTRA',
        backgroundColor: 'rgba(163, 230, 53, 0.16)',
        borderColor: 'rgba(163, 230, 53, 0.6)',
        textColor: '#A3E635',
      };
    case 'pro':
      return {
        label: 'PRO',
        backgroundColor: 'rgba(168, 85, 247, 0.24)',
        borderColor: 'rgba(168, 85, 247, 0.65)',
        textColor: '#d8b4fe',
      };
    default:
      return {
        label: 'FREE',
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
        borderColor: 'rgba(255, 255, 255, 0.18)',
        textColor: '#cbd5e1',
      };
  }
}

export function formatPlanSourceLabel(source: PlanSource): string {
  switch (source) {
    case 'checkout':
      return 'Assinatura Ativa';
    case 'admin_grant':
      return 'Cortesia VIP';
    default:
      return 'Plano Gratuito';
  }
}

export function formatPlanValidity(
  planTier: PlanTier,
  planExpiresAt: string | null | undefined,
  isExpired: boolean,
): string {
  if (planTier === 'free') {
    return 'Sem validade';
  }
  if (!planExpiresAt) {
    return 'Vitalício';
  }
  const date = new Date(planExpiresAt);
  if (Number.isNaN(date.getTime())) {
    return 'Vitalício';
  }
  const formatted = date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return isExpired ? `Expirou em ${formatted}` : `Válido até ${formatted}`;
}
