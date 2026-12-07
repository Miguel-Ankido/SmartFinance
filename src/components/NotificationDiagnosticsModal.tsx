import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import {
  clearNotificationLogs,
  getNotificationLogs,
  openAppSettings,
  openBatteryOptimizationSettings,
  requestNotificationPermission,
  requestPostNotificationsPermission,
  requestServiceRebind,
  simulateBankNotification,
  type NotificationLogEntry,
} from '../services/notificationListener';
import { Colors } from '../theme/colors';

interface NotificationDiagnosticsModalProps {
  visible: boolean;
  onClose: () => void;
}

interface SimulatorPreset {
  id: string;
  label: string;
  packageName: string;
  title: string;
  text: string;
}

const SIMULATOR_PRESETS: SimulatorPreset[] = [
  {
    id: 'nubank-amazon',
    label: 'Nubank Amazon',
    packageName: 'com.nu.production',
    title: 'Compra no crédito aprovada',
    text: 'Compra de R$ 17,90 no crédito aprovada em Amazon para o cartão com final 1234.',
  },
  {
    id: 'nubank-nupay',
    label: 'Nubank NuPay',
    packageName: 'com.nu.production',
    title: 'Compra aprovada',
    text: 'Compra de R$ 53,95 em 1x no crédito sem juros com NuPay aprovada em Uber.',
  },
  {
    id: 'nubank-card',
    label: 'Nubank Mercado',
    packageName: 'com.nu.production',
    title: 'Compra no crédito aprovada',
    text: 'Compra de R$ 45,90 no Supermercado aprovada',
  },
  {
    id: 'nubank-pix',
    label: 'Nubank Pix +',
    packageName: 'com.nu.production',
    title: 'Transferência recebida',
    text: 'Você recebeu um Pix de R$ 150,00 de Ana Silva.',
  },
  {
    id: 'picpay',
    label: 'PicPay',
    packageName: 'com.picpay',
    title: 'PicPay',
    text: 'Você pagou R$ 28,50 para Padaria Central',
  },
  {
    id: 'inter',
    label: 'Inter',
    packageName: 'br.com.intermedium',
    title: 'Banco Inter',
    text: 'Pix realizado com sucesso no valor de R$ 60,00 para Carlos',
  },
  {
    id: 'itau',
    label: 'Itaú',
    packageName: 'com.itau',
    title: 'Itaú',
    text: 'Compra aprovada no crédito de R$ 89,90 em Amazon',
  },
  {
    id: 'santander',
    label: 'Santander',
    packageName: 'com.santander.app',
    title: 'Santander',
    text: 'Pix enviado de R$ 120,00 para Mercado Bom Preço',
  },
  {
    id: 'samsung-wallet',
    label: 'Samsung Wallet',
    packageName: 'com.samsung.android.spay',
    title: 'Cafeteria Express',
    text: 'Compra de R$ 19,50 realizada com sucesso',
  },
];

function getStatusBadgeMeta(status: string): { label: string; color: string; bg: string } {
  switch (status) {
    case 'PARSED_TRANSACTION':
      return { label: 'CONVERTIDA', color: Colors.income, bg: 'rgba(52, 211, 153, 0.16)' };
    case 'QUEUED_FOR_PARSE':
    case 'QUEUED_BACKGROUND':
      return { label: 'NA FILA', color: Colors.primaryLight, bg: 'rgba(168, 85, 247, 0.16)' };
    case 'DB_WRITE_FAILED':
      return { label: 'ERRO SQLITE', color: Colors.expense, bg: 'rgba(248, 113, 113, 0.16)' };
    case 'IGNORED_SECURITY':
      return { label: '2FA / SENHA', color: '#facc15', bg: 'rgba(250, 204, 21, 0.14)' };
    case 'IGNORED_DECLINED':
      return { label: 'RECUSADA', color: '#fb923c', bg: 'rgba(251, 146, 60, 0.14)' };
    case 'IGNORED_PROMO':
      return { label: 'PROMOÇÃO', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.14)' };
    case 'IGNORED_PACKAGE':
    case 'IGNORED_UNSUPPORTED_PACKAGE':
      return { label: 'APP NÃO MONITORADO', color: '#94a3b8', bg: 'rgba(148, 163, 184, 0.14)' };
    case 'PARSE_NO_MATCH':
      return { label: 'FORMATO NÃO RECONHECIDO', color: '#facc15', bg: 'rgba(250, 204, 21, 0.14)' };
    default:
      return { label: status, color: Colors.textSecondary, bg: Colors.surface };
  }
}

