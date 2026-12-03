import type { BankParser, ParsedTransaction } from '../BankParserInterface';
import type { PaymentMethod, TransactionType } from '../../../types/database';
import {
  cleanMerchantName,
  extractFirstMoneyAmount,
  normalizeText,
} from '../parserUtils';

const GENERIC_WALLET_TITLES = new Set([
  'google wallet',
  'carteira do google',
  'samsung wallet',
  'samsung pay',
  'carteira',
]);

export class GenericBankParser implements BankParser {
  packageName: string;
  bankName: string;
  isWallet: boolean;

  constructor(packageName: string, bankName: string, isWallet = false) {
    this.packageName = packageName;
    this.bankName = bankName;
    this.isWallet = isWallet;
  }

  parse(title: string, text: string): ParsedTransaction | null {
    const raw = `${title} ${text}`.trim();
    const amount = extractFirstMoneyAmount(raw);
    if (amount <= 0) {
      return null;
    }

    const normalized = normalizeText(raw);
    const type = this.detectType(normalized);
    if (!type) {
      return null;
    }

    const paymentMethod = this.detectPaymentMethod(normalized, type);
    const merchant = this.extractMerchant(title, text, raw, type, paymentMethod);

    return {
      amount,
      type,
      paymentMethod,
      merchant,
      bankName: this.bankName,
    };
  }

  private detectType(normalized: string): TransactionType | null {
    // Verbos inequívocos de entrada (não confundir "no crédito" / "cartão de crédito")
    const isIncome =
      /\b(recebeu|recebido|recebida|te pagou|pix recebido|transferencia recebida|credito em conta|valor creditado|deposito recebido|salario|estorno|reembolso)\b/i.test(
        normalized,
      ) || /enviou\s+(?:um\s+)?pix\s+para\s+voce/i.test(normalized);

    if (isIncome) {
      return 'INCOME';
    }

    const isExpense =
      /\b(compra|comprou|pagou|pagamento|transferiu|transferencia enviada|transferencia realizada|pix enviado|pix realizado|pix pago|debito em conta|saque|fatura paga|gasto|valor debitado|aprovada|aprovado)\b/i.test(
        normalized,
      );

    if (isExpense || this.isWallet) {
      return 'EXPENSE';
    }

    return null;
  }

  private detectPaymentMethod(normalized: string, type: TransactionType): PaymentMethod {
    if (normalized.includes('pix')) {
      return 'PIX';
    }
    if (normalized.includes('debito')) {
      return 'DEBIT';
    }
    if (normalized.includes('credito') || normalized.includes('cartao')) {
      return 'CREDIT';
    }
    if (normalized.includes('saque') || normalized.includes('dinheiro')) {
      return 'CASH';
    }
    if (normalized.includes('ted') || normalized.includes('doc') || normalized.includes('boleto') || normalized.includes('transfer')) {
      return 'TRANSFER';
    }
    if (this.isWallet) {
      return 'CREDIT';
    }
    return type === 'INCOME' ? 'PIX' : 'CREDIT';
  }

  private extractMerchant(
    title: string,
    text: string,
    raw: string,
    type: TransactionType,
    paymentMethod: PaymentMethod,
  ): string {
    const cleanTitle = title.trim();
    const cleanTitleLower = normalizeText(cleanTitle);

    // Em carteiras NFC (Google Wallet / Samsung Wallet), o título costuma ser o nome do estabelecimento
    if (
      this.isWallet &&
      cleanTitle &&
      !GENERIC_WALLET_TITLES.has(cleanTitleLower) &&
      !cleanTitleLower.includes('compra') &&
      !cleanTitleLower.includes('r$')
    ) {
      return cleanMerchantName(cleanTitle, `Compra ${this.bankName}`);
    }

    if (type === 'INCOME') {
      const tePagou = raw.match(/(?:^|.*?\s+)?(.+?)\s+te\s+pagou\s+r\$/i);
      if (tePagou && tePagou[1]) {
        const sender = tePagou[1].replace(new RegExp(`^${this.bankName}[\\s:-]*`, 'i'), '');
        return cleanMerchantName(sender, `Recebimento ${this.bankName}`);
      }
      const fromMatch = raw.match(/r\$\s*[\d.,]+\s+de\s+(.+)/i);
      if (fromMatch && fromMatch[1]) {
        return cleanMerchantName(fromMatch[1], `Recebimento ${this.bankName}`);
      }
      return `Recebimento ${this.bankName}`;
    }

    const placeMatch = raw.match(
      /r\$\s*[\d.,]+(?:\s+com\s+[^,.\n]+)?\s+(?:em|no|na|para)\s+(.+)/i,
    );
    if (placeMatch && placeMatch[1]) {
      return cleanMerchantName(
        placeMatch[1],
        paymentMethod === 'PIX' ? `Pix ${this.bankName}` : `Compra ${this.bankName}`,
      );
    }

    const prefixPlaceMatch = raw.match(
      /(?:em|no|na|para)\s+([A-Za-z0-9À-ÿ\s*._&-]{2,45}?)\s+(?:no\s+valor\s+de|de)\s+r\$/i,
    );
    if (prefixPlaceMatch && prefixPlaceMatch[1]) {
      return cleanMerchantName(prefixPlaceMatch[1], `Compra ${this.bankName}`);
    }

    // Fallback: se o título não for apenas o nome do banco ou palavra genérica, usa o título
    if (
      cleanTitle &&
      cleanTitleLower !== normalizeText(this.bankName) &&
      !cleanTitleLower.startsWith('compra') &&
      !cleanTitleLower.startsWith('pix') &&
      !cleanTitleLower.startsWith('pagamento') &&
      !cleanTitleLower.startsWith('transferencia') &&
      !cleanTitleLower.includes('r$')
    ) {
      return cleanMerchantName(cleanTitle, `Compra ${this.bankName}`);
    }

    return paymentMethod === 'PIX'
      ? `Pix ${this.bankName}`
      : `Transação ${this.bankName}`;
  }
}
