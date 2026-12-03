import React, { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFinance } from '../context/FinanceContext';
import { notificationBridge } from '../services/notificationBridge';
import { Colors } from '../theme/colors';
import { NotificationDiagnosticsModal } from './NotificationDiagnosticsModal';

export const NotificationPermissionCard: React.FC = () => {
  const { isServiceConnected, refreshListenerStatus } = useFinance();
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);

  const checkStatus = useCallback(async () => {
    const granted = await notificationBridge.checkPermission();
    setHasPermission(granted);
    await refreshListenerStatus?.();
  }, [refreshListenerStatus]);

  useEffect(() => {
    checkStatus();

    const subscription = AppState.addEventListener('change', nextAppState => {
      if (nextAppState === 'active') {
        checkStatus();
      }
    });

    return () => subscription.remove();
  }, [checkStatus]);

  const isDisconnected = hasPermission === true && !isServiceConnected;
  const shouldShowBanner = hasPermission === false || isDisconnected;

  if (!shouldShowBanner) {
    return null;
  }

  return (
    <>
      <View style={styles.container}>
        <View style={styles.textContainer}>
          <Text style={styles.title}>
            {isDisconnected
              ? 'Serviço de captura desconectado'
              : 'Captura automática desativada'}
          </Text>
          <Text style={styles.description}>
            {isDisconnected
              ? 'A permissão está ativa, mas o Android/Samsung pausou o serviço. Reconecte para voltar a capturar compras.'
              : 'Ative o acesso às notificações para sincronizar gastos de Nubank, PicPay, Inter, Itaú e outros.'}
          </Text>
        </View>

        {isDisconnected ? (
          <View style={styles.actionsRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Reconectar serviço"
              style={[styles.button, styles.flexBtn]}
              onPress={async () => {
                await notificationBridge.requestServiceRebind();
                setTimeout(() => {
                  void checkStatus();
                }, 800);
              }}
              activeOpacity={0.8}>
              <Text style={styles.buttonText}>Reconectar serviço</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Abrir diagnóstico"
              style={styles.secondaryBtn}
              onPress={() => setIsDiagnosticsOpen(true)}
              activeOpacity={0.8}>
              <Text style={styles.secondaryBtnText}>Diagnóstico</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Ativar acesso a notificações"
              style={styles.button}
              onPress={notificationBridge.openSettings}
              activeOpacity={0.8}>
              <Text style={styles.buttonText}>Ativar acesso</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.helpLink}
              onPress={() => setIsDiagnosticsOpen(true)}
              activeOpacity={0.7}>
              <Text style={styles.helpLinkText}>
                Ajuda Samsung / Configurações restritas & Diagnóstico
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <NotificationDiagnosticsModal
        visible={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.surfaceCard,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.catShopping,
  },
  textContainer: {
    marginBottom: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#facc15',
    marginBottom: 4,
  },
  description: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  flexBtn: {
    flex: 1,
  },
  button: {
    backgroundColor: '#facc15',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  buttonText: {
    color: Colors.background,
    fontWeight: '700',
    fontSize: 14,
  },
  secondaryBtn: {
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: Colors.textPrimary,
    fontWeight: '700',
    fontSize: 13,
  },
  helpLink: {
    marginTop: 10,
    alignItems: 'center',
  },
  helpLinkText: {
    color: Colors.primaryLight,
    fontSize: 12,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
