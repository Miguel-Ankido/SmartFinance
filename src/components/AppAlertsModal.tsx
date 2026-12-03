import React from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { Colors } from '../theme/colors';

interface AppAlertsModalProps {
  visible: boolean;
  onClose: () => void;
  onNavigateScreen?: (screen: 'Extrato' | 'Limites') => void;
  onOpenPreferences?: () => void;
}

export const AppAlertsModal: React.FC<AppAlertsModalProps> = ({
  visible,
  onClose,
  onNavigateScreen,
  onOpenPreferences,
}) => {
  const {
    appAlerts,
    installmentPlans,
    futureInstallmentsTotal,
    notificationPreferences,
    dismissAlert,
    dismissAllAlerts,
    restoreDismissedAlerts,
  } = useFinance();

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.modalCard}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.eyebrow}>MONITORAMENTO INTELIGENTE</Text>
              <Text style={styles.title}>Central de Alertas</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.topActionsRow}>
            {onOpenPreferences ? (
              <TouchableOpacity
                style={styles.prefBtn}
                onPress={() => {
                  onClose();
                  onOpenPreferences();
                }}>
                <Text style={styles.prefBtnText}>⚙ Configurar Alertas</Text>
              </TouchableOpacity>
            ) : null}

            {appAlerts.length > 0 ? (
              <TouchableOpacity style={styles.clearBtn} onPress={() => void dismissAllAlerts()}>
                <Text style={styles.clearBtnText}>Marcar tudo como lido</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.clearBtn}
                onPress={() => void restoreDismissedAlerts()}>
                <Text style={styles.clearBtnText}>Reexibir dispensados</Text>
              </TouchableOpacity>
            )}
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
            {installmentPlans.length > 0 ? (
              <View style={styles.summaryStrip}>
                <Text style={styles.summaryStripText}>
                  {installmentPlans.length}{' '}
                  {installmentPlans.length === 1 ? 'compra parcelada ativa' : 'compras parceladas ativas'}
                  {futureInstallmentsTotal > 0
                    ? ` • ${futureInstallmentsTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} em parcelas futuras`
                    : ''}
                </Text>
              </View>
            ) : null}

            {appAlerts.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>🔔</Text>
                <Text style={styles.emptyTitle}>Nenhum alerta ativo agora</Text>
                <Text style={styles.emptyDesc}>
                  {!notificationPreferences.alert_installments_enabled &&
                  !notificationPreferences.alert_limit_enabled
                    ? 'Os alertas de parcelas e limites estão desligados no menu de Controle de Notificações.'
                    : 'Você está em dia com seus limites e parcelas para esta competência.'}
                </Text>
              </View>
            ) : (
              appAlerts.map(alert => {
                const isDanger = alert.severity === 'danger';
                const isWarning = alert.severity === 'warning';
                return (
                  <View
                    key={alert.id}
                    style={[
                      styles.alertCard,
                      isDanger
                        ? styles.alertDanger
                        : isWarning
                          ? styles.alertWarning
                          : styles.alertInfo,
                    ]}>
                    <View style={styles.alertHeader}>
                      <Text
                        style={[
                          styles.alertBadge,
                          isDanger
                            ? styles.badgeDanger
                            : isWarning
                              ? styles.badgeWarning
                              : styles.badgeInfo,
                        ]}>
                        {alert.kind === 'INSTALLMENT_PROGRESS'
                          ? 'PARCELAMENTO'
                          : alert.kind === 'BUDGET_LIMIT_EXCEEDED'
                            ? 'LIMITE EXCEDIDO'
                            : 'LIMITE PRÓXIMO'}
                      </Text>
                      <TouchableOpacity onPress={() => void dismissAlert(alert.id)}>
                        <Text style={styles.dismissLink}>Dispensar</Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.alertTitle}>{alert.title}</Text>
                    <Text style={styles.alertMessage}>{alert.message}</Text>

                    {alert.targetScreen && onNavigateScreen ? (
                      <TouchableOpacity
                        style={styles.goBtn}
                        onPress={() => {
                          onClose();
                          onNavigateScreen(alert.targetScreen!);
                        }}>
                        <Text style={styles.goBtnText}>
                          Ver em {alert.targetScreen} →
                        </Text>
                      </TouchableOpacity>
                    ) : null}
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
    maxHeight: '88%',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  eyebrow: { color: Colors.textSecondary, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  title: { color: Colors.textPrimary, fontSize: 22, fontWeight: '800', marginTop: 2 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.surfaceCard,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: { color: Colors.textSecondary, fontSize: 14 },
  topActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  prefBtn: {
    backgroundColor: Colors.surfaceCard,
    borderWidth: 1,
    borderColor: Colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  prefBtnText: { color: Colors.primary, fontSize: 11, fontWeight: '800' },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  clearBtnText: { color: Colors.textSecondary, fontSize: 11, fontWeight: '700' },
  scrollBody: { paddingBottom: 30 },
  summaryStrip: {
    backgroundColor: Colors.surfaceCard,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12,
  },
  summaryStripText: { color: Colors.primaryLight, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  emptyCard: {
    backgroundColor: Colors.surfaceCard,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emptyIcon: { fontSize: 32, marginBottom: 8 },
  emptyTitle: { color: Colors.textPrimary, fontSize: 15, fontWeight: '800' },
  emptyDesc: {
    color: Colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  alertCard: {
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  alertInfo: {
    backgroundColor: Colors.surfaceCard,
    borderColor: Colors.primary,
  },
  alertWarning: {
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  alertDanger: {
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    borderColor: 'rgba(248, 113, 113, 0.5)',
  },
  alertHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  alertBadge: { fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  badgeInfo: { color: Colors.primary },
  badgeWarning: { color: '#fbbf24' },
  badgeDanger: { color: Colors.expense },
  dismissLink: { color: Colors.textMuted, fontSize: 11, fontWeight: '700' },
  alertTitle: { color: Colors.textPrimary, fontSize: 14, fontWeight: '800', marginBottom: 4 },
  alertMessage: { color: Colors.textSecondary, fontSize: 12, lineHeight: 17 },
  goBtn: { marginTop: 10, alignSelf: 'flex-start' },
  goBtnText: { color: Colors.primary, fontSize: 11, fontWeight: '800' },
});
