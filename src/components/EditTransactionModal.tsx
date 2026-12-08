import React, { useState, useEffect } from 'react';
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
  Alert,
  Switch,
} from 'react-native';
import { Colors } from '../theme/colors';
import { Transaction, CategoryId, TransactionType } from '../types/finance';
import { useFinance } from '../context/FinanceContext';
import { useSubscription } from '../context/SubscriptionContext';
import { BANK_CONFIGS } from '../utils/bankColors';
import { UpgradePlanModal } from './UpgradePlanModal';
import {
  splitInstallmentAmounts,
  stripInstallmentSuffix,
} from '../utils/installmentUtils';
import {
  applyDateInputMask,
  formatDateInput,
  formatFriendlyDatePreview,
  parseStrictDateInput,
  shiftDateStringByDays,
} from '../utils/dateInputUtils';

interface EditTransactionModalProps {
  transaction: Transaction | null;
  visible: boolean;
  onClose: () => void;
  onSaved?: (updated: Transaction) => void;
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

function formatDateToInput(timestamp: number): string {
  return formatDateInput(new Date(timestamp));
}

const INSTALLMENT_PRESETS = [2, 3, 4, 5, 6, 10, 12];

export default function EditTransactionModal({
  transaction,
  visible,
  onClose,
  onSaved,
}: EditTransactionModalProps) {
  const {
    updateTransaction,
    deleteTransaction,
    convertTransactionToInstallments,
    deleteInstallmentGroup,
    accounts,
  } = useFinance();
  const { canUse } = useSubscription();
  const canUseBusinessMode = canUse('business_mode');

  const [type, setType] = useState<TransactionType>('EXPENSE');
  const [title, setTitle] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [dateStr, setDateStr] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>('food');
  const [selectedBank, setSelectedBank] = useState<string>('Nubank');
  const [selectedAccountId, setSelectedAccountId] = useState<string | undefined>(undefined);
  const [note, setNote] = useState('');
  const [isBusiness, setIsBusiness] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [convertToInstallments, setConvertToInstallments] = useState(false);
  const [installmentsStr, setInstallmentsStr] = useState('5');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const isExistingInstallment = Boolean(
    transaction?.installmentGroupId &&
      transaction?.installmentTotal &&
      transaction.installmentTotal > 1,
  );

  useEffect(() => {
    if (transaction) {
      setType(transaction.type);
      setTitle(transaction.title);
      setAmountRaw(transaction.amount.toString().replace('.', ','));
      setDateStr(formatDateToInput(transaction.timestamp));
      setSelectedCategory(transaction.category);
      setSelectedBank(transaction.bankName);
      setSelectedAccountId(transaction.accountId || transaction.account_id || undefined);
      setNote(transaction.note || '');
      setIsBusiness(Boolean(transaction.isBusiness));
      setConvertToInstallments(false);
      setInstallmentsStr('5');
      setErrorMsg('');
    }
  }, [transaction]);

  const handleToggleBusiness = (nextValue: boolean) => {
    if (nextValue && !canUseBusinessMode) {
      setIsUpgradeModalOpen(true);
      return;
    }
    setIsBusiness(nextValue);
  };

  if (!transaction) return null;

  const parsedInstCount = Math.min(48, Math.max(2, parseInt(installmentsStr, 10) || 2));
  const numericAmountPreview =
    parseFloat(amountRaw.replace(/\./g, '').replace(',', '.')) ||
    parseFloat(amountRaw.replace(',', '.')) ||
    0;
  const previewAmounts = splitInstallmentAmounts(numericAmountPreview, parsedInstCount);

  const handleQuickDate = (mode: 'TODAY' | 'YESTERDAY') => {
    const now = new Date();
    if (mode === 'YESTERDAY') {
      now.setDate(now.getDate() - 1);
    }
    setDateStr(formatDateToInput(now.getTime()));
  };

  const handleSave = async () => {
    setErrorMsg('');
    const cleanNum = amountRaw.includes(',')
      ? amountRaw.replace(/\./g, '').replace(',', '.')
      : amountRaw;
    const numericAmount = parseFloat(cleanNum) || 0;

    if (numericAmount <= 0) {
      setErrorMsg('Informe um valor válido maior que zero.');
      return;
    }

    if (!title.trim()) {
      setErrorMsg('Informe a descrição ou estabelecimento.');
      return;
    }

    const newTimestamp = parseStrictDateInput(dateStr, transaction.timestamp);
    if (newTimestamp === null) {
      setErrorMsg('Informe uma data válida no formato DD/MM/AAAA.');
      return;
    }

    try {
      setIsSaving(true);
      const d = new Date(newTimestamp);
      const hours = String(d.getHours()).padStart(2, '0');
      const mins = String(d.getMinutes()).padStart(2, '0');
      const timeFormatted = `${hours}:${mins}`;
      const dateFormatted = d.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });

      const updated: Transaction = {
        ...transaction,
        type,
        title: title.trim(),
        amount: numericAmount,
        category: selectedCategory,
        bankName: selectedBank,
        accountId: selectedAccountId,
        account_id: selectedAccountId,
        note: note.trim() || undefined,
        isBusiness,
        timestamp: newTimestamp,
        timeFormatted,
        dateFormatted,
      };

      if (!isExistingInstallment && convertToInstallments) {
        if (parsedInstCount < 2 || parsedInstCount > 48) {
          setErrorMsg('Informe um número de parcelas entre 2 e 48.');
          setIsSaving(false);
          return;
        }
        await convertTransactionToInstallments(
          {
            ...updated,
            title: stripInstallmentSuffix(updated.title) || updated.title,
            paymentMethod: updated.paymentMethod || 'CREDIT',
          },
          parsedInstCount,
          newTimestamp,
        );
        onClose();
        return;
      }

      await updateTransaction(updated);
      onSaved?.(updated);
      onClose();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Erro ao salvar alterações.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = () => {
    if (isExistingInstallment && transaction.installmentGroupId) {
      const groupId = transaction.installmentGroupId;
      const totalInst = transaction.installmentTotal || 2;
      Alert.alert(
        'Excluir Parcela',
        `Esta transação faz parte de um parcelamento (${transaction.installmentNumber || 1}/${totalInst}). Deseja excluir apenas esta parcela ou todas as ${totalInst} parcelas?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Só esta parcela',
            onPress: async () => {
              try {
                await deleteTransaction(transaction.id);
                onClose();
              } catch (err: any) {
                Alert.alert('Erro', 'Não foi possível excluir: ' + err?.message);
              }
            },
          },
          {
            text: `Todas (${totalInst}x)`,
            style: 'destructive',
            onPress: async () => {
              try {
                await deleteInstallmentGroup(groupId);
                onClose();
              } catch (err: any) {
                Alert.alert('Erro', 'Não foi possível excluir o grupo: ' + err?.message);
              }
            },
          },
        ],
      );
      return;
    }

    Alert.alert(
      'Excluir Transação',
      `Tem certeza que deseja excluir "${transaction.title}" no valor de ${transaction.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}? Esta ação realizará o Soft Delete e atualizará o Supabase.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteTransaction(transaction.id);
              onClose();
            } catch (err: any) {
              Alert.alert('Erro', 'Não foi possível excluir a transação: ' + err?.message);
            }
          },
        },
      ],
    );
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
            <Text style={styles.headerLabel}>GESTÃO DE TRANSAÇÃO</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeCircle}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.mainTitle}>Editar Lançamento</Text>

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
            {/* Montante / Valor */}
            <Text style={styles.fieldLabel}>VALOR DA TRANSAÇÃO</Text>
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

            {/* Descrição / Estabelecimento */}
            <Text style={styles.fieldLabel}>DESCRIÇÃO / ESTABELECIMENTO</Text>
            <TextInput
              style={styles.textInput}
              placeholder="Nome do estabelecimento ou identificador..."
              placeholderTextColor={Colors.textMuted}
              value={title}
              onChangeText={setTitle}
            />

            {/* Data da Transação */}
            <View style={styles.dateLabelRow}>
              <Text style={styles.dateFieldLabel}>DATA (DD/MM/AAAA)</Text>
              <View style={styles.quickDateRow}>
                <TouchableOpacity style={styles.quickDateBtn} onPress={() => handleQuickDate('TODAY')}>
                  <Text style={styles.quickDateText}>Hoje</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.quickDateBtn} onPress={() => handleQuickDate('YESTERDAY')}>
                  <Text style={styles.quickDateText}>Ontem</Text>
                </TouchableOpacity>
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
            {formatFriendlyDatePreview(dateStr) ? (
              <Text style={styles.datePreviewText}>📅 {formatFriendlyDatePreview(dateStr)}</Text>
            ) : dateStr.length > 0 ? (
              <Text style={styles.dateInvalidText}>Use o formato válido DD/MM/AAAA</Text>
            ) : null}

            {/* Carteira / Conta (account_id) */}
            {accounts.length > 0 && (
              <>
                <Text style={styles.fieldLabel}>CARTEIRA / CONTA VINCULADA</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalChips}>
                  <TouchableOpacity
                    style={[styles.accountChip, !selectedAccountId && styles.accountChipActive]}
                    onPress={() => setSelectedAccountId(undefined)}>
                    <Text style={[styles.accountChipText, !selectedAccountId && styles.accountChipTextActive]}>
                      Padrão (Sem Conta)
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
                          } else {
                            setSelectedBank(acc.name);
                          }
                        }}>
                        <View style={[styles.accountDot, { backgroundColor: acc.color || Colors.primary }]} />
                        <Text style={[styles.accountChipText, isSelected && styles.accountChipTextActive]}>
                          {acc.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}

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

            {/* Instituição Bancária com Cores da Marca */}
            <Text style={styles.fieldLabel}>INSTITUIÇÃO BANCÁRIA</Text>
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

            {/* Observação */}
            <Text style={styles.fieldLabel}>OBSERVAÇÃO / NOTA</Text>
            <TextInput
              style={[styles.textInput, styles.textArea]}
              placeholder="Adicione ou altere sua anotação..."
              placeholderTextColor={Colors.textMuted}
              multiline
              numberOfLines={3}
              value={note}
              onChangeText={setNote}
            />

            {/* Modo PJ / MEI (SyncPay Ultra) */}
            <TouchableOpacity
              style={[styles.businessCard, isBusiness && styles.businessCardActive]}
              activeOpacity={0.8}
              onPress={() => handleToggleBusiness(!isBusiness)}>
              <View style={styles.installmentHeaderRow}>
                <View style={styles.installmentHeaderText}>
                  <View style={styles.businessTitleRow}>
                    <Text style={styles.businessTitle}>🏢 Lançamento PJ / MEI</Text>
                    {!canUseBusinessMode ? (
                      <View style={styles.ultraTag}>
                        <Text style={styles.ultraTagText}>🔒 ULTRA</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.installmentInfoSub}>
                    {canUseBusinessMode
                      ? 'Marca este lançamento como empresarial (PF × PJ)'
                      : 'Recurso do plano SyncPay Ultra — toque para desbloquear'}
                  </Text>
                </View>
                <Switch
                  value={isBusiness}
                  onValueChange={handleToggleBusiness}
                  trackColor={{ false: '#1c2830', true: Colors.neonSoft }}
                  thumbColor={isBusiness ? Colors.neon : '#4b5b65'}
                />
              </View>
            </TouchableOpacity>

            {/* Parcelamento / Conversão */}
            {isExistingInstallment ? (
              <View style={styles.installmentInfoBox}>
                <Text style={styles.installmentInfoTitle}>
                  Parcela {transaction.installmentNumber}/{transaction.installmentTotal}
                </Text>
                <Text style={styles.installmentInfoSub}>
                  {transaction.installmentTotalAmount
                    ? `Valor total da compra: ${transaction.installmentTotalAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
                    : 'Integrante de compra parcelada mensal'}
                </Text>
              </View>
            ) : (
              <View style={styles.installmentInfoBox}>
                <View style={styles.installmentHeaderRow}>
                  <View style={styles.installmentHeaderText}>
                    <Text style={styles.installmentInfoTitle}>Converter em Compra Parcelada?</Text>
                    <Text style={styles.installmentInfoSub}>
                      Divide o valor em parcelas mensais a partir desta data
                    </Text>
                  </View>
                  <Switch
                    value={convertToInstallments}
                    onValueChange={setConvertToInstallments}
                    trackColor={{ false: '#1c2830', true: Colors.primaryMuted }}
                    thumbColor={convertToInstallments ? Colors.primary : '#4b5b65'}
                  />
                </View>

                {convertToInstallments ? (
                  <View style={styles.convertBody}>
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

                    <View style={styles.convertQtyRow}>
                      <Text style={styles.convertQtyLabel}>Parcelas (2-48):</Text>
                      <TextInput
                        style={styles.convertQtyInput}
                        keyboardType="number-pad"
                        maxLength={2}
                        value={installmentsStr}
                        onChangeText={val => setInstallmentsStr(val.replace(/[^0-9]/g, ''))}
                      />
                    </View>

                    {numericAmountPreview > 0 ? (
                      <Text style={styles.convertPreviewText}>
                        {numericAmountPreview.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} em{' '}
                        {parsedInstCount}x de{' '}
                        {previewAmounts[0].toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        /mês
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            )}

            {/* Botões de Ação: Salvar e Excluir */}
            <TouchableOpacity
              style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}
              activeOpacity={0.85}
              disabled={isSaving}
              onPress={handleSave}>
              <Text style={styles.saveButtonText}>
                {isSaving ? 'SALVANDO...' : 'SALVAR ALTERAÇÕES'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.deleteButton}
              activeOpacity={0.8}
              onPress={handleDelete}>
              <Text style={styles.deleteButtonText}>EXCLUIR TRANSAÇÃO 🗑</Text>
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
    maxHeight: '92%',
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

  /* Switcher Despesa / Receita */
  typeSwitcher: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceCard,
    borderRadius: 12,
    padding: 4,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  typeBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8 },
  typeBtnExpenseActive: { backgroundColor: 'rgba(248, 113, 113, 0.15)' },
  typeBtnIncomeActive: { backgroundColor: 'rgba(52, 211, 153, 0.15)' },
  typeBtnText: { color: Colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  typeBtnTextExpense: { color: Colors.expense, fontWeight: '800' },
  typeBtnTextIncome: { color: Colors.income, fontWeight: '800' },

  errorBanner: {
    backgroundColor: 'rgba(248, 113, 113, 0.15)',
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.3)',
  },
  errorText: { color: Colors.expense, fontSize: 12, fontWeight: '600' },

  scrollBody: { paddingBottom: 30 },
  fieldLabel: { color: Colors.textSecondary, fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginTop: 12, marginBottom: 8 },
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
  textArea: { height: 70, textAlignVertical: 'top', paddingTop: 10 },

  /* Data label and quick buttons */
  dateLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, marginBottom: 6 },
  dateFieldLabel: { color: Colors.textSecondary, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  quickDateRow: { flexDirection: 'row', gap: 6 },
  quickDateBtn: {
    backgroundColor: Colors.surfaceCard,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  quickDateText: { color: Colors.primary, fontSize: 10, fontWeight: '700' },
  dateInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
  datePreviewText: { color: Colors.textSecondary, fontSize: 11, marginTop: 5, fontWeight: '500' },
  dateInvalidText: { color: Colors.expense, fontSize: 11, marginTop: 5, fontWeight: '600' },

  /* Carteira chips */
  horizontalChips: { flexDirection: 'row', marginBottom: 6 },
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
  accountChipActive: { backgroundColor: '#1c2830', borderColor: Colors.primary },
  accountDot: { width: 8, height: 8, borderRadius: 4 },
  accountChipText: { color: Colors.textSecondary, fontSize: 12, fontWeight: '600' },
  accountChipTextActive: { color: Colors.textPrimary, fontWeight: '800' },

  /* Bank chips */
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

  /* Categorias grid */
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
  categoryCardSelected: {
    backgroundColor: '#16232b',
  },
  categoryIndicator: { width: 10, height: 10, borderRadius: 5, marginBottom: 6 },
  categoryCardLabel: { color: Colors.textSecondary, fontSize: 11, fontWeight: '500', textAlign: 'center' },
  categoryCardLabelSelected: { color: Colors.textPrimary, fontWeight: '700' },

  /* Buttons */
  saveButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 20,
  },
  saveButtonDisabled: { opacity: 0.6 },
  saveButtonText: { color: '#ffffff', fontSize: 13, fontWeight: '800', letterSpacing: 0.8 },
  deleteButton: {
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 10,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.3)',
  },
  deleteButtonText: { color: Colors.expense, fontSize: 13, fontWeight: '800', letterSpacing: 0.8 },
  businessCard: {
    marginTop: 14,
    backgroundColor: Colors.brandDeepPurpleCard,
    borderRadius: 12,
    padding: 12,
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
  businessTitle: { color: Colors.textPrimary, fontSize: 13, fontWeight: '700' },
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
  installmentInfoBox: {
    marginTop: 14,
    backgroundColor: Colors.surfaceCard,
    borderRadius: 12,
    padding: 12,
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
  installmentInfoTitle: { color: Colors.primary, fontSize: 13, fontWeight: '700' },
  installmentInfoSub: { color: Colors.textMuted, fontSize: 11, marginTop: 2 },
  convertBody: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.border },
  instChip: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 8,
    marginRight: 8,
  },
  instChipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  instChipText: { color: Colors.textSecondary, fontSize: 12, fontWeight: '700' },
  instChipTextActive: { color: Colors.primary },
  convertQtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  convertQtyLabel: { color: Colors.textSecondary, fontSize: 12, fontWeight: '600' },
  convertQtyInput: {
    width: 70,
    height: 36,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    textAlign: 'center',
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  convertPreviewText: {
    marginTop: 8,
    color: Colors.income,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
});
