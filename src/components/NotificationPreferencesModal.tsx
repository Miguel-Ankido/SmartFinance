import React from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { Colors } from '../theme/colors';

interface NotificationPreferencesModalProps {
  visible: boolean;
  onClose: () => void;
}

const THRESHOLD_OPTIONS = [70, 75, 80, 85, 90];

export const NotificationPreferencesModal: React.FC<NotificationPreferencesModalProps> = ({
  visible,
  onClose,
}) => {
  const {
    notificationPreferences,
    updateNotificationPreferences,
    isCaptureNotificationEnabled,
    setCaptureNotificationEnabled,
  } = useFinance();

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.modalCard}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.eyebrow}>PREFERÊNCIAS DO SYNCPAY</Text>
              <Text style={styles.title}>Controle de Notificações</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            Ative ou desative individualmente quais alertas inteligentes deseja receber no app e na barra do dispositivo.
          </Text>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
            {/* Toggle 1: Parcelas Restantes */}
            <View style={styles.optionCard}>
              <View style={styles.optionText}>
                <Text style={styles.optionTitle}>Avisos de parcelas restantes</Text>
                <Text style={styles.optionDesc}>
                  Informa quantas parcelas faltam pagar e o valor restante de compras parceladas (ex.: 2/5).
                </Text>
              </View>
              <Switch
                value={notificationPreferences.alert_installments_enabled}
                onValueChange={val =>
                  void updateNotificationPreferences({ alert_installments_enabled: val })
                }
                trackColor={{ false: '#1c2830', true: Colors.primaryMuted }}
                thumbColor={
                  notificationPreferences.alert_installments_enabled ? Colors.primary : '#4b5b65'
                }
              />
            </View>

            {/* Toggle 2: Proximidade de Limite */}
            <View style={styles.optionCardCol}>
              <View style={styles.optionRowInner}>
                <View style={styles.optionText}>
                  <Text style={styles.optionTitle}>Avisos de limite e valor restante</Text>
                  <Text style={styles.optionDesc}>
                    Avisa quando uma categoria ou orçamento mensal atingir o percentual de alerta e mostra quanto falta para o teto.
                  </Text>
                </View>
                <Switch
                  value={notificationPreferences.alert_limit_enabled}
                  onValueChange={val =>
                    void updateNotificationPreferences({ alert_limit_enabled: val })
                  }
                  trackColor={{ false: '#1c2830', true: Colors.primaryMuted }}
                  thumbColor={
                    notificationPreferences.alert_limit_enabled ? Colors.primary : '#4b5b65'
                  }
                />
              </View>

              {notificationPreferences.alert_limit_enabled ? (
                <View style={styles.thresholdSection}>
                  <Text style={styles.thresholdLabel}>
                    GATILHO DO ALERTA DE LIMITE ({notificationPreferences.limit_alert_threshold}%)
                  </Text>
                  <View style={styles.thresholdRow}>
                    {THRESHOLD_OPTIONS.map(pct => {
                      const active = notificationPreferences.limit_alert_threshold === pct;
                      return (
                        <TouchableOpacity
                          key={pct}
                          style={[styles.thresholdChip, active && styles.thresholdChipActive]}
                          onPress={() =>
                            void updateNotificationPreferences({ limit_alert_threshold: pct })
                          }>
                          <Text
                            style={[
                              styles.thresholdChipText,
                              active && styles.thresholdChipTextActive,
                            ]}>
                            {pct}%
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </View>

            {/* Toggle 3: Notificações Locais na Barra do Celular */}
            <View style={styles.optionCard}>
              <View style={styles.optionText}>
                <Text style={styles.optionTitle}>Notificações na barra do celular</Text>
                <Text style={styles.optionDesc}>
                  Dispara alertas nativos do Android para avisos de parcelas e proximidade de limite (requer permissão no Android 13+).
                </Text>
              </View>
              <Switch
                value={notificationPreferences.local_push_enabled}
                onValueChange={val =>
                  void updateNotificationPreferences({ local_push_enabled: val })
                }
                trackColor={{ false: '#1c2830', true: Colors.primaryMuted }}
                thumbColor={
                  notificationPreferences.local_push_enabled ? Colors.primary : '#4b5b65'
                }
              />
            </View>

            {/* Toggle 4: Confirmação de Captura Bancária */}
            <View style={styles.optionCard}>
              <View style={styles.optionText}>
                <Text style={styles.optionTitle}>Confirmação de captura automática</Text>
                <Text style={styles.optionDesc}>
                  Exibe notificação imediata quando o SyncPay registra um gasto capturado de banco.
                </Text>
              </View>
              <Switch
                value={isCaptureNotificationEnabled}
                onValueChange={val => void setCaptureNotificationEnabled(val)}
                trackColor={{ false: '#1c2830', true: Colors.primaryMuted }}
                thumbColor={isCaptureNotificationEnabled ? Colors.primary : '#4b5b65'}
              />
            </View>

            <TouchableOpacity style={styles.doneBtn} onPress={onClose} activeOpacity={0.85}>
              <Text style={styles.doneBtnText}>CONCLUÍDO</Text>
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
    marginBottom: 8,
  },
  eyebrow: { color: Colors.textSecondary, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  title: { color: Colors.textPrimary, fontSize: 21, fontWeight: '800', marginTop: 2 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.surfaceCard,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: { color: Colors.textSecondary, fontSize: 14 },
  subtitle: { color: Colors.textMuted, fontSize: 12, lineHeight: 17, marginBottom: 14 },
  scrollBody: { paddingBottom: 30 },
  optionCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.surfaceCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
    gap: 10,
  },
  optionCardCol: {
    backgroundColor: Colors.surfaceCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
  },
  optionRowInner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  optionText: { flex: 1 },
  optionTitle: { color: Colors.textPrimary, fontSize: 14, fontWeight: '700' },
  optionDesc: { color: Colors.textMuted, fontSize: 11, marginTop: 3, lineHeight: 16 },
  thresholdSection: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  thresholdLabel: {
    color: Colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  thresholdRow: { flexDirection: 'row', gap: 8 },
  thresholdChip: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
  },
  thresholdChipActive: {
    backgroundColor: Colors.primaryMuted,
    borderColor: Colors.primary,
  },
  thresholdChipText: { color: Colors.textSecondary, fontSize: 12, fontWeight: '700' },
  thresholdChipTextActive: { color: Colors.primary },
  doneBtn: {
    marginTop: 12,
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  doneBtnText: { color: '#000000', fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
});