export const NotificationDiagnosticsModal: React.FC<NotificationDiagnosticsModalProps> = ({
  visible,
  onClose,
}) => {
  const { user } = useAuth();
  const {
    listenerStatus,
    hasPermission,
    isServiceConnected,
    lastSyncError,
    refreshListenerStatus,
    drainPendingNotifications,
    forceSyncPendingTransactions,
  } = useFinance();

  const [logs, setLogs] = useState<NotificationLogEntry[]>([]);
  const [logFilter, setLogFilter] = useState<'ALL' | 'PARSED' | 'IGNORED'>('ALL');
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  const [simPackage, setSimPackage] = useState(SIMULATOR_PRESETS[0].packageName);
  const [simTitle, setSimTitle] = useState(SIMULATOR_PRESETS[0].title);
  const [simText, setSimText] = useState(SIMULATOR_PRESETS[0].text);
  const [isSimulating, setIsSimulating] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);

  const loadLogsAndStatus = useCallback(async () => {
    setIsLoadingLogs(true);
    try {
      await refreshListenerStatus();
      const entries = await getNotificationLogs(80);
      setLogs(entries);
    } finally {
      setIsLoadingLogs(false);
    }
  }, [refreshListenerStatus]);

  useEffect(() => {
    if (visible) {
      setFeedbackBanner(null);
      void loadLogsAndStatus();
    }
  }, [visible, loadLogsAndStatus]);

  const filteredLogs = useMemo(() => {
    if (logFilter === 'PARSED') {
      return logs.filter(item => item.status === 'PARSED_TRANSACTION');
    }
    if (logFilter === 'IGNORED') {
      return logs.filter(item => item.status !== 'PARSED_TRANSACTION');
    }
    return logs;
  }, [logs, logFilter]);

  const handleSelectPreset = (preset: SimulatorPreset) => {
    setSimPackage(preset.packageName);
    setSimTitle(preset.title);
    setSimText(preset.text);
    setFeedbackBanner(null);
  };

  const handleRebind = async () => {
    await requestServiceRebind();
    setTimeout(() => {
      void loadLogsAndStatus();
    }, 800);
    setFeedbackBanner({
      type: 'info',
      message: 'Reconexão solicitada ao Android. Aguarde 1 segundo e confira o status.',
    });
  };

  const handleForceSync = async () => {
    const drained = await drainPendingNotifications();
    const res = await forceSyncPendingTransactions();
    await loadLogsAndStatus();
    if (res.error) {
      setFeedbackBanner({
        type: 'error',
        message: `Erro ao sincronizar com Supabase: ${res.error}`,
      });
    } else {
      setFeedbackBanner({
        type: 'success',
        message: `Sincronização concluída: ${drained} da fila, ${res.pushed} enviadas à nuvem.`,
      });
    }
  };

  const handleSimulate = async () => {
    if (!simTitle.trim() && !simText.trim()) {
      setFeedbackBanner({
        type: 'error',
        message: 'Preencha ao menos o título ou o texto da notificação.',
      });
      return;
    }
    if (!user?.id) {
      setFeedbackBanner({
        type: 'error',
        message: 'Faça login antes de simular uma notificação.',
      });
      return;
    }

    setIsSimulating(true);
    setFeedbackBanner(null);

    try {
      const simRes = await simulateBankNotification(
        simPackage.trim(),
        simTitle.trim(),
        simText.trim(),
      );
      const createdCount = await drainPendingNotifications();
      const updatedLogs = await getNotificationLogs(80);
      setLogs(updatedLogs);

      const matchedLog = updatedLogs.find(entry => entry.id === simRes.logId);
      if (createdCount > 0 || matchedLog?.status === 'PARSED_TRANSACTION') {
        setFeedbackBanner({
          type: 'success',
          message: `Sucesso! Transação criada e salva (${matchedLog?.parsedSummary || 'ver Extrato/Home'}).`,
        });
      } else {
        setFeedbackBanner({
          type: 'info',
          message: matchedLog?.reason || 'Notificação registrada no log, mas não gerou transação.',
        });
      }
    } catch (err) {
      setFeedbackBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Falha ao simular notificação.',
      });
    } finally {
      setIsSimulating(false);
    }
  };

  const handleClearLogs = async () => {
    await clearNotificationLogs();
    setLogs([]);
  };

  const permGranted = listenerStatus?.permissionGranted ?? hasPermission;
  const connected = listenerStatus?.serviceConnected ?? isServiceConnected;
  const postGranted = listenerStatus?.postNotificationsGranted ?? true;
  const batteryUnrestricted = listenerStatus?.ignoringBatteryOptimizations ?? true;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.modalCard}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.eyebrow}>AUDITORIA ANDROID & PARSERS</Text>
              <Text style={styles.title}>Diagnóstico de Captura</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
            {feedbackBanner ? (
              <View
                style={[
                  styles.feedbackBanner,
                  feedbackBanner.type === 'success'
                    ? styles.feedbackSuccess
                    : feedbackBanner.type === 'error'
                      ? styles.feedbackError
                      : styles.feedbackInfo,
                ]}>
                <Text style={styles.feedbackText}>{feedbackBanner.message}</Text>
              </View>
            ) : null}

            {/* BLOCO 1: STATUS DO SISTEMA */}
            <Text style={styles.sectionTitle}>1. STATUS DO SERVIÇO NO APARELHO</Text>
            <View style={styles.card}>
              <View style={styles.statusItem}>
                <View style={styles.statusTextCol}>
                  <Text style={styles.statusLabel}>Acesso a Notificações</Text>
                  <Text style={[styles.statusState, permGranted ? styles.okText : styles.errText]}>
                    {permGranted ? '● Permitido no Android' : '● Desativado (obrigatório)'}
                  </Text>
                </View>
                <TouchableOpacity style={styles.smallBtn} onPress={requestNotificationPermission}>
                  <Text style={styles.smallBtnText}>Abrir Acesso</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.divider} />

              <View style={styles.statusItem}>
                <View style={styles.statusTextCol}>
                  <Text style={styles.statusLabel}>Serviço em Segundo Plano</Text>
                  <Text style={[styles.statusState, connected ? styles.okText : styles.warnText]}>
                    {connected
                      ? '● Conectado e escutando'
                      : permGranted
                        ? '● Desconectado pelo sistema'
                        : '● Aguardando permissão'}
                  </Text>
                </View>
                <TouchableOpacity style={styles.smallBtn} onPress={handleRebind}>
                  <Text style={styles.smallBtnText}>Reconectar</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.divider} />

              <View style={styles.statusItem}>
                <View style={styles.statusTextCol}>
                  <Text style={styles.statusLabel}>Alertas do SyncPay (API 33+)</Text>
                  <Text style={[styles.statusState, postGranted ? styles.okText : styles.warnText]}>
                    {postGranted ? '● Permitido' : '● Bloqueado'}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.smallBtn}
                  onPress={async () => {
                    await requestPostNotificationsPermission();
                    await loadLogsAndStatus();
                  }}>
                  <Text style={styles.smallBtnText}>Permitir</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.divider} />

              <View style={styles.statusItem}>
                <View style={styles.statusTextCol}>
                  <Text style={styles.statusLabel}>Bateria (Samsung / One UI)</Text>
                  <Text style={[styles.statusState, batteryUnrestricted ? styles.okText : styles.warnText]}>
                    {batteryUnrestricted
                      ? '● Sem restrições'
                      : '● Otimizada (pode pausar captura)'}
                  </Text>
                </View>
                <TouchableOpacity style={styles.smallBtn} onPress={openBatteryOptimizationSettings}>
                  <Text style={styles.smallBtnText}>Bateria</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.samsungTipBox}>
                <Text style={styles.samsungTipTitle}>Dica para Samsung Galaxy S24 / Android 14+</Text>
                <Text style={styles.samsungTipText}>
                  1) Se a chave em Acesso a Notificações estiver cinza: abra{' '}
                  <Text style={styles.boldText}>Info do App</Text> → toque nos{' '}
                  <Text style={styles.boldText}>3 pontinhos (⋮)</Text> no topo direito →{' '}
                  <Text style={styles.boldText}>Permitir configurações restritas</Text>.{'\n'}
                  2) Em <Text style={styles.boldText}>Info do App → Bateria</Text>, selecione{' '}
                  <Text style={styles.boldText}>Sem restrições</Text> e desative o modo de suspensão para o app.
                </Text>
                <TouchableOpacity style={styles.appInfoBtn} onPress={openAppSettings}>
                  <Text style={styles.appInfoBtnText}>ABRIR INFO DO APP</Text>
                </TouchableOpacity>
              </View>

              {listenerStatus ? (
                <View style={styles.telemetryBox}>
                  <Text style={styles.telemetryLine}>
                    Aparelho: {listenerStatus.deviceManufacturer} {listenerStatus.deviceModel} (SDK {listenerStatus.androidSdkInt})
                  </Text>
                  <Text style={styles.telemetryLine}>
                    Pacotes monitorados: {listenerStatus.activePackages.length} • Fila pendente: {listenerStatus.pendingQueueCount}
                  </Text>
                  {lastSyncError ? (
                    <Text style={styles.telemetryError}>Último erro sync: {lastSyncError}</Text>
                  ) : null}
                  <TouchableOpacity style={styles.syncNowBtn} onPress={handleForceSync}>
                    <Text style={styles.syncNowBtnText}>DRENAR FILA E SINCRONIZAR AGORA</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>

            {/* BLOCO 2: SIMULADOR */}
            <Text style={styles.sectionTitle}>2. SIMULAR NOTIFICAÇÃO BANCÁRIA</Text>
            <View style={styles.card}>
              <Text style={styles.helperText}>
                Teste todo o fluxo real (Serviço → Fila SQLite → Parser → Transação → Supabase) sem esperar uma compra real:
              </Text>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.presetsRow}>
                {SIMULATOR_PRESETS.map(preset => {
                  const selected = simPackage === preset.packageName && simTitle === preset.title;
                  return (
                    <TouchableOpacity
                      key={preset.id}
                      style={[styles.presetChip, selected && styles.presetChipActive]}
                      onPress={() => handleSelectPreset(preset)}>
                      <Text style={[styles.presetChipText, selected && styles.presetChipTextActive]}>
                        {preset.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={styles.inputLabel}>Pacote Android (packageName)</Text>
              <TextInput
                style={styles.input}
                value={simPackage}
                onChangeText={setSimPackage}
                autoCapitalize="none"
                placeholder="com.nu.production"
                placeholderTextColor={Colors.textMuted}
              />

              <Text style={styles.inputLabel}>Título da Notificação</Text>
              <TextInput
                style={styles.input}
                value={simTitle}
                onChangeText={setSimTitle}
                placeholder="Ex: Compra no crédito aprovada"
                placeholderTextColor={Colors.textMuted}
              />

              <Text style={styles.inputLabel}>Texto da Notificação</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={simText}
                onChangeText={setSimText}
                multiline
                placeholder="Ex: Compra de R$ 45,90 no Supermercado aprovada"
                placeholderTextColor={Colors.textMuted}
              />

              <TouchableOpacity
                style={[styles.simulateBtn, isSimulating && styles.disabledBtn]}
                disabled={isSimulating}
                onPress={handleSimulate}>
                {isSimulating ? (
                  <ActivityIndicator color="#000000" />
                ) : (
                  <Text style={styles.simulateBtnText}>SIMULAR E TESTAR FLUXO</Text>
                )}
              </TouchableOpacity>
            </View>

            {/* BLOCO 3: LOGS DE NOTIFICAÇÕES */}
            <View style={styles.logsHeaderRow}>
              <Text style={styles.sectionTitle}>3. LOG DAS ÚLTIMAS NOTIFICAÇÕES</Text>
              <View style={styles.logActions}>
                <TouchableOpacity onPress={loadLogsAndStatus} style={styles.tinyBtn}>
                  <Text style={styles.tinyBtnText}>Atualizar</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleClearLogs} style={styles.tinyBtn}>
                  <Text style={styles.tinyBtnText}>Limpar</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.filterRow}>
              {(['ALL', 'PARSED', 'IGNORED'] as const).map(filterKey => (
                <TouchableOpacity
                  key={filterKey}
                  style={[styles.filterChip, logFilter === filterKey && styles.filterChipActive]}
                  onPress={() => setLogFilter(filterKey)}>
                  <Text
                    style={[
                      styles.filterChipText,
                      logFilter === filterKey && styles.filterChipTextActive,
                    ]}>
                    {filterKey === 'ALL'
                      ? `Todas (${logs.length})`
                      : filterKey === 'PARSED'
                        ? 'Aceitas'
                        : 'Ignoradas/Erro'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {isLoadingLogs ? (
              <ActivityIndicator color={Colors.primary} style={{ marginVertical: 20 }} />
            ) : filteredLogs.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  Nenhum evento registrado ainda. Use o simulador acima ou realize uma movimentação bancária no celular.
                </Text>
              </View>
            ) : (
              filteredLogs.map(entry => {
                const badge = getStatusBadgeMeta(entry.status);
                const timeStr = new Date(entry.postTime || Date.now()).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                });
                return (
                  <View key={entry.id} style={styles.logCard}>
                    <View style={styles.logTopRow}>
                      <View style={[styles.logBadge, { backgroundColor: badge.bg }]}>
                        <Text style={[styles.logBadgeText, { color: badge.color }]}>
                          {badge.label}
                        </Text>
                      </View>
                      <Text style={styles.logTime}>{timeStr}</Text>
                    </View>

                    <Text style={styles.logPackage}>
                      {entry.packageName}
                      {entry.resolvedPackageName && entry.resolvedPackageName !== entry.packageName
                        ? ` → ${entry.resolvedPackageName}`
                        : ''}
                    </Text>

                    {entry.title ? <Text style={styles.logTitle}>{entry.title}</Text> : null}
                    {entry.text ? <Text style={styles.logText}>{entry.text}</Text> : null}
                    {entry.parsedSummary ? (
                      <Text style={styles.logSummary}>✓ {entry.parsedSummary}</Text>
                    ) : null}
                    {entry.reason ? <Text style={styles.logReason}>{entry.reason}</Text> : null}
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 18,
    height: '92%',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  eyebrow: {
    color: Colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 21,
    fontWeight: '800',
    marginTop: 2,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.surfaceCard,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: {
    color: Colors.textSecondary,
    fontSize: 14,
  },
  scrollBody: {
    paddingBottom: 36,
  },
  feedbackBanner: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  feedbackSuccess: {
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    borderColor: 'rgba(52, 211, 153, 0.45)',
  },
  feedbackInfo: {
    backgroundColor: 'rgba(168, 85, 247, 0.14)',
    borderColor: 'rgba(168, 85, 247, 0.45)',
  },
  feedbackError: {
    backgroundColor: 'rgba(248, 113, 113, 0.14)',
    borderColor: 'rgba(248, 113, 113, 0.45)',
  },
  feedbackText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  sectionTitle: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 10,
    marginBottom: 8,
  },
  card: {
    backgroundColor: Colors.surfaceCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 14,
  },
  statusItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  statusTextCol: {
    flex: 1,
    paddingRight: 10,
  },
  statusLabel: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  statusState: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  okText: { color: Colors.income },
  warnText: { color: '#facc15' },
  errText: { color: Colors.expense },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 10,
  },
  smallBtn: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  smallBtnText: {
    color: Colors.primary,
    fontSize: 11,
    fontWeight: '800',
  },
  samsungTipBox: {
    marginTop: 12,
    backgroundColor: 'rgba(250, 204, 21, 0.08)',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.25)',
  },
  samsungTipTitle: {
    color: '#facc15',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 4,
  },
  samsungTipText: {
    color: Colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
  boldText: {
    color: Colors.textPrimary,
    fontWeight: '700',
  },
  appInfoBtn: {
    marginTop: 10,
    backgroundColor: 'rgba(250, 204, 21, 0.16)',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  appInfoBtnText: {
    color: '#facc15',
    fontSize: 11,
    fontWeight: '800',
  },
  telemetryBox: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  telemetryLine: {
    color: Colors.textMuted,
    fontSize: 11,
    marginBottom: 3,
  },
  telemetryError: {
    color: Colors.expense,
    fontSize: 11,
    marginTop: 4,
  },
  syncNowBtn: {
    marginTop: 8,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  syncNowBtnText: {
    color: Colors.primaryLight,
    fontSize: 11,
    fontWeight: '800',
  },
  helperText: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 10,
  },
  presetsRow: {
    gap: 8,
    paddingBottom: 10,
  },
  presetChip: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  presetChipActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryMuted,
  },
  presetChipText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  presetChipTextActive: {
    color: Colors.primaryLight,
  },
  inputLabel: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 6,
    marginBottom: 4,
  },
  input: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: Colors.textPrimary,
    fontSize: 13,
  },
  textArea: {
    minHeight: 58,
    textAlignVertical: 'top',
  },
  simulateBtn: {
    marginTop: 12,
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  simulateBtnText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  logsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  logActions: {
    flexDirection: 'row',
    gap: 8,
  },
  tinyBtn: {
    backgroundColor: Colors.surfaceCard,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  tinyBtnText: {
    color: Colors.primaryLight,
    fontSize: 11,
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
    marginTop: 4,
  },
  filterChip: {
    backgroundColor: Colors.surfaceCard,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  filterChipActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryMuted,
  },
  filterChipText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: Colors.primaryLight,
  },
  emptyBox: {
    backgroundColor: Colors.surfaceCard,
    borderRadius: 12,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emptyText: {
    color: Colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  logCard: {
    backgroundColor: Colors.surfaceCard,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 8,
  },
  logTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  logBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  logBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  logTime: {
    color: Colors.textMuted,
    fontSize: 10,
    fontWeight: '600',
  },
  logPackage: {
    color: Colors.primaryLight,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 3,
  },
  logTitle: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  logText: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  logSummary: {
    color: Colors.income,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 5,
  },
  logReason: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: 4,
    fontStyle: 'italic',
  },
});
