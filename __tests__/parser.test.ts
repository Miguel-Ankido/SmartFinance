import { parseNotification, parseNotificationDetailed } from '../src/services/parser';

describe('parseNotification', () => {
  it('parses an approved Nubank purchase and infers category', () => {
    expect(
      parseNotification(
        'com.nu.production',
        'Nubank',
        'Compra de R$ 45,90 no Supermercado aprovada',
      ),
    ).toEqual({
      amount: 45.9,
      type: 'EXPENSE',
      paymentMethod: 'CREDIT',
      merchant: 'Supermercado',
      bankName: 'Nubank',
      category: 'food',
    });
  });

  it('parses a PicPay payment', () => {
    expect(
      parseNotification(
        'com.picpay',
        'PicPay',
        'Voc\u00ea pagou R$ 25,00 para Padaria Central',
      ),
    ).toMatchObject({
      amount: 25,
      type: 'EXPENSE',
      paymentMethod: 'PIX',
      merchant: 'Padaria Central',
      bankName: 'PicPay',
      category: 'food',
    });
  });

  it('parses an incoming PicPay transfer (te pagou)', () => {
    expect(
      parseNotification(
        'com.picpay',
        'PicPay',
        'Joao te pagou R$ 35,00',
      ),
    ).toMatchObject({
      amount: 35,
      type: 'INCOME',
      paymentMethod: 'PIX',
      merchant: 'Joao',
      bankName: 'PicPay',
    });
  });

  it('parses an incoming PicPay transfer sent via shell/emulator', () => {
    expect(
      parseNotification(
        'com.android.shell',
        'PicPay',
        'Joao te pagou R$ 35,00',
      ),
    ).toMatchObject({
      amount: 35,
      type: 'INCOME',
      paymentMethod: 'PIX',
      merchant: 'Joao',
      bankName: 'PicPay',
    });
  });

  it('parses a Banco Inter Pix transfer', () => {
    expect(
      parseNotification(
        'br.com.intermedium',
        'Banco Inter',
        'Pix realizado com sucesso no valor de R$ 30,00 para Carlos',
      ),
    ).toMatchObject({
      amount: 30,
      type: 'EXPENSE',
      paymentMethod: 'PIX',
      merchant: 'Carlos',
      bankName: 'Banco Inter',
      category: 'others',
    });
  });

  it('parses an incoming Banco Inter Pix transfer', () => {
    expect(
      parseNotification(
        'br.com.intermedium',
        'Banco Inter',
        'Você recebeu um Pix no valor de R$ 150,00 de Ana Silva',
      ),
    ).toMatchObject({
      amount: 150,
      type: 'INCOME',
      paymentMethod: 'PIX',
      merchant: 'Ana Silva',
      bankName: 'Banco Inter',
      category: 'salary',
    });
  });

  it('discards notifications containing security codes or tokens', () => {
    expect(
      parseNotification(
        'com.nu.production',
        'C\u00f3digo de seguran\u00e7a',
        'Use o token 123456 para confirmar.',
      ),
    ).toBeNull();
  });

  describe('Promotional, Marketing & Non-Transaction notifications filtering', () => {
    it('discards PicPay cashback and promotion notifications', () => {
      expect(
        parseNotification(
          'com.picpay',
          'PicPay',
          'Você ganhou R$ 10,00 de cashback! Aproveite no PicPay Shop.',
        ),
      ).toBeNull();

      expect(
        parseNotification(
          'com.picpay',
          'Promoção Imperdível',
          'Ganhe até R$ 20 de volta comprando hoje!',
        ),
      ).toBeNull();
    });

    it('discards loan and pre-approved limit offers', () => {
      expect(
        parseNotification(
          'com.nu.production',
          'Nubank',
          'Empréstimo pré-aprovado de R$ 5.000,00 liberado para você. Aproveite!',
        ),
      ).toBeNull();

      expect(
        parseNotification(
          'br.com.intermedium',
          'Banco Inter',
          'Você tem limite extra pré-aprovado no cartão de crédito.',
        ),
      ).toBeNull();
    });

    it('discards invoice statements (fatura fechada)', () => {
      expect(
        parseNotification(
          'com.nu.production',
          'Nubank',
          'Sua fatura fechou no valor de R$ 1.250,00. Pague até o vencimento.',
        ),
      ).toBeNull();

      expect(
        parseNotification(
          'com.picpay',
          'PicPay Card',
          'A sua fatura do cartão fechou. Confira o boleto no app.',
        ),
      ).toBeNull();
    });

    it('discards coupons, discounts, and rewards campaigns', () => {
      expect(
        parseNotification(
          'com.picpay',
          'Cupom de desconto',
          'Use o cupom PIC10 e ganhe 10% de desconto na sua próxima compra.',
        ),
      ).toBeNull();

      expect(
        parseNotification(
          'br.com.intermedium',
          'Inter Shop',
          'Ofertas especiais de até 50% off com cashback direto na conta!',
        ),
      ).toBeNull();

      expect(
        parseNotification(
          'com.nu.production',
          'Nubank',
          'Indique um amigo e concorra a prêmios exclusivos neste mês.',
        ),
      ).toBeNull();
    });
  });

  describe('Real-world bank variations, new banks, NFC wallets & declined filtering', () => {
    it('parses modern Nubank notifications with aprovada in title, "Você transferiu", and unnamed incoming Pix', () => {
      expect(
        parseNotification(
          'com.nu.production',
          'Compra no crédito aprovada',
          'Compra de R$ 128,40 em AMAZON BR final 4321.',
        ),
      ).toMatchObject({
        amount: 128.4,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'AMAZON BR',
        bankName: 'Nubank',
        category: 'shopping',
      });

      expect(
        parseNotification(
          'com.nu.production',
          'Transferência enviada',
          'Você transferiu R$ 210,00 para João Pedro.',
        ),
      ).toMatchObject({
        amount: 210,
        type: 'EXPENSE',
        paymentMethod: 'PIX',
        merchant: 'João Pedro',
        bankName: 'Nubank',
      });

      expect(
        parseNotification(
          'com.nu.production',
          'Transferência recebida',
          'Você recebeu um Pix de R$ 350,00',
        ),
      ).toMatchObject({
        amount: 350,
        type: 'INCOME',
        paymentMethod: 'PIX',
        bankName: 'Nubank',
        category: 'salary',
      });
    });

    it('parses Itaú, Banco do Brasil, Santander (new packages), Bradesco, Caixa, C6, Mercado Pago and PagBank', () => {
      expect(
        parseNotification(
          'com.itau',
          'Itaú',
          'Compra aprovada no crédito de R$ 89,90 em Uber Trip',
        ),
      ).toMatchObject({
        amount: 89.9,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Uber Trip',
        bankName: 'Itaú',
        category: 'transport',
      });

      expect(
        parseNotification(
          'br.com.bb.android',
          'BB',
          'Compra no débito de R$ 32,00 em Padaria Pão Quente',
        ),
      ).toMatchObject({
        amount: 32,
        type: 'EXPENSE',
        paymentMethod: 'DEBIT',
        bankName: 'Banco do Brasil',
        category: 'food',
      });

      expect(
        parseNotification(
          'com.santander.app',
          'Santander',
          'Pix enviado no valor de R$ 140,00 para Maria Souza',
        ),
      ).toMatchObject({
        amount: 140,
        type: 'EXPENSE',
        paymentMethod: 'PIX',
        merchant: 'Maria Souza',
        bankName: 'Santander',
      });

      expect(
        parseNotification(
          'br.com.santander.way',
          'Santander Way',
          'Compra aprovada no crédito de R$ 200,00 em Drogasil',
        ),
      ).toMatchObject({
        amount: 200,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        bankName: 'Santander',
        category: 'shopping',
      });

      expect(
        parseNotification(
          'com.bradesco',
          'Bradesco',
          'Você recebeu um Pix de R$ 500,00 de Empresa LTDA',
        ),
      ).toMatchObject({
        amount: 500,
        type: 'INCOME',
        paymentMethod: 'PIX',
        merchant: 'Empresa LTDA',
        bankName: 'Bradesco',
      });

      expect(
        parseNotification(
          'br.com.gabba.Caixa',
          'CAIXA',
          'Pagamento Pix realizado de R$ 75,00 para Enel',
        ),
      ).toMatchObject({
        amount: 75,
        type: 'EXPENSE',
        paymentMethod: 'PIX',
        bankName: 'Caixa',
        category: 'bills',
      });

      expect(
        parseNotification(
          'com.c6bank.app',
          'C6 Bank',
          'Compra no crédito de R$ 55,00 em iFood aprovada',
        ),
      ).toMatchObject({
        amount: 55,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        bankName: 'C6 Bank',
        category: 'food',
      });

      expect(
        parseNotification(
          'com.mercadopago.wallet',
          'Mercado Pago',
          'Você pagou R$ 99,00 para Shopee',
        ),
      ).toMatchObject({
        amount: 99,
        type: 'EXPENSE',
        bankName: 'Mercado Pago',
        category: 'shopping',
      });

      expect(
        parseNotification(
          'br.com.uol.ps.myaccount',
          'PagBank',
          'Pix recebido de R$ 1.250,50 de Cliente',
        ),
      ).toMatchObject({
        amount: 1250.5,
        type: 'INCOME',
        paymentMethod: 'PIX',
        bankName: 'PagBank',
      });
    });

    it('parses Google Wallet and Samsung Wallet NFC transactions', () => {
      expect(
        parseNotification(
          'com.google.android.apps.walletnfcrel',
          'Mercado Bom Preço',
          'R$ 42,50 com Visa ****1234',
        ),
      ).toMatchObject({
        amount: 42.5,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Mercado Bom Preço',
        bankName: 'Google Wallet',
        category: 'food',
      });

      expect(
        parseNotification(
          'com.samsung.android.spay',
          'Cafeteria Express',
          'Compra de R$ 19,50 realizada com sucesso',
        ),
      ).toMatchObject({
        amount: 19.5,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Cafeteria Express',
        bankName: 'Samsung Wallet',
      });
    });

    it('blocks declined/insufficient-balance notifications and reports diagnostics', () => {
      const declined = parseNotificationDetailed(
        'com.nu.production',
        'Compra negada',
        'Compra de R$ 120,00 em Loja X negada por saldo insuficiente.',
      );
      expect(declined.transaction).toBeNull();
      expect(declined.status).toBe('IGNORED_DECLINED');

      const unsupported = parseNotificationDetailed(
        'com.whatsapp',
        'João',
        'Me faz um pix de R$ 50,00',
      );
      expect(unsupported.transaction).toBeNull();
      expect(unsupported.status).toBe('IGNORED_UNSUPPORTED_PACKAGE');
    });

    it('extracts real merchant names (Amazon, Uber, TikTok, Google, Mp *) instead of "crédito" or "1x no crédito sem juros com NuPay"', () => {
      // 1. "no crédito aprovada em <Estabelecimento>"
      expect(
        parseNotification(
          'com.nu.production',
          'Compra aprovada',
          'Compra de R$ 236,70 no crédito aprovada em Físicas para o cartão com final 1234.',
        ),
      ).toMatchObject({
        amount: 236.7,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Físicas',
        bankName: 'Nubank',
      });

      // 2. "no crédito aprovada em Mp *47786604josed"
      expect(
        parseNotification(
          'com.nu.production',
          'Compra no crédito aprovada',
          'Compra de R$ 50,00 no crédito aprovada em Mp *47786604josed.',
        ),
      ).toMatchObject({
        amount: 50,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Mp *47786604josed',
        bankName: 'Nubank',
      });

      // 3. NuPay: "em 1x no crédito sem juros com NuPay aprovada em Uber"
      expect(
        parseNotification(
          'com.nu.production',
          'Compra aprovada',
          'Compra de R$ 53,95 em 1x no crédito sem juros com NuPay aprovada em Uber.',
        ),
      ).toMatchObject({
        amount: 53.95,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Uber',
        bankName: 'Nubank',
        category: 'transport',
      });

      // 4. NuPay: "em 1x no crédito sem juros com NuPay na Uber foi aprovada"
      expect(
        parseNotification(
          'com.nu.production',
          'Compra aprovada',
          'Sua compra de R$ 33,95 em 1x no crédito sem juros com NuPay na Uber foi aprovada.',
        ),
      ).toMatchObject({
        amount: 33.95,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Uber',
        bankName: 'Nubank',
        category: 'transport',
      });

      // 5. Merchant BEFORE R$ ("Compra na Uber de R$ 53,95 em 1x no crédito sem juros com NuPay")
      expect(
        parseNotification(
          'com.nu.production',
          'Compra aprovada',
          'Compra na Uber de R$ 53,95 em 1x no crédito sem juros com NuPay.',
        ),
      ).toMatchObject({
        amount: 53.95,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Uber',
        bankName: 'Nubank',
        category: 'transport',
      });

      // 6. Merchant BEFORE "no valor de R$" ("Compra em Amazon no valor de R$ 17,90 no crédito aprovada")
      expect(
        parseNotification(
          'com.nu.production',
          'Compra no crédito aprovada',
          'Compra em Amazon no valor de R$ 17,90 no crédito aprovada.',
        ),
      ).toMatchObject({
        amount: 17.9,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Amazon',
        bankName: 'Nubank',
        category: 'shopping',
      });

      // 7. Merchant in title ("Amazon" + "Compra de R$ 17,90 no crédito aprovada.")
      expect(
        parseNotification(
          'com.nu.production',
          'Amazon',
          'Compra de R$ 17,90 no crédito aprovada.',
        ),
      ).toMatchObject({
        amount: 17.9,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Amazon',
        bankName: 'Nubank',
        category: 'shopping',
      });

      // 8. Merchant in title with preposition ("Compra aprovada em TikTok" + "Compra de R$ 155,35 no crédito")
      expect(
        parseNotification(
          'com.nu.production',
          'Compra aprovada em TikTok',
          'Compra de R$ 155,35 no crédito.',
        ),
      ).toMatchObject({
        amount: 155.35,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'TikTok',
        bankName: 'Nubank',
      });

      // 9. Merchant after virtual card metadata ("no crédito no cartão virtual final 9876 em Google")
      expect(
        parseNotification(
          'com.nu.production',
          'Compra aprovada',
          'Compra de R$ 23,99 no crédito no cartão virtual final 9876 em Google.',
        ),
      ).toMatchObject({
        amount: 23.99,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Google',
        bankName: 'Nubank',
      });

      // 10. Merchant-only body when title holds amount and mode
      expect(
        parseNotification(
          'com.nu.production',
          'Compra de R$ 53,95 aprovada',
          'Uber - 1x no crédito sem juros com NuPay',
        ),
      ).toMatchObject({
        amount: 53.95,
        type: 'EXPENSE',
        paymentMethod: 'CREDIT',
        merchant: 'Uber',
        bankName: 'Nubank',
        category: 'transport',
      });

      // 11. Never outputs raw payment noise ("crédito" / "1x no crédito sem juros com NuPay") if notification has no merchant
      expect(
        parseNotification(
          'com.nu.production',
          'Compra aprovada',
          'Compra de R$ 50,00 no crédito.',
        ),
      ).toMatchObject({
        amount: 50,
        merchant: 'Compra Nubank',
      });

      expect(
        parseNotification(
          'com.nu.production',
          'Compra aprovada',
          'Compra de R$ 53,95 em 1x no crédito sem juros com NuPay.',
        ),
      ).toMatchObject({
        amount: 53.95,
        merchant: 'Compra Nubank',
      });
    });
  });
});
