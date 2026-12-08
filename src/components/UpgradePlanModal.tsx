import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSubscription } from '../context/SubscriptionContext';
import {
  PLAN_CONFIG,
  formatPlanSourceLabel,
  formatPlanValidity,
  getAnnualSavingsPercent,
  getWebPricingUrl,
  type BillingCycle,
  type PlanTier,
} from '../lib/plans';
import { Colors } from '../theme/colors';
import { PlanBadge } from './PlanBadge';

export type UpgradeReason =
  | 'wallet_limit'
  | 'history_limit'
  | 'business_mode'
  | 'general';

interface UpgradePlanModalProps {
  visible: boolean;
  reason?: UpgradeReason;
  highlightedPlan?: PlanTier;
  onClose: () => void;
}

const REASON_COPY: Record<UpgradeReason, { eyebrow: string; title: string; subtitle: string }> = {
  wallet_limit: {
    eyebrow: 'LIMITE DO PLANO FREE',
    title: 'Você atingiu o limite de 2 carteiras',
    subtitle:
      'No SyncPay Free é possível cadastrar até 2 contas/carteiras ativas. Faça upgrade para o Pro ou Ultra para ter carteiras, bancos e metas ilimitados.',
  },
  history_limit: {
    eyebrow: 'HISTÓRICO COMPLETO',
    title: 'Visualize além dos últimos 90 dias',
    subtitle:
      'Suas movimentações antigas continuam salvas com segurança. Com o SyncPay Pro ou Ultra, você consulta todo o extrato sem limite de datas.',
  },
  business_mode: {
    eyebrow: 'EXCLUSIVO SYNCPAY ULTRA',
    title: 'Modo PJ / MEI (Teto R$ 81 mil)',
    subtitle:
      'Separe lançamentos pessoais e empresariais (PF × PJ) e acompanhe seu faturamento anual MEI diretamente no app e na web.',
  },
  general: {
    eyebrow: 'PLANOS SYNCPAY',
    title: 'Evolua seu controle financeiro',
    subtitle:
      'Sincronização em tempo real entre Android e Web em todos os planos. Gerencie seu upgrade direto pelo site, sem taxas extras de loja.',
  },
};

function formatPriceBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export const UpgradePlanModal: React.FC<UpgradePlanModalProps> = ({
  visible,
  reason = 'general',
  highlightedPlan,
  onClose,
}) => {
  const { effectivePlan, subscription, isExpired, refreshSubscription } = useSubscription();
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState<string | null>(null);

  const copy = REASON_COPY[reason];
  const recommendedTier: PlanTier =
    highlightedPlan ?? (reason === 'business_mode' ? 'ultra' : 'pro');

  const proPlan = PLAN_CONFIG.pro;
  const ultraPlan = PLAN_CONFIG.ultra;
  const proSavings = getAnnualSavingsPercent('pro');
  const ultraSavings = getAnnualSavingsPercent('ultra');

  const handleOpenWebPricing = async () => {
    const url = getWebPricingUrl();
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        'Não foi possível abrir o navegador',
        `Acesse os planos diretamente no seu navegador:\n${url}`,
      );
    }
  };

  const handleRefreshPlan = async () => {
    setIsRefreshing(true);
    setRefreshMessage(null);
    try {
      await refreshSubscription();
      setRefreshMessage('Status da assinatura sincronizado com o Supabase.');
    } catch {
      setRefreshMessage('Sem conexão no momento. Mantendo o último plano em cache.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const renderPlanCard = (tier: 'pro' | 'ultra') => {
    const plan = tier === 'pro' ? proPlan : ultraPlan;
    const isRecommended = recommendedTier === tier;
    const isCurrent = effectivePlan === tier;
    const savings = tier === 'pro' ? proSavings : ultraSavings;
    const activePrice = billingCycle === 'monthly' ? plan.monthlyPrice : plan.annualPrice;
    const monthlyEquivalent = plan.annualPrice / 12;

    return (
      <View
        key={tier}
        style={[
          styles.planCard,
          isRecommended && styles.planCardHighlighted,
          isCurrent && styles.planCardCurrent,
        ]}>
        <View style={styles.planCardTopRow}>
          <View style={styles.planNameGroup}>
            <Text style={styles.planName}>{plan.name}</Text>
            {plan.badge ? (
              <View
                style={[
                  styles.planChip,
                  tier === 'ultra' ? styles.planChipUltra : styles.planChipPro,
                ]}>
                <Text
                  style={[
                    styles.planChipText,
                    tier === 'ultra' ? styles.planChipTextUltra : styles.planChipTextPro,
                  ]}>
                  {plan.badge}
                </Text>
              </View>
            ) : null}
          </View>
          {isCurrent ? (
            <View style={styles.currentPill}>
              <Text style={styles.currentPillText}>ATUAL</Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.planTagline}>{plan.tagline}</Text>

        <View style={styles.priceRow}>
          <Text style={[styles.priceValue, tier === 'ultra' && styles.priceValueNeon]}>
            {formatPriceBRL(activePrice)}
          </Text>
          <Text style={styles.priceUnit}>
            {billingCycle === 'monthly' ? '/mês' : '/ano'}
          </Text>
        </View>

        {billingCycle === 'annual' ? (
          <Text style={styles.priceSubnote}>
            Equivalente a {formatPriceBRL(monthlyEquivalent)}/mês • Economize {savings}%
          </Text>
        ) : (
          <Text style={styles.priceSubnote}>
            Ou {formatPriceBRL(plan.annualPrice)}/ano (economize {savings}%)
          </Text>
        )}

        <View style={styles.highlightsList}>
          {plan.highlights.map(item => (
            <View key={item} style={styles.highlightRow}>
              <Text style={styles.highlightCheck}>✓</Text>
              <Text style={styles.highlightText}>{item}</Text>
            </View>
          ))}
        </View>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.container}>
          {/* Topo */}
          <View style={styles.topBar}>
            <View style={styles.eyebrowRow}>
              <Text style={styles.eyebrow}>{copy.eyebrow}</Text>
              <PlanBadge plan={effectivePlan} size="sm" />
            </View>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              accessibilityLabel="Fechar modal de planos">
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}>
            <Text style={styles.title}>{copy.title}</Text>
            <Text style={styles.subtitle}>{copy.subtitle}</Text>

            {/* Status da assinatura atual */}
            {subscription ? (
              <View style={styles.statusCard}>
                <Text style={styles.statusText}>
                  Plano atual: <Text style={styles.statusStrong}>{PLAN_CONFIG[effectivePlan].name}</Text>
                  {' • '}
                  {formatPlanSourceLabel(subscription.planSource)}
                  {' • '}
                  {formatPlanValidity(subscription.planTier, subscription.planExpiresAt, isExpired)}
                </Text>
              </View>
            ) : null}

            {/* Seletor Mensal / Anual */}
            <View style={styles.cycleSwitcher}>
              <TouchableOpacity
                style={[styles.cycleBtn, billingCycle === 'monthly' && styles.cycleBtnActive]}
                activeOpacity={0.8}
                onPress={() => setBillingCycle('monthly')}>
                <Text
                  style={[
                    styles.cycleBtnText,
                    billingCycle === 'monthly' && styles.cycleBtnTextActive,
                  ]}>
                  Mensal
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.cycleBtn, billingCycle === 'annual' && styles.cycleBtnActive]}
                activeOpacity={0.8}
                onPress={() => setBillingCycle('annual')}>
                <Text
                  style={[
                    styles.cycleBtnText,
                    billingCycle === 'annual' && styles.cycleBtnTextActive,
                  ]}>
                  Anual
                </Text>
                <View style={styles.savingsTag}>
                  <Text style={styles.savingsTagText}>-{Math.max(proSavings, ultraSavings)}%</Text>
                </View>
              </TouchableOpacity>
            </View>

            {/* Cards Pro e Ultra */}
            {recommendedTier === 'ultra' ? (
              <>
                {renderPlanCard('ultra')}
                {renderPlanCard('pro')}
              </>
            ) : (
              <>
                {renderPlanCard('pro')}
                {renderPlanCard('ultra')}
              </>
            )}

            {/* Resumo rápido do Free */}
            <View style={styles.freeFooterBox}>
              <Text style={styles.freeFooterTitle}>SyncPay Free (Gratuito)</Text>
              <Text style={styles.freeFooterDesc}>
                Até 2 carteiras ativas, histórico dos últimos 90 dias, alertas básicos, captura
                automática de notificações e exportação CSV.
              </Text>
            </View>

            {refreshMessage ? (
              <Text style={styles.refreshFeedback}>{refreshMessage}</Text>
            ) : null}

            {/* CTA Principal: Abre #pricing na Web */}
            <TouchableOpacity
              style={styles.webCtaBtn}
              activeOpacity={0.85}
              onPress={handleOpenWebPricing}>
              <Text style={styles.webCtaBtnText}>VER PLANOS NA WEB ↗</Text>
            </TouchableOpacity>

            {/* Atualização manual */}
            <TouchableOpacity
              style={styles.refreshBtn}
              activeOpacity={0.75}
              disabled={isRefreshing}
              onPress={handleRefreshPlan}>
              {isRefreshing ? (
                <ActivityIndicator size="small" color={Colors.neon} />
              ) : (
                <Text style={styles.refreshBtnText}>Já tem um plano? Sincronizar agora ↻</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 3, 12, 0.86)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: Colors.brandDeepPurpleDark,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    borderColor: Colors.brandDeepPurpleBorder,
    paddingHorizontal: 20,
    paddingTop: 18,
    maxHeight: '92%',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eyebrow: {
    color: Colors.neon,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.brandDeepPurple,
    borderWidth: 1,
    borderColor: Colors.brandDeepPurpleBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: {
    color: '#e2e8f0',
    fontSize: 13,
    fontWeight: '800',
  },
  scrollContent: {
    paddingBottom: 28,
  },
  title: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 28,
  },
  subtitle: {
    color: '#cbd5e1',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
    marginBottom: 14,
  },
  statusCard: {
    backgroundColor: Colors.brandDeepPurple,
    borderWidth: 1,
    borderColor: Colors.brandDeepPurpleBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 14,
  },
  statusText: {
    color: '#cbd5e1',
    fontSize: 11,
    lineHeight: 16,
  },
  statusStrong: {
    color: Colors.neon,
    fontWeight: '800',
  },
  cycleSwitcher: {
    flexDirection: 'row',
    backgroundColor: Colors.brandDeepPurpleCard,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: Colors.brandDeepPurpleBorder,
    marginBottom: 16,
  },
  cycleBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  cycleBtnActive: {
    backgroundColor: Colors.brandDeepPurple,
    borderWidth: 1,
    borderColor: Colors.neonBorder,
  },
  cycleBtnText: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '700',
  },
  cycleBtnTextActive: {
    color: '#ffffff',
    fontWeight: '900',
  },
  savingsTag: {
    backgroundColor: Colors.neonSoft,
    borderColor: Colors.neonBorder,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  savingsTagText: {
    color: Colors.neon,
    fontSize: 10,
    fontWeight: '900',
  },
  planCard: {
    backgroundColor: Colors.brandDeepPurpleCard,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.brandDeepPurpleBorder,
    marginBottom: 12,
  },
  planCardHighlighted: {
    backgroundColor: Colors.brandDeepPurple,
    borderColor: Colors.neonBorder,
    borderWidth: 1.5,
  },
  planCardCurrent: {
    borderColor: Colors.primary,
  },
  planCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  planNameGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    flex: 1,
  },
  planName: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '900',
  },
  planChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  planChipPro: {
    backgroundColor: 'rgba(168, 85, 247, 0.22)',
    borderColor: 'rgba(168, 85, 247, 0.55)',
  },
  planChipUltra: {
    backgroundColor: Colors.neonSoft,
    borderColor: Colors.neonBorder,
  },
  planChipText: {
    fontSize: 10,
    fontWeight: '800',
  },
  planChipTextPro: {
    color: '#d8b4fe',
  },
  planChipTextUltra: {
    color: Colors.neon,
  },
  currentPill: {
    backgroundColor: 'rgba(168, 85, 247, 0.28)',
    borderColor: Colors.primary,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  currentPillText: {
    color: '#f3e8ff',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  planTagline: {
    color: '#cbd5e1',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 12,
    gap: 4,
  },
  priceValue: {
    color: '#ffffff',
    fontSize: 26,
    fontWeight: '900',
  },
  priceValueNeon: {
    color: Colors.neon,
  },
  priceUnit: {
    color: '#94a3b8',
    fontSize: 13,
    fontWeight: '700',
  },
  priceSubnote: {
    color: '#94a3b8',
    fontSize: 11,
    marginTop: 2,
    marginBottom: 12,
  },
  highlightsList: {
    gap: 7,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  highlightCheck: {
    color: Colors.neon,
    fontSize: 12,
    fontWeight: '900',
    marginTop: 1,
  },
  highlightText: {
    flex: 1,
    color: '#e2e8f0',
    fontSize: 12,
    lineHeight: 17,
  },
  freeFooterBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    marginBottom: 14,
  },
  freeFooterTitle: {
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 3,
  },
  freeFooterDesc: {
    color: '#94a3b8',
    fontSize: 11,
    lineHeight: 16,
  },
  refreshFeedback: {
    color: Colors.neon,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 10,
  },
  webCtaBtn: {
    backgroundColor: Colors.neon,
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webCtaBtnText: {
    color: '#0c0714',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  refreshBtn: {
    marginTop: 10,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshBtnText: {
    color: '#cbd5e1',
    fontSize: 12,
    fontWeight: '700',
  },
});
