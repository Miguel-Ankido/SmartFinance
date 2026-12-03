import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';
import type { MonitoredBank } from '../types/finance';

export const STORAGE_KEY_MONITORED_BANKS = '@smartfinance:monitored_bank_settings';

export const SUPPORTED_BANKS: Omit<MonitoredBank, 'isEnabled'>[] = [
  {
    id: 'nubank',
    name: 'Nubank',
    packageName: 'com.nu.production',
    color: '#820AD1',
  },
  {
    id: 'picpay',
    name: 'PicPay',
    packageName: 'com.picpay',
    aliasPackages: ['com.picpay.business'],
    color: '#11C76F',
  },
  {
    id: 'inter',
    name: 'Banco Inter',
    packageName: 'br.com.intermedium',
    color: '#FF7A00',
  },
  {
    id: 'itau',
    name: 'Itaú',
    packageName: 'com.itau',
    aliasPackages: [
      'com.itau.pers',
      'com.itaucard.activity',
      'com.itau.iti',
      'com.itau.empresas',
    ],
    color: '#EC7000',
  },
  {
    id: 'bb',
    name: 'Banco do Brasil',
    packageName: 'br.com.bb.android',
    aliasPackages: ['br.com.bb.ourocard'],
    color: '#F8D117',
  },
  {
    id: 'santander',
    name: 'Santander',
    packageName: 'br.com.santander.usuario',
    aliasPackages: ['com.santander.app', 'br.com.santander.way'],
    color: '#CC0000',
  },
  {
    id: 'bradesco',
    name: 'Bradesco',
    packageName: 'com.bradesco',
    aliasPackages: ['br.com.bradesco.cartoes', 'br.com.bradesco.next'],
    color: '#CC092F',
  },
  {
    id: 'caixa',
    name: 'Caixa',
    packageName: 'br.com.gabba.Caixa',
    aliasPackages: ['br.com.caixa.tem', 'br.com.caixa.cartoes'],
    color: '#0066B3',
  },
  {
    id: 'c6',
    name: 'C6 Bank',
    packageName: 'com.c6bank.app',
    color: '#242424',
  },
  {
    id: 'mercadopago',
    name: 'Mercado Pago',
    packageName: 'com.mercadopago.wallet',
    color: '#009EE3',
  },
  {
    id: 'pagbank',
    name: 'PagBank',
    packageName: 'br.com.uol.ps.myaccount',
    color: '#00A868',
  },
  {
    id: 'google_wallet',
    name: 'Google Wallet',
    packageName: 'com.google.android.apps.walletnfcrel',
    color: '#4285F4',
  },
  {
    id: 'samsung_wallet',
    name: 'Samsung Wallet',
    packageName: 'com.samsung.android.spay',
    color: '#1428A0',
  },
];

export const ADB_SHELL_BANK: Omit<MonitoredBank, 'isEnabled'> = {
  id: 'shell',
  name: 'Emulador ADB (Shell)',
  packageName: 'com.android.shell',
  color: '#4CAF50',
};

/**
 * Expande todos os pacotes principais e aliases dos bancos habilitados (sem duplicatas).
 */
export function collectActivePackages(banks: MonitoredBank[]): string[] {
  const pkgSet = new Set<string>();
  banks.forEach(bank => {
    if (!bank.isEnabled) {
      return;
    }
    if (bank.packageName) {
      pkgSet.add(bank.packageName);
    }
    bank.aliasPackages?.forEach(alias => {
      if (alias) {
        pkgSet.add(alias);
      }
    });
  });
  return Array.from(pkgSet);
}

/**
 * Retorna a lista completa de bancos disponíveis para o usuário.
 * Se o usuário for administrador, adiciona o item exclusivo "Emulador ADB (Shell)".
 */
export function getAvailableBanks(
  isAdmin = false,
  savedPreferences: Record<string, boolean> = {},
): MonitoredBank[] {
  const baseList: Omit<MonitoredBank, 'isEnabled'>[] = [...SUPPORTED_BANKS];

  if (isAdmin) {
    baseList.push(ADB_SHELL_BANK);
  }

  return baseList.map(bank => ({
    ...bank,
    isEnabled:
      savedPreferences[bank.packageName] !== undefined
        ? savedPreferences[bank.packageName]
        : true,
  }));
}

/**
 * Envia o array de pacotes ativos para o módulo nativo Android (NotificationModule.updateMonitoredPackages).
 */
export async function sendMonitoredPackagesToNative(
  activePackages: string[],
): Promise<boolean> {
  const notificationModule = NativeModules?.NotificationModule;
  if (Platform.OS === 'android' && notificationModule?.updateMonitoredPackages) {
    try {
      await notificationModule.updateMonitoredPackages(activePackages);
      return true;
    } catch (error) {
      console.error('Erro ao atualizar pacotes monitorados no Android:', error);
      return false;
    }
  }
  return false;
}

/**
 * Salva as preferências de bancos monitorados no AsyncStorage e sincroniza com o módulo nativo.
 */
export async function saveAndSyncMonitoredBanks(
  banks: MonitoredBank[],
): Promise<string[]> {
  const preferences: Record<string, boolean> = {};

  banks.forEach(bank => {
    preferences[bank.packageName] = bank.isEnabled;
  });

  const activePackages = collectActivePackages(banks);

  try {
    await AsyncStorage.setItem(
      STORAGE_KEY_MONITORED_BANKS,
      JSON.stringify(preferences),
    );
  } catch (error) {
    console.error('Erro ao salvar preferências de bancos no AsyncStorage:', error);
  }

  await sendMonitoredPackagesToNative(activePackages);
  return activePackages;
}

/**
 * Lê as preferências guardadas localmente (AsyncStorage) e envia imediatamente
 * para o módulo nativo Android desde o carregamento da aplicação.
 */
export async function loadAndSyncMonitoredBanks(
  isAdmin = false,
): Promise<MonitoredBank[]> {
  let savedPreferences: Record<string, boolean> = {};

  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY_MONITORED_BANKS);
    if (raw) {
      savedPreferences = JSON.parse(raw);
    }
  } catch (error) {
    console.error('Erro ao carregar preferências de bancos do AsyncStorage:', error);
  }

  const banks = getAvailableBanks(isAdmin, savedPreferences);
  const activePackages = collectActivePackages(banks);

  await sendMonitoredPackagesToNative(activePackages);
  return banks;
}
