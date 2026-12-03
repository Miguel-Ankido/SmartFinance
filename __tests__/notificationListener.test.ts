import { createCapturedBankTransaction } from '../src/services/notificationListener';

describe('createCapturedBankTransaction', () => {
  it('returns only the sanitized transaction fields with inferred category', () => {
    const transaction = createCapturedBankTransaction('user-123', {
      packageName: 'com.nu.production',
      title: 'Nubank',
      text: 'Compra de R$ 45,90 no Supermercado aprovada',
      postTime: 1_700_000_000_000,
    });

    expect(transaction).toEqual(
      expect.objectContaining({
        user_id: 'user-123',
        category_id: 'food',
        category: 'food',
        amount: 45.9,
        type: 'EXPENSE',
        payment_method: 'CREDIT',
        merchant: 'Supermercado',
        bankName: 'Nubank',
      }),
    );
    expect(transaction).not.toHaveProperty('text');
    expect(transaction).not.toHaveProperty('title');
  });

  it('preserves PIX and DEBIT payment methods on captured transactions', () => {
    const pixTx = createCapturedBankTransaction('user-123', {
      packageName: 'com.santander.app',
      title: 'Santander',
      text: 'Você recebeu um Pix de R$ 200,00 de Maria',
    });
    expect(pixTx).toEqual(
      expect.objectContaining({
        type: 'INCOME',
        payment_method: 'PIX',
        bankName: 'Santander',
        amount: 200,
      }),
    );

    const debitTx = createCapturedBankTransaction('user-123', {
      packageName: 'com.itau',
      title: 'Itaú',
      text: 'Compra aprovada no débito de R$ 35,50 em Padaria Central',
    });
    expect(debitTx).toEqual(
      expect.objectContaining({
        type: 'EXPENSE',
        payment_method: 'DEBIT',
        bankName: 'Itaú',
        amount: 35.5,
      }),
    );
  });

  it('discards notifications containing security credentials', () => {
    const transaction = createCapturedBankTransaction('user-123', {
      packageName: 'com.nu.production',
      title: 'Codigo de seguranca',
      text: 'Token 123456',
    });

    expect(transaction).toBeNull();
  });
});
