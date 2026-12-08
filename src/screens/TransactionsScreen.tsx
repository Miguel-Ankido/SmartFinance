import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Colors } from '../theme/colors';
import { Transaction, TransactionType } from '../types/finance';
import { useFinance } from '../context/FinanceContext';
import { useSubscription } from '../context/SubscriptionContext';
import { MEI_ANNUAL_LIMIT_BRL, type PlanTier } from '../lib/plans';
import EditTransactionModal from '../components/EditTransactionModal';
import AddTransactionModal from '../components/AddTransactionModal';
import { UpgradePlanModal, type UpgradeReason } from '../components/UpgradePlanModal';

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

export default function TransactionsScreen() {
  const { transactions, accounts } = useFinance();
  const { historyDaysLimit, canUse } = useSubscription();
  const canUseBusinessMode = canUse('business_mode');

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [filterMode, setFilterMode] = useState<'MONTH' | 'ALL'>('MONTH');
  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType>('ALL');
  const [businessOnly, setBusinessOnly] = useState(false);

  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [upgradeModal, setUpgradeModal] = useState<{
    open: boolean;
    reason: UpgradeReason;
    highlightedPlan: PlanTier;
  }>({ open: false, reason: 'history_limit', highlightedPlan: 'pro' });

  const openUpgrade = (reason: UpgradeReason, highlightedPlan: PlanTier) => {
    setUpgradeModal({ open: true, reason, highlightedPlan });
  };

  const effectiveBusinessOnly = businessOnly && canUseBusinessMode;

  const currentYear = selectedDate.getFullYear();
  const currentMonthIdx = selectedDate.getMonth();

  const now = new Date();
  const isCurrentMonth = currentYear === now.getFullYear() && currentMonthIdx === now.getMonth();

  const historyCutoffMs = useMemo(() => {
    if (historyDaysLimit === null) return null;
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - historyDaysLimit);
    return cutoff.getTime();
  }, [historyDaysLimit]);

  const hiddenOldCount = useMemo(() => {
    if (historyCutoffMs === null) return 0;
    return transactions.filter(tx => tx.timestamp < historyCutoffMs).length;
  }, [transactions, historyCutoffMs]);

  const isViewingOlderThanFreeLimit = useMemo(() => {
    if (historyCutoffMs === null) return false;
    if (filterMode === 'ALL') return hiddenOldCount > 0;
    const endOfSelectedMonth = new Date(currentYear, currentMonthIdx + 1, 0, 23, 59, 59, 999).getTime();
    return endOfSelectedMonth < historyCutoffMs;
  }, [historyCutoffMs, filterMode, hiddenOldCount, currentYear, currentMonthIdx]);

  // Receita anual PJ para acompanhamento do teto MEI (R$ 81 mil) no plano Ultra
  const annualMeiRevenue = useMemo(() => {
    if (!canUseBusinessMode) return 0;
    const yearNow = new Date().getFullYear();
    return transactions
      .filter(tx => tx.isBusiness && tx.type === 'INCOME' && new Date(tx.timestamp).getFullYear() === yearNow)
      .reduce((acc, tx) => acc + tx.amount, 0);
  }, [transactions, canUseBusinessMode]);

  const meiProgressPct = Math.min(100, Math.round((annualMeiRevenue / MEI_ANNUAL_LIMIT_BRL) * 100));

  // Mapa rápido de contas para exibição
  const accountsMap = useMemo(() => {
    const map = new Map<string, string>();
    accounts.forEach(a => map.set(a.id, a.name));
    return map;
  }, [accounts]);

  // Navegação Temporal
  const handlePrevMonth = () => {
    setSelectedDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
    setFilterMode('MONTH');
  };

  const handleNextMonth = () => {
    setSelectedDate(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
    setFilterMode('MONTH');
  };

  const handleResetCurrentMonth = () => {
    setSelectedDate(new Date());
    setFilterMode('MONTH');
  };

  // Filtragem das transações (com janela de 90 dias no plano Free e filtro PJ/MEI no Ultra)
  const filteredTransactions = useMemo(() => {
    return transactions.filter(tx => {
      if (historyCutoffMs !== null && tx.timestamp < historyCutoffMs) {
        return false;
      }

      const txDate = new Date(tx.timestamp);
      const matchesPeriod =
        filterMode === 'ALL' ||
        (txDate.getFullYear() === currentYear && txDate.getMonth() === currentMonthIdx);

      const matchesType = typeFilter === 'ALL' || tx.type === typeFilter;
      const matchesBusiness = !effectiveBusinessOnly || Boolean(tx.isBusiness);
      return matchesPeriod && matchesType && matchesBusiness;
    });
  }, [
    transactions,
    historyCutoffMs,
    currentYear,
    currentMonthIdx,
    filterMode,
    typeFilter,
    effectiveBusinessOnly,
  ]);

  // Totais do período selecionado
  const periodIncome = useMemo(() => {
    return filteredTransactions
      .filter(t => t.type === 'INCOME')
      .reduce((acc, t) => acc + t.amount, 0);
  }, [filteredTransactions]);

  const periodExpense = useMemo(() => {
    return filteredTransactions
      .filter(t => t.type === 'EXPENSE')
      .reduce((acc, t) => acc + t.amount, 0);
  }, [filteredTransactions]);

  const periodBalance = periodIncome - periodExpense;

  // Agrupamento por data amigável
  const groupedData = useMemo(() => {
    const groups: { [key: string]: Transaction[] } = {};
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    filteredTransactions.forEach(tx => {
      const d = new Date(tx.timestamp);
      let label = '';
      if (d.toDateString() === today.toDateString()) {
        label = 'HOJE';
      } else if (d.toDateString() === yesterday.toDateString()) {
        label = 'ONTEM';
      } else {
        label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).toUpperCase();
      }

      if (!groups[label]) {
        groups[label] = [];
      }
      groups[label].push(tx);
    });

    return groups;
  }, [filteredTransactions]);

  return (
    <View style={styles.mainContainer}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        {/* Cabeçalho */}
        <View style={styles.header}>
          <View>
            <Text style={styles.headerSubtitle}>MOVIMENTAÇÕES</Text>
            <Text style={styles.headerTitle}>Extrato</Text>
          </View>

          <TouchableOpacity
            style={styles.newButton}
            activeOpacity={0.8}
            onPress={() => setIsAddModalOpen(true)}>
            <Text style={styles.newButtonText}>+ NOVO</Text>
          </TouchableOpacity>
        </View>

        {/* Barra de Navegação Temporal (Mês e Ano) */}
        <View style={styles.calendarBar}>
          <TouchableOpacity style={styles.arrowButton} onPress={handlePrevMonth}>
            <Text style={styles.arrowText}>◀</Text>
          </TouchableOpacity>

          <View style={styles.monthDisplayCenter}>
            <Text style={styles.monthYearText}>
              {MONTH_NAMES[currentMonthIdx]} {currentYear}
            </Text>
            {isCurrentMonth ? (
              <View style={styles.currentMonthBadge}>
                <Text style={styles.currentMonthBadgeText}>ATUAL</Text>
              </View>
            ) : (
              <TouchableOpacity onPress={handleResetCurrentMonth}>
                <Text style={styles.returnTodayLink}>Voltar para hoje ↺</Text>
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity style={styles.arrowButton} onPress={handleNextMonth}>
            <Text style={styles.arrowText}>▶</Text>
          </TouchableOpacity>
        </View>

        {/* Resumo Consolidado do Período */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>ENTRADAS</Text>
            <Text style={styles.summaryIncome} numberOfLines={1} adjustsFontSizeToFit>
              + {periodIncome.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>SAÍDAS</Text>
            <Text style={styles.summaryExpense} numberOfLines={1} adjustsFontSizeToFit>
              - {periodExpense.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>BALANÇO</Text>
            <Text
              style={[styles.summaryBalance, periodBalance >= 0 ? styles.balancePos : styles.balanceNeg]}
              numberOfLines={1}
              adjustsFontSizeToFit>
              {periodBalance >= 0 ? '+ ' : '- '}
              {Math.abs(periodBalance).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </Text>
          </View>
        </View>

        {/* Filtros de Tipo e Modo PJ/MEI */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPillsRow}>
          <TouchableOpacity
            style={[styles.pill, typeFilter === 'ALL' && styles.pillActive]}
            onPress={() => setTypeFilter('ALL')}>
            <Text style={[styles.pillText, typeFilter === 'ALL' && styles.pillTextActive]}>
              Todas ({filteredTransactions.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.pill, typeFilter === 'EXPENSE' && styles.pillActive]}
            onPress={() => setTypeFilter('EXPENSE')}>
            <Text style={[styles.pillText, typeFilter === 'EXPENSE' && styles.pillTextActive]}>
              Saídas
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.pill, typeFilter === 'INCOME' && styles.pillActive]}
            onPress={() => setTypeFilter('INCOME')}>
            <Text style={[styles.pillText, typeFilter === 'INCOME' && styles.pillTextActive]}>
              Entradas
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.pill, filterMode === 'ALL' && styles.pillActive]}
            onPress={() => setFilterMode(prev => (prev === 'ALL' ? 'MONTH' : 'ALL'))}>
            <Text style={[styles.pillText, filterMode === 'ALL' && styles.pillTextActive]}>
              {filterMode === 'ALL' ? 'Ver Mês' : 'Ver Todos'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.pill,
              effectiveBusinessOnly && styles.pillBusinessActive,
              !canUseBusinessMode && styles.pillLockedUltra,
            ]}
            onPress={() => {
              if (!canUseBusinessMode) {
                openUpgrade('business_mode', 'ultra');
                return;
              }
              setBusinessOnly(prev => !prev);
            }}>
            <Text
              style={[
                styles.pillText,
                effectiveBusinessOnly && styles.pillBusinessTextActive,
                !canUseBusinessMode && styles.pillLockedUltraText,
              ]}>
              {canUseBusinessMode ? '🏢 PJ / MEI' : '🔒 PJ / MEI • ULTRA'}
            </Text>
          </TouchableOpacity>
        </ScrollView>

        {/* Indicador de Teto MEI no Modo PJ (SyncPay Ultra) */}
        {effectiveBusinessOnly ? (
          <View style={styles.meiBanner}>
            <View style={styles.meiTopRow}>
              <Text style={styles.meiTitle}>🏢 Faturamento PJ / MEI ({now.getFullYear()})</Text>
              <Text style={styles.meiPct}>{meiProgressPct}%</Text>
            </View>
            <View style={styles.meiBarTrack}>
              <View style={[styles.meiBarFill, { width: `${meiProgressPct}%` }]} />
            </View>
            <Text style={styles.meiSub}>
              {annualMeiRevenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} de{' '}
              {MEI_ANNUAL_LIMIT_BRL.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}{' '}
              (teto anual MEI)
            </Text>
          </View>
        ) : null}

        {/* Banner discreto da janela de 90 dias no plano Free */}
        {historyDaysLimit !== null ? (
          <TouchableOpacity
            style={[
              styles.historyBanner,
              isViewingOlderThanFreeLimit && styles.historyBannerHighlight,
            ]}
            activeOpacity={0.82}
            onPress={() => openUpgrade('history_limit', 'pro')}>
            <View style={styles.historyBannerLeft}>
              <Text style={styles.historyBannerTitle}>
                {isViewingOlderThanFreeLimit
                  ? `Histórico além de ${historyDaysLimit} dias bloqueado no Free`
                  : `Plano Free • Exibindo últimos ${historyDaysLimit} dias`}
              </Text>
              <Text style={styles.historyBannerSub}>
                {hiddenOldCount > 0
                  ? `${hiddenOldCount} ${hiddenOldCount === 1 ? 'lançamento antigo salvo' : 'lançamentos antigos salvos'}. Faça upgrade para ver todo o extrato.`
                  : 'Faça upgrade para o Pro ou Ultra e acesse seu histórico completo sem limites.'}
              </Text>
            </View>
            <Text style={styles.historyBannerCta}>UPGRADE</Text>
          </TouchableOpacity>
        ) : null}

        {/* Listagem das Transações */}
        {filteredTransactions.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>{isViewingOlderThanFreeLimit ? '🔒' : '📋'}</Text>
            <Text style={styles.emptyTitle}>
              {isViewingOlderThanFreeLimit
                ? 'Período fora da janela de 90 dias'
                : 'Nenhuma movimentação'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {isViewingOlderThanFreeLimit
                ? `O plano Free exibe apenas os últimos ${historyDaysLimit} dias. Faça upgrade para consultar ${MONTH_NAMES[currentMonthIdx]} de ${currentYear}.`
                : effectiveBusinessOnly
                  ? `Nenhum lançamento PJ/MEI encontrado em ${MONTH_NAMES[currentMonthIdx]} de ${currentYear}.`
                  : `Não encontramos registros em ${MONTH_NAMES[currentMonthIdx]} de ${currentYear}.`}
            </Text>
            {isViewingOlderThanFreeLimit ? (
              <TouchableOpacity
                style={styles.emptyUpgradeBtn}
                activeOpacity={0.85}
                onPress={() => openUpgrade('history_limit', 'pro')}>
                <Text style={styles.emptyUpgradeBtnText}>DESBLOQUEAR HISTÓRICO COMPLETO</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.emptyAddBtn}
                activeOpacity={0.8}
                onPress={() => setIsAddModalOpen(true)}>
                <Text style={styles.emptyAddBtnText}>+ Adicionar Lançamento</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          Object.keys(groupedData).map(dateLabel => (
            <View key={dateLabel} style={styles.dateGroup}>
              <Text style={styles.dateGroupLabel}>{dateLabel}</Text>
              {groupedData[dateLabel].map(tx => {
                const accName = (tx.accountId || tx.account_id) ? accountsMap.get((tx.accountId || tx.account_id)!) : null;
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
                          {tx.isBusiness ? (
                            <View style={styles.pjBadge}>
                              <Text style={styles.pjBadgeText}>PJ</Text>
                            </View>
                          ) : null}
                          {tx.installmentTotal && tx.installmentTotal > 1 ? (
                            <View style={styles.instBadge}>
                              <Text style={styles.instBadgeText}>
                                {tx.installmentNumber || 1}/{tx.installmentTotal}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.txTime} numberOfLines={1} ellipsizeMode="tail">
                          {tx.bankName} {accName ? `• ${accName}` : ''} • {tx.timeFormatted}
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
            </View>
          ))
        )}
      </ScrollView>

      {/* Modal de Edição Direta ao Tocar no Card */}
      <EditTransactionModal
        transaction={selectedTx}
        visible={!!selectedTx}
        onClose={() => setSelectedTx(null)}
      />
      <AddTransactionModal visible={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} />
      <UpgradePlanModal
        visible={upgradeModal.open}
        reason={upgradeModal.reason}
        highlightedPlan={upgradeModal.highlightedPlan}
        onClose={() => setUpgradeModal(prev => ({ ...prev, open: false }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  mainContainer: { flex: 1, backgroundColor: Colors.background },
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 16,
  },
  headerSubtitle: { color: Colors.textSecondary, fontSize: 11, fontWeight: '600', letterSpacing: 1 },
  headerTitle: { color: Colors.textPrimary, fontSize: 24, fontWeight: '700', marginTop: 2 },
  newButton: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
  },
  newButtonText: { color: '#000000', fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  calendarBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.surfaceCard,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12,
  },
  arrowButton: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: Colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  arrowText: { color: Colors.primary, fontSize: 11, fontWeight: '800' },
  monthDisplayCenter: { alignItems: 'center' },
  monthYearText: { color: Colors.textPrimary, fontSize: 16, fontWeight: '800' },
  currentMonthBadge: {
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 4,
  },
  currentMonthBadgeText: { color: Colors.primary, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  returnTodayLink: { color: Colors.primary, fontSize: 11, fontWeight: '600', marginTop: 3 },
  summaryCard: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 14,
  },
  summaryItem: { flex: 1, alignItems: 'center' },
  summaryDivider: { width: 1, backgroundColor: Colors.border },
  summaryLabel: { color: Colors.textMuted, fontSize: 9, fontWeight: '700', letterSpacing: 0.5, marginBottom: 4 },
  summaryIncome: { color: Colors.primary, fontSize: 12, fontWeight: '800' },
  summaryExpense: { color: Colors.expense, fontSize: 12, fontWeight: '800' },
  summaryBalance: { fontSize: 12, fontWeight: '800' },
  balancePos: { color: Colors.primary },
  balanceNeg: { color: Colors.expense },
  filterPillsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
    paddingRight: 8,
  },
  pill: {
    backgroundColor: Colors.surfaceCard,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  pillBusinessActive: {
    backgroundColor: Colors.neon,
    borderColor: Colors.neon,
  },
  pillLockedUltra: {
    backgroundColor: Colors.brandDeepPurple,
    borderColor: Colors.neonBorder,
  },
  pillText: { color: Colors.textSecondary, fontSize: 11, fontWeight: '600' },
  pillTextActive: { color: '#000000', fontWeight: '800' },
  pillBusinessTextActive: { color: '#0c0714', fontWeight: '900' },
  pillLockedUltraText: { color: Colors.neon, fontWeight: '800' },
  meiBanner: {
    backgroundColor: Colors.brandDeepPurple,
    borderWidth: 1,
    borderColor: Colors.neonBorder,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  meiTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  meiTitle: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  meiPct: { color: Colors.neon, fontSize: 12, fontWeight: '900' },
  meiBarTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
    marginBottom: 6,
  },
  meiBarFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: Colors.neon,
  },
  meiSub: { color: '#cbd5e1', fontSize: 11, fontWeight: '600' },
  historyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: Colors.brandDeepPurpleCard,
    borderWidth: 1,
    borderColor: Colors.brandDeepPurpleBorder,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginBottom: 14,
  },
  historyBannerHighlight: {
    backgroundColor: Colors.brandDeepPurple,
    borderColor: Colors.neonBorder,
  },
  historyBannerLeft: { flex: 1, minWidth: 0 },
  historyBannerTitle: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  historyBannerSub: { color: '#cbd5e1', fontSize: 11, marginTop: 2, lineHeight: 15 },
  historyBannerCta: {
    color: '#0c0714',
    backgroundColor: Colors.neon,
    fontSize: 10,
    fontWeight: '900',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    overflow: 'hidden',
  },
  pjBadge: {
    backgroundColor: Colors.neonSoft,
    borderWidth: 1,
    borderColor: Colors.neonBorder,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
  },
  pjBadgeText: { color: Colors.neon, fontSize: 9, fontWeight: '900' },
  emptyUpgradeBtn: {
    backgroundColor: Colors.neon,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
    marginTop: 16,
  },
  emptyUpgradeBtnText: { color: '#0c0714', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  dateGroup: { marginBottom: 16 },
  dateGroupLabel: { color: Colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 0.8, marginBottom: 8 },
  txRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.surfaceCard,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  txLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  txInfo: { flex: 1, minWidth: 0 },
  txTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  instBadge: {
    backgroundColor: Colors.primaryMuted,
    borderWidth: 1,
    borderColor: Colors.primary,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  instBadgeText: { color: Colors.primary, fontSize: 10, fontWeight: '800' },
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
  emptyState: {
    backgroundColor: Colors.surfaceCard,
    padding: 32,
    borderRadius: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 10,
  },
  emptyEmoji: { fontSize: 36, marginBottom: 10 },
  emptyTitle: { color: Colors.textPrimary, fontSize: 16, fontWeight: '800' },
  emptySubtitle: { color: Colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 4, lineHeight: 18 },
  emptyAddBtn: {
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 16,
    borderWidth: 1,
    borderColor: 'rgba(168, 85, 247, 0.3)',
  },
  emptyAddBtnText: { color: Colors.primary, fontSize: 12, fontWeight: '800' },
});
