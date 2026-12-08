import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Switch,
} from 'react-native';
import { Colors } from '../theme/colors';
import { CategoryId, TransactionType } from '../types/finance';
import { useFinance } from '../context/FinanceContext';
import { useSubscription } from '../context/SubscriptionContext';
import { BANK_CONFIGS } from '../utils/bankColors';
import { UpgradePlanModal } from './UpgradePlanModal';
import { addMonthsClamped, splitInstallmentAmounts } from '../utils/installmentUtils';
import {
  applyDateInputMask,
  formatDateInput,
  formatFriendlyDatePreview,
  parseStrictDateInput,
  shiftDateStringByDays,
} from '../utils/dateInputUtils';

interface AddTransactionModalProps {
  visible: boolean;
  onClose: () => void;
}

const CATEGORY_OPTIONS: { id: CategoryId; label: string; color: string }[] = [
  { id: 'food', label: 'Alimentação', color: Colors.catFood },
  { id: 'transport', label: 'Transporte', color: Colors.catTransport },
  { id: 'entertainment', label: 'Lazer', color: Colors.catEntertainment },
  { id: 'bills', label: 'Contas Fixas', color: Colors.catBills },
  { id: 'shopping', label: 'Compras', color: Colors.catShopping },
  { id: 'salary', label: 'Salário', color: Colors.catIncome },
  { id: 'others', label: 'Outros', color: Colors.textSecondary },
];

const INSTALLMENT_PRESETS = [2, 3, 4, 5, 6, 10, 12];

