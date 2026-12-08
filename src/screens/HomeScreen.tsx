import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../context/SubscriptionContext';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { Colors } from '../theme/colors';
import { Transaction } from '../types/finance';
import { useFinance } from '../context/FinanceContext';
import TransactionDetailModal from '../components/TransactionDetailModal';
import WeeklyOutflowDetailModal from '../components/WeeklyOutflowDetailModal';
import { NotificationPermissionCard } from '../components/NotificationPermissionCard';
import { AppAlertsModal } from '../components/AppAlertsModal';
import { NotificationPreferencesModal } from '../components/NotificationPreferencesModal';
import { PlanBadge } from '../components/PlanBadge';
import { UpgradePlanModal } from '../components/UpgradePlanModal';
import { isImageAvatarUri } from '../utils/profileBudgetUtils';
import { isFutureInstallment } from '../utils/installmentUtils';

const formatCompact = (value: number): string => {
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return value > 0 ? value.toFixed(0) : '';
};

export default function HomeScreen({ navigation }: any) {
  const { user } = useAuth();
  const { effectivePlan } = useSubscription();
  const {
    totalBalance,
    totalIncome,
    totalExpenses,
    futureInstallmentsTotal,
    transactions,
    weeklyData,
    appAlerts,
    unreadAlertsCount,
    dismissAlert,
  } = useFinance();
  const firstName = user?.name ? user.name.split(' ')[0] : 'Usuário';
  const userInitial = user?.name ? user.name.trim().charAt(0).toUpperCase() : 'U';
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [isWeeklyModalOpen, setIsWeeklyModalOpen] = useState(false);
  const [isAlertsModalOpen, setIsAlertsModalOpen] = useState(false);
  const [isPrefsModalOpen, setIsPrefsModalOpen] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [user?.avatarUrl]);

  const showImageAvatar = isImageAvatarUri(user?.avatarUrl) && !avatarLoadError;

  const userIncome = user?.monthlyIncome && user.monthlyIncome > 0 ? user.monthlyIncome : 0;
  const isOverIncome = userIncome > 0 && totalExpenses > userIncome;
  const isNearIncome = userIncome > 0 && !isOverIncome && totalExpenses >= userIncome * 0.85;

  const recent = transactions.filter(t => !isFutureInstallment(t)).slice(0, 4);
  const topAlert = appAlerts[0] || null;
  const totalWeekExpense = weeklyData.reduce((acc, d) => acc + d.amount, 0);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.welcomeRow}>
            <Text style={styles.welcomeLabel}>BEM-VINDO</Text>
            <PlanBadge
              plan={effectivePlan}
              size="sm"
              onPress={() => setIsUpgradeModalOpen(true)}
            />
          </View>
          <Text style={styles.userName} numberOfLines={1}>
            Olá, {firstName}
          </Text>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.bellButton}
            activeOpacity={0.8}
            accessibilityLabel="Abrir Central de Alertas"
            onPress={() => setIsAlertsModalOpen(true)}>
            <Text style={styles.bellIcon}>🔔</Text>
            {unreadAlertsCount > 0 ? (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>
                  {unreadAlertsCount > 9 ? '9+' : unreadAlertsCount}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.avatarButton}
            activeOpacity={0.8}
            accessibilityLabel="Abrir Perfil"
            onPress={() => navigation?.navigate?.('Perfil')}>
            {showImageAvatar ? (
              <Image
                source={{ uri: user!.avatarUrl! }}
                style={styles.avatarImage}
                onError={() => setAvatarLoadError(true)}
              />
            ) : user?.avatarUrl && !isImageAvatarUri(user.avatarUrl) ? (
              <Text style={styles.avatarEmoji}>{user.avatarUrl}</Text>
            ) : (
              <Text style={styles.avatarInitial}>{userInitial}</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      <NotificationPermissionCard />

      {/* Alerta inteligente prioritário (Parcelas restantes ou Limite) */}
      {topAlert ? (
        <View
          style={[
            styles.appAlertBanner,
            topAlert.severity === 'danger'
              ? styles.appAlertDanger
              : topAlert.severity === 'warning'
                ? styles.appAlertWarning
                : styles.appAlertInfo,
          ]}>
          <View style={styles.appAlertTopRow}>
            <Text style={styles.appAlertKind}>
              {topAlert.kind === 'INSTALLMENT_PROGRESS' ? '📅 PARCELAMENTO' : '⚠️ LIMITE DE GASTOS'}
            </Text>
            <View style={styles.appAlertActions}>
              <TouchableOpacity onPress={() => setIsAlertsModalOpen(true)}>
                <Text style={styles.appAlertSeeAll}>
                  Ver alertas ({unreadAlertsCount})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void dismissAlert(topAlert.id)}>
                <Text style={styles.appAlertDismiss}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>
          <Text style={styles.appAlertTitle}>{topAlert.title}</Text>
          <Text style={styles.appAlertDesc}>{topAlert.message}</Text>
        </View>
      ) : null}

      {/* Alerta de Gastos Superiores à Renda */}
      {isOverIncome && (
        <View style={styles.incomeAlertBanner}>
          <View style={styles.incomeAlertHeader}>
            <View style={styles.incomeAlertBadge}>
              <Text style={styles.incomeAlertBadgeText}>🚨 ALERTA DE ORÇAMENTO</Text>
            </View>
            <Text style={styles.incomeAlertDiff}>
              +{(totalExpenses - userIncome).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} acima
            </Text>
          </View>
          <Text style={styles.incomeAlertTitle}>Gastos ultrapassaram sua renda mensal!</Text>
          <Text style={styles.incomeAlertDescription}>
            Suas despesas ({totalExpenses.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}) ultrapassaram a renda cadastrada ({userIncome.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}).
          </Text>
        </View>
      )}

      {/* Alerta Preventivo de 85%+ da Renda */}
      {isNearIncome && (
        <View style={styles.incomeWarningBanner}>
          <View style={styles.incomeAlertHeader}>
            <Text style={styles.incomeWarningTitle}>⚠️ ATENÇÃO AOS GASTOS</Text>
            <Text style={styles.incomeWarningPercent}>
              {Math.round((totalExpenses / userIncome) * 100)}% da renda
            </Text>
          </View>
          <Text style={styles.incomeWarningText}>
            Você já comprometeu a maior parte da sua renda cadastrada ({userIncome.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}).
          </Text>
        </View>
      )}

      <View style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>SALDO TOTAL CONSOLIDADO</Text>
        <Text style={styles.balanceValue} numberOfLines={1} adjustsFontSizeToFit>
          {totalBalance.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
        </Text>

        <View style={styles.metricsRow}>
          <View style={styles.metricCol}>
            <Text style={styles.metricLabel}>↑ RECEITAS</Text>
            <Text style={styles.incomeValue} numberOfLines={1} adjustsFontSizeToFit>
              {totalIncome.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </Text>
          </View>
          <View style={styles.metricCol}>
            <Text style={styles.metricLabel}>↓ DESPESAS</Text>
            <Text style={styles.expenseValue} numberOfLines={1} adjustsFontSizeToFit>
              {totalExpenses.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </Text>
          </View>
        </View>
        {futureInstallmentsTotal > 0 ? (
          <Text style={styles.futureInstallmentsNote}>
            + {futureInstallmentsTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} em parcelas futuras
          </Text>
        ) : null}
      </View>

      {/* Cartão de Saídas Semanais Dinâmico */}
      <TouchableOpacity
        style={styles.chartCard}
        activeOpacity={0.75}
        onPress={() => setIsWeeklyModalOpen(true)}>
        <View style={styles.chartTitleRow}>
          <View>
            <Text style={styles.cardHeaderTitle}>FLUXO DE SAÍDAS SEMANAL</Text>
            {totalWeekExpense > 0 && (
              <Text style={styles.weekTotalText}>
                Total: {totalWeekExpense.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
              </Text>
            )}
          </View>
          <Text style={styles.expandHint}>EXPANDIR ↗</Text>
        </View>

        <View style={styles.chartWrapper}>
          <Svg width="100%" height="100" viewBox="0 0 280 100">
            {weeklyData.map((d, index) => {
              const x = 12 + index * 38;
              const barHeight = d.height;
              const y = 95 - barHeight;
              const barColor = d.isToday ? Colors.primary : d.isPeak ? Colors.primaryDark : '#1b2a32';
              const label = formatCompact(d.amount);
              return (
                <React.Fragment key={d.dayName}>
                  {label !== '' && (
                    <SvgText
                      x={x + 9}
                      y={y - 4}
                      fontSize="9"
                      fill={d.isToday ? Colors.primary : Colors.textSecondary}
                      textAnchor="middle"
                      fontWeight="600">
                      {label}
                    </SvgText>
                  )}
                  <Rect
                    x={x}
                    y={y}
                    width="18"
                    height={barHeight}
                    rx="3"
                    fill={barColor}
                  />
                </React.Fragment>
              );
            })}
          </Svg>
          <View style={styles.daysRow}>
            {weeklyData.map(d => (
              <Text key={d.dayName} style={[styles.dayText, d.isToday && styles.activeDayText, d.isPeak && !d.isToday && styles.peakDayText]}>
                {d.short}
              </Text>
            ))}
          </View>
        </View>
      </TouchableOpacity>

      <View style={styles.transactionsHeader}>
        <Text style={styles.cardHeaderTitle}>ATIVIDADE RECENTE</Text>
        <TouchableOpacity onPress={() => navigation.navigate('Extrato')}>
          <Text style={styles.seeAllText}>VER TUDO</Text>
        </TouchableOpacity>
      </View>

      {recent.map(tx => {
        const txDate = new Date(tx.timestamp);
        const shortDate = Number.isNaN(txDate.getTime())
          ? ''
          : txDate.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
        return (
          <TouchableOpacity
            key={tx.id}
            style={styles.txRow}
            activeOpacity={0.7}
            onPress={() => setSelectedTx(tx)}>
            <View style={styles.txLeft}>
              <View style={styles.categorySquircle}>
                <Text style={styles.categorySymbol}>•</Text>
              </View>
              <View style={styles.txInfo}>
                <View style={styles.txTitleRow}>
                  <Text style={styles.txTitle} numberOfLines={2} ellipsizeMode="tail">
                    {tx.title}
                  </Text>
                  {tx.installmentTotal && tx.installmentTotal > 1 ? (
                    <View style={styles.txInstBadge}>
                      <Text style={styles.txInstBadgeText}>
                        {tx.installmentNumber || 1}/{tx.installmentTotal}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.txTime} numberOfLines={1} ellipsizeMode="tail">
                  {tx.bankName}
                  {shortDate ? ` • ${shortDate}` : ''} • {tx.timeFormatted}
                </Text>
              </View>
            </View>
            <Text
              style={[styles.txAmount, tx.type === 'INCOME' && styles.txAmountIncome]}
              numberOfLines={1}>
              {tx.type === 'INCOME' ? '+ ' : '- '}
              {tx.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </Text>
          </TouchableOpacity>
        );
      })}

      <TransactionDetailModal transaction={selectedTx} onClose={() => setSelectedTx(null)} />
      <WeeklyOutflowDetailModal visible={isWeeklyModalOpen} onClose={() => setIsWeeklyModalOpen(false)} />
      <AppAlertsModal
        visible={isAlertsModalOpen}
        onClose={() => setIsAlertsModalOpen(false)}
        onNavigateScreen={screen => navigation?.navigate?.(screen)}
        onOpenPreferences={() => setIsPrefsModalOpen(true)}
      />
      <NotificationPreferencesModal
        visible={isPrefsModalOpen}
        onClose={() => setIsPrefsModalOpen(false)}
      />
      <UpgradePlanModal
        visible={isUpgradeModalOpen}
        reason="general"
        onClose={() => setIsUpgradeModalOpen(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 20, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    marginTop: 10,
    gap: 10,
  },
  headerLeft: { flex: 1, minWidth: 0 },
  welcomeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  welcomeLabel: { color: Colors.textSecondary, fontSize: 11, fontWeight: '600', letterSpacing: 1 },
  userName: { color: Colors.textPrimary, fontSize: 22, fontWeight: '700', marginTop: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bellButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.surfaceCard,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  bellIcon: { fontSize: 17 },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  bellBadgeText: { color: '#000000', fontSize: 10, fontWeight: '900' },
  appAlertBanner: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    marginBottom: 14,
  },
  appAlertInfo: { backgroundColor: Colors.surfaceCard, borderColor: Colors.primary },
  appAlertWarning: { backgroundColor: 'rgba(245, 158, 11, 0.1)', borderColor: 'rgba(245, 158, 11, 0.45)' },
  appAlertDanger: { backgroundColor: 'rgba(248, 113, 113, 0.12)', borderColor: 'rgba(248, 113, 113, 0.5)' },
  appAlertTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  appAlertKind: { color: Colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  appAlertActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  appAlertSeeAll: { color: Colors.primaryLight, fontSize: 11, fontWeight: '700' },
  appAlertDismiss: { color: Colors.textMuted, fontSize: 13, fontWeight: '800' },
  appAlertTitle: { color: Colors.textPrimary, fontSize: 13, fontWeight: '800', marginBottom: 2 },
  appAlertDesc: { color: Colors.textSecondary, fontSize: 11, lineHeight: 16 },
  futureInstallmentsNote: { color: Colors.textMuted, fontSize: 11, marginTop: 10, fontWeight: '600' },
  txTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  txInstBadge: {
    backgroundColor: Colors.primaryMuted,
    borderWidth: 1,
    borderColor: Colors.primary,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
  },
  txInstBadgeText: { color: Colors.primary, fontSize: 9, fontWeight: '800' },
  avatarButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    borderWidth: 2,
    borderColor: 'rgba(168, 85, 247, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
  },
  avatarEmoji: {
    fontSize: 22,
  },
  avatarInitial: {
    color: '#000000',
    fontSize: 18,
    fontWeight: '900',
  },
  incomeAlertBanner: {
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.45)',
    marginBottom: 16,
  },
  incomeWarningBanner: {
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    marginBottom: 16,
  },
  incomeAlertHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  incomeAlertBadge: {
    backgroundColor: 'rgba(248, 113, 113, 0.25)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  incomeAlertBadgeText: {
    color: Colors.expense,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  incomeAlertDiff: {
    color: Colors.expense,
    fontSize: 12,
    fontWeight: '800',
  },
  incomeAlertTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 4,
  },
  incomeAlertDescription: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  incomeWarningTitle: {
    color: '#f59e0b',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  incomeWarningPercent: {
    color: '#f59e0b',
    fontSize: 12,
    fontWeight: '800',
  },
  incomeWarningText: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  balanceCard: {
    backgroundColor: Colors.surfaceCard,
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 16,
  },
  balanceLabel: { color: Colors.textSecondary, fontSize: 11, fontWeight: '600', letterSpacing: 0.8 },
  balanceValue: { color: Colors.textPrimary, fontSize: 28, fontWeight: '800', marginVertical: 8 },
  metricsRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, marginTop: 6 },
  metricCol: { flex: 1, minWidth: 0 },
  metricLabel: { color: Colors.textSecondary, fontSize: 11, fontWeight: '600', marginBottom: 4 },
  incomeValue: { color: Colors.primary, fontSize: 15, fontWeight: '700' },
  expenseValue: { color: Colors.expense, fontSize: 15, fontWeight: '700' },
  chartCard: {
    backgroundColor: Colors.surfaceCard,
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 20,
  },
  chartTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  cardHeaderTitle: { color: Colors.textSecondary, fontSize: 12, fontWeight: '700', letterSpacing: 0.8 },
  weekTotalText: { color: Colors.expense, fontSize: 13, fontWeight: '700', marginTop: 4 },
  expandHint: { color: Colors.primary, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  chartWrapper: { marginTop: 16 },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12, marginTop: 8 },
  dayText: { color: Colors.textMuted, fontSize: 12, fontWeight: '600' },
  activeDayText: { color: Colors.primary, fontWeight: '800' },
  peakDayText: { color: Colors.primaryLight, fontWeight: '800' },
  transactionsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  seeAllText: { color: Colors.primary, fontSize: 12, fontWeight: '700' },
  txRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.surfaceCard,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  txLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  txInfo: { flex: 1, minWidth: 0 },
  categorySquircle: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Colors.primaryMuted,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  categorySymbol: { color: Colors.primary, fontSize: 18 },
  txTitle: { color: Colors.textPrimary, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  txTime: { color: Colors.textSecondary, fontSize: 11, marginTop: 3 },
  txAmount: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 0,
    textAlign: 'right',
  },
  txAmountIncome: { color: Colors.income },
});