export default function AddTransactionModal({ visible, onClose }: AddTransactionModalProps) {
  const { addManualTransaction, accounts } = useFinance();
  const { canUse } = useSubscription();
  const canUseBusinessMode = canUse('business_mode');

  const [type, setType] = useState<TransactionType>('EXPENSE');
  const [title, setTitle] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [dateStr, setDateStr] = useState(() => formatDateInput(new Date()));
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>('food');
  const [selectedBank, setSelectedBank] = useState<string>('Nubank');
  const [selectedAccountId, setSelectedAccountId] = useState<string | undefined>(undefined);
  const [note, setNote] = useState('');
  const [isBusiness, setIsBusiness] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [isInstallment, setIsInstallment] = useState(false);
  const [installmentsStr, setInstallmentsStr] = useState('5');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (visible) {
      setDateStr(formatDateInput(new Date()));
      setErrorMsg('');
    }
  }, [visible]);

  const handleToggleBusiness = (nextValue: boolean) => {
    if (!canUseBusinessMode) {
      setIsUpgradeModalOpen(true);
      return;
    }
    setIsBusiness(nextValue);
  };

  const parsedAmountPreview =
    parseFloat(amountRaw.replace(/\./g, '').replace(',', '.')) ||
    parseFloat(amountRaw.replace(',', '.')) ||
    0;
  const parsedInstCount = Math.min(48, Math.max(2, parseInt(installmentsStr, 10) || 2));
  const installmentAmountsPreview = splitInstallmentAmounts(
    parsedAmountPreview,
    isInstallment ? parsedInstCount : 1,
  );
  const parsedDateTs = parseStrictDateInput(dateStr);
  const friendlyDatePreview = formatFriendlyDatePreview(dateStr);
  const lastInstallmentDatePreview =
    isInstallment && parsedDateTs !== null
      ? formatDateInput(addMonthsClamped(new Date(parsedDateTs), parsedInstCount - 1))
      : null;

  const handleQuickDate = (mode: 'TODAY' | 'YESTERDAY' | 'NEXT_MONTH') => {
    const now = new Date();
    if (mode === 'YESTERDAY') {
      now.setDate(now.getDate() - 1);
      setDateStr(formatDateInput(now));
    } else if (mode === 'NEXT_MONTH') {
      setDateStr(formatDateInput(addMonthsClamped(now, 1)));
    } else {
      setDateStr(formatDateInput(now));
    }
    setErrorMsg('');
  };

  const handleSave = () => {
    setErrorMsg('');
    const cleanNum = amountRaw.includes(',')
      ? amountRaw.replace(/\./g, '').replace(',', '.')
      : amountRaw;
    const parsedAmount = parseFloat(cleanNum) || 0;

    if (parsedAmount <= 0) {
      setErrorMsg('Informe um valor maior que zero.');
      return;
    }

    const selectedTimestamp = parseStrictDateInput(dateStr);
    if (selectedTimestamp === null) {
      setErrorMsg('Informe uma data válida no formato DD/MM/AAAA.');
      return;
    }

    if (isInstallment && (parsedInstCount < 2 || parsedInstCount > 48)) {
      setErrorMsg('Informe um número de parcelas entre 2 e 48.');
      return;
    }

    addManualTransaction({
      title: title.trim(),
      amount: parsedAmount,
      type,
      category: selectedCategory,
      bankName: selectedBank,
      accountId: selectedAccountId,
      paymentMethod: isInstallment ? 'CREDIT' : undefined,
      note: note.trim() || undefined,
      isBusiness: canUseBusinessMode ? isBusiness : false,
      timestamp: selectedTimestamp,
      installmentCount: isInstallment ? parsedInstCount : 1,
      firstInstallmentTimestamp: isInstallment ? selectedTimestamp : undefined,
    });

    // Limpa os campos e fecha
    setTitle('');
    setAmountRaw('');
    setNote('');
    setSelectedAccountId(undefined);
    setIsBusiness(false);
    setIsInstallment(false);
    setInstallmentsStr('5');
    setDateStr(formatDateInput(new Date()));
    onClose();
  };

  return (
    <>
    <Modal
      visible={visible && !isUpgradeModalOpen}
      animationType="slide"
      transparent
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.topBar}>
            <Text style={styles.headerLabel}>NOVO LANÇAMENTO</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeCircle}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.mainTitle}>Registrar Transação</Text>

          {/* Seletor Tipo: Despesa vs Receita */}
          <View style={styles.typeSwitcher}>
            <TouchableOpacity
              style={[styles.typeBtn, type === 'EXPENSE' && styles.typeBtnExpenseActive]}
              onPress={() => setType('EXPENSE')}>
              <Text style={[styles.typeBtnText, type === 'EXPENSE' && styles.typeBtnTextExpense]}>
                ↓ DESPESA
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.typeBtn, type === 'INCOME' && styles.typeBtnIncomeActive]}
              onPress={() => setType('INCOME')}>
              <Text style={[styles.typeBtnText, type === 'INCOME' && styles.typeBtnTextIncome]}>
                ↑ RECEITA
              </Text>
            </TouchableOpacity>
          </View>

          {errorMsg ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>⚠ {errorMsg}</Text>
            </View>
          ) : null}

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
            {/* Valor */}
            <Text style={styles.fieldLabel}>VALOR</Text>
            <View style={styles.amountInputRow}>
              <Text style={[styles.currencyPrefix, type === 'INCOME' && styles.currencyPrefixIncome]}>
                R$
              </Text>
              <TextInput
                style={styles.amountInput}
                placeholder="0,00"
                placeholderTextColor={Colors.textMuted}
                keyboardType="decimal-pad"
                value={amountRaw}
                onChangeText={setAmountRaw}
              />
            </View>

            {/* Descrição */}
            <Text style={styles.fieldLabel}>DESCRIÇÃO / ESTABELECIMENTO</Text>
            <TextInput
              style={styles.textInput}
              placeholder={type === 'EXPENSE' ? 'Ex: Amazon, Uber, Supermercado...' : 'Ex: Salário, Pix...'}
              placeholderTextColor={Colors.textMuted}
              value={title}
              onChangeText={setTitle}
            />

            {/* Data do Lançamento */}
            <View style={styles.dateLabelRow}>
              <Text style={styles.dateFieldLabel}>
                {isInstallment ? 'DATA DA 1ª PARCELA' : 'DATA DO LANÇAMENTO'}
              </Text>
              <View style={styles.quickDateRow}>
                <TouchableOpacity
                  style={styles.quickDateBtn}
                  onPress={() => handleQuickDate('TODAY')}>
                  <Text style={styles.quickDateText}>Hoje</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickDateBtn}
                  onPress={() => handleQuickDate('YESTERDAY')}>
                  <Text style={styles.quickDateText}>Ontem</Text>
                </TouchableOpacity>
                {isInstallment ? (
                  <TouchableOpacity
                    style={styles.quickDateBtn}
                    onPress={() => handleQuickDate('NEXT_MONTH')}>
                    <Text style={styles.quickDateText}>Próx. mês</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
            <View style={styles.dateInputRow}>
              <TouchableOpacity
                style={styles.dateStepBtn}
                accessibilityLabel="Dia anterior"
                onPress={() => setDateStr(prev => shiftDateStringByDays(prev, -1))}>
                <Text style={styles.dateStepText}>◀</Text>
              </TouchableOpacity>
              <TextInput
                style={styles.dateTextInput}
                placeholder="DD/MM/AAAA"
                placeholderTextColor={Colors.textMuted}
                keyboardType="number-pad"
                maxLength={10}
                value={dateStr}
                onChangeText={val => setDateStr(applyDateInputMask(val))}
              />
              <TouchableOpacity
                style={styles.dateStepBtn}
                accessibilityLabel="Próximo dia"
                onPress={() => setDateStr(prev => shiftDateStringByDays(prev, 1))}>
                <Text style={styles.dateStepText}>▶</Text>
              </TouchableOpacity>
            </View>
            {friendlyDatePreview ? (
              <Text style={styles.datePreviewText}>📅 {friendlyDatePreview}</Text>
            ) : dateStr.length > 0 ? (
              <Text style={styles.dateInvalidText}>Use o formato válido DD/MM/AAAA</Text>
            ) : null}

            {/* Seleção de Carteira / Conta (Épico 1) */}
            {accounts.length > 0 ? (
              <>
                <Text style={styles.fieldLabel}>VINCULAR À CARTEIRA / CONTA</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalChips}>
                  <TouchableOpacity
                    style={[styles.accountChip, !selectedAccountId && styles.accountChipActive]}
                    onPress={() => setSelectedAccountId(undefined)}>
                    <Text style={[styles.accountChipText, !selectedAccountId && styles.accountChipTextActive]}>
                      Padrão (Sem Carteira)
                    </Text>
                  </TouchableOpacity>
                  {accounts.map(acc => {
                    const isSelected = selectedAccountId === acc.id;
                    return (
                      <TouchableOpacity
                        key={acc.id}
                        style={[
                          styles.accountChip,
                          isSelected && styles.accountChipActive,
                          isSelected && { borderColor: acc.color || Colors.primary },
                        ]}
                        onPress={() => {
                          setSelectedAccountId(acc.id);
                          if (acc.bank) {
                            setSelectedBank(acc.bank);
                          }
                        }}>
                        <View
                          style={[
                            styles.accountChipDot,
                            { backgroundColor: acc.color || Colors.primary },
                          ]}
                        />
                        <Text style={[styles.accountChipText, isSelected && styles.accountChipTextActive]}>
                          {acc.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            ) : null}

            {/* Instituição / Banco com Cores de Marca */}
            <Text style={styles.fieldLabel}>BANCO OU MÉTODO</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalChips}>
              {BANK_CONFIGS.map(bank => {
                const isSelected = selectedBank === bank.name;
                return (
                  <TouchableOpacity
                    key={bank.name}
                    style={[
                      styles.bankChip,
                      isSelected && {
                        backgroundColor: bank.color,
                        borderColor: bank.color,
                      },
                    ]}
                    onPress={() => setSelectedBank(bank.name)}>
                    <View
                      style={[
                        styles.bankDot,
                        { backgroundColor: bank.color },
                        isSelected && { backgroundColor: bank.textColor },
                      ]}
                    />
                    <Text
                      style={[
                        styles.bankChipText,
                        isSelected && { color: bank.textColor, fontWeight: '800' },
                      ]}>
                      {bank.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Categoria */}
            <Text style={styles.fieldLabel}>CATEGORIA</Text>
            <View style={styles.categoriesGrid}>
              {CATEGORY_OPTIONS.map(cat => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    style={[
                      styles.categoryCard,
                      isSelected && styles.categoryCardSelected,
                      isSelected && { borderColor: cat.color },
                    ]}
                    onPress={() => setSelectedCategory(cat.id)}>
                    <View style={[styles.categoryIndicator, { backgroundColor: cat.color }]} />
                    <Text style={[styles.categoryCardLabel, isSelected && styles.categoryCardLabelSelected]}>
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Observação Opcional */}
            <Text style={styles.fieldLabel}>OBSERVAÇÃO (OPCIONAL)</Text>
            <TextInput
              style={[styles.textInput, styles.textArea]}
              placeholder="Adicione um detalhe sobre este gasto..."
              placeholderTextColor={Colors.textMuted}
              multiline
              numberOfLines={2}
              value={note}
              onChangeText={setNote}
            />

            {/* Modo PJ / MEI (SyncPay Ultra) */}
            <TouchableOpacity
              style={[
                styles.businessCard,
                canUseBusinessMode && isBusiness && styles.businessCardActive,
              ]}
              activeOpacity={0.8}
              onPress={() => handleToggleBusiness(!isBusiness)}>
              <View style={styles.installmentHeaderRow}>
                <View style={styles.installmentHeaderText}>
                  <View style={styles.businessTitleRow}>
                    <Text style={styles.installmentTitle}>🏢 Lançamento PJ / MEI</Text>
                    {!canUseBusinessMode ? (
                      <View style={styles.ultraTag}>
                        <Text style={styles.ultraTagText}>🔒 ULTRA</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.installmentSubtitle}>
                    {canUseBusinessMode
                      ? 'Separa lançamentos empresariais (PF × PJ) e soma no teto MEI'
                      : 'Recurso do plano SyncPay Ultra — toque para conhecer'}
                  </Text>
                </View>
                <Switch
                  value={canUseBusinessMode && isBusiness}
                  onValueChange={handleToggleBusiness}
                  trackColor={{ false: '#1c2830', true: Colors.neonSoft }}
                  thumbColor={canUseBusinessMode && isBusiness ? Colors.neon : '#4b5b65'}
                />
              </View>
            </TouchableOpacity>

            {/* Parcelamento */}
            <View style={styles.installmentCard}>
              <View style={styles.installmentHeaderRow}>
                <View style={styles.installmentHeaderText}>
                  <Text style={styles.installmentTitle}>Compra Parcelada?</Text>
                  <Text style={styles.installmentSubtitle}>
                    Distribui nas competências mensais a partir da data escolhida
                  </Text>
                </View>
                <Switch
                  value={isInstallment}
                  onValueChange={setIsInstallment}
                  trackColor={{ false: '#1c2830', true: Colors.primaryMuted }}
                  thumbColor={isInstallment ? Colors.primary : '#4b5b65'}
                />
              </View>

              {isInstallment ? (
                <View style={styles.installmentBody}>
                  <Text style={styles.subFieldLabel}>NÚMERO DE PARCELAS</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.horizontalChips}>
                    {INSTALLMENT_PRESETS.map(qty => {
                      const active = parsedInstCount === qty && installmentsStr === String(qty);
                      return (
                        <TouchableOpacity
                          key={qty}
                          style={[styles.instChip, active && styles.instChipActive]}
                          onPress={() => setInstallmentsStr(String(qty))}>
                          <Text style={[styles.instChipText, active && styles.instChipTextActive]}>
                            {qty}x
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <View style={styles.instInputsRow}>
                    <View style={styles.instQtyCol}>
                      <Text style={styles.subFieldLabel}>QTD (2-48)</Text>
                      <TextInput
                        style={styles.instInput}
                        keyboardType="number-pad"
                        maxLength={2}
                        value={installmentsStr}
                        onChangeText={val => setInstallmentsStr(val.replace(/[^0-9]/g, ''))}
                      />
                    </View>
                    <View style={styles.instScheduleCol}>
                      <Text style={styles.subFieldLabel}>CRONOGRAMA</Text>
                      <View style={styles.instScheduleBox}>
                        <Text style={styles.instScheduleText} numberOfLines={2}>
                          1ª em {dateStr || '--/--/----'}
                          {lastInstallmentDatePreview ? `\n${parsedInstCount}ª em ${lastInstallmentDatePreview}` : ''}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {parsedAmountPreview > 0 ? (
                    <View style={styles.previewPill}>
                      <Text style={styles.previewPillText}>
                        {parsedAmountPreview.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} em{' '}
                        {parsedInstCount}x de{' '}
                        {installmentAmountsPreview[0].toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}
                        /mês
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            <TouchableOpacity style={styles.saveButton} activeOpacity={0.85} onPress={handleSave}>
              <Text style={styles.saveButtonText}>CONFIRMAR LANÇAMENTO</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>

    <UpgradePlanModal
      visible={isUpgradeModalOpen}
      reason="business_mode"
      highlightedPlan="ultra"
      onClose={() => setIsUpgradeModalOpen(false)}
    />
    </>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 16,
    maxHeight: '90%',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerLabel: { color: Colors.textSecondary, fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  closeCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeText: { color: Colors.textSecondary, fontSize: 14 },
  mainTitle: { color: Colors.textPrimary, fontSize: 22, fontWeight: '800', marginTop: 4, marginBottom: 12 },
  typeSwitcher: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceCard,
    borderRadius: 12,
    padding: 4,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  typeBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8 },
  typeBtnExpenseActive: { backgroundColor: 'rgba(248, 113, 113, 0.2)' },
  typeBtnIncomeActive: { backgroundColor: 'rgba(52, 211, 153, 0.2)' },
  typeBtnText: { color: Colors.textMuted, fontSize: 11, fontWeight: '700' },
  typeBtnTextExpense: { color: Colors.expense, fontWeight: '800' },
  typeBtnTextIncome: { color: Colors.income, fontWeight: '800' },
  errorBanner: {
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
  },
  errorText: { color: Colors.expense, fontSize: 12, fontWeight: '600' },
  scrollBody: { paddingBottom: 30 },
  fieldLabel: { color: Colors.textSecondary, fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginTop: 10, marginBottom: 6 },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceCard,
    borderRadius: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  currencyPrefix: { color: Colors.expense, fontSize: 22, fontWeight: '800', marginRight: 8 },
  currencyPrefixIncome: { color: Colors.income },
  amountInput: { flex: 1, height: 50, color: Colors.textPrimary, fontSize: 22, fontWeight: '800' },
  textInput: {
    backgroundColor: Colors.surfaceCard,
    borderRadius: 12,
    paddingHorizontal: 16,
    height: 46,
    color: Colors.textPrimary,
    borderWidth: 1,
    borderColor: Colors.border,
    fontSize: 13,
  },
  textArea: { height: 60, textAlignVertical: 'top', paddingTop: 8 },
  dateLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 6,
    gap: 8,
  },
  dateFieldLabel: {
    color: Colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  quickDateRow: { flexDirection: 'row', gap: 6 },
  quickDateBtn: {
    backgroundColor: Colors.surfaceCard,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  quickDateText: { color: Colors.primary, fontSize: 10, fontWeight: '700' },
  dateInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateStepBtn: {
    width: 42,
    height: 46,
    borderRadius: 12,
    backgroundColor: Colors.surfaceCard,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dateStepText: { color: Colors.primary, fontSize: 12, fontWeight: '800' },
  dateTextInput: {
    flex: 1,
    backgroundColor: Colors.surfaceCard,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
    color: Colors.textPrimary,
    borderWidth: 1,
    borderColor: Colors.border,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: 0.8,
  },
  datePreviewText: {
    color: Colors.textSecondary,
    fontSize: 11,
    marginTop: 5,
    fontWeight: '500',
  },
  dateInvalidText: {
    color: Colors.expense,
    fontSize: 11,
    marginTop: 5,
    fontWeight: '600',
  },
  horizontalChips: { flexDirection: 'row', marginBottom: 4 },
  bankChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceCard,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    marginRight: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 6,
  },
  bankDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  bankChipText: { color: Colors.textSecondary, fontSize: 12, fontWeight: '600' },
  accountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceCard,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 6,
  },
  accountChipActive: {
    backgroundColor: Colors.surfaceHover,
    borderColor: Colors.primary,
  },
  accountChipDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  accountChipText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  accountChipTextActive: {
    color: Colors.textPrimary,
    fontWeight: '700',
  },
  categoriesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryCard: {
    width: '31%',
    backgroundColor: Colors.surfaceCard,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  categoryCardSelected: { backgroundColor: '#16232b' },
  categoryIndicator: { width: 10, height: 10, borderRadius: 5, marginBottom: 6 },
  categoryCardLabel: { color: Colors.textSecondary, fontSize: 11, fontWeight: '500', textAlign: 'center' },
  categoryCardLabelSelected: { color: Colors.textPrimary, fontWeight: '700' },
  saveButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 18,
  },
  saveButtonText: { color: '#ffffff', fontSize: 13, fontWeight: '800', letterSpacing: 0.8 },
  businessCard: {
    marginTop: 14,
    backgroundColor: Colors.brandDeepPurpleCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.brandDeepPurpleBorder,
  },
  businessCardActive: {
    backgroundColor: Colors.brandDeepPurple,
    borderColor: Colors.neonBorder,
  },
  businessTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  ultraTag: {
    backgroundColor: Colors.neonSoft,
    borderWidth: 1,
    borderColor: Colors.neonBorder,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  ultraTagText: {
    color: Colors.neon,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  installmentCard: {
    marginTop: 14,
    backgroundColor: Colors.surfaceCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  installmentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  installmentHeaderText: { flex: 1 },
  installmentTitle: { color: Colors.textPrimary, fontSize: 13, fontWeight: '700' },
  installmentSubtitle: { color: Colors.textMuted, fontSize: 11, marginTop: 2 },
  installmentBody: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.border },
  subFieldLabel: {
    color: Colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  instChip: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginRight: 8,
  },
  instChipActive: {
    backgroundColor: Colors.primaryMuted,
    borderColor: Colors.primary,
  },
  instChipText: { color: Colors.textSecondary, fontSize: 12, fontWeight: '700' },
  instChipTextActive: { color: Colors.primary },
  instInputsRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  instQtyCol: { width: 84 },
  instScheduleCol: { flex: 1 },
  instScheduleBox: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 40,
    justifyContent: 'center',
    paddingVertical: 6,
  },
  instScheduleText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
  },
  instInput: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 40,
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  previewPill: {
    marginTop: 10,
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  previewPillText: { color: Colors.income, fontSize: 12, fontWeight: '700', textAlign: 'center' },
});
