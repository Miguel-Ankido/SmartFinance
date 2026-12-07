import type { BankParser, ParsedTransaction } from '../BankParserInterface';
import {
  cleanMerchantName,
  extractFirstMoneyAmount,
  extractPurchaseMerchant,
  normalizeText,
  parseBrazilianAmount,
} from '../parserUtils';

export class InterParser implements BankParser {
  packageName = 'br.com.intermedium';
  bankName = 'Banco Inter';

  parse(title: string, text: string): ParsedTransaction | null {
    const raw = `${title} ${text}`.trim();
    const normalized = normalizeText(raw);

    // 1. Compra aprovada no cartão (débito ou crédito)
    if (/\bcompra\b/.test(normalized)) {
      const amount = extractFirstMoneyAmount(raw);
      if (amount <= 0) {
        return null;
      }
      const paymentMethod =
        normalized.includes('debito') && !normalized.includes('credito') ? 'DEBIT' : 'CREDIT';

      return {
        amount,
        type: 'EXPENSE',
        paymentMethod,
        merchant: extractPurchaseMerchant(title, text, this.bankName, 'Compra Banco Inter'),
        bankName: this.bankName,
      };
    }

    // 2. Pix enviado / realizado
    const pixOutMatch = raw.match(
      /pix\s+(?:realizado|enviado)\s+(?:com\s+sucesso\s+)?(?:no\s+valor\s+)?de\s+r\$\s*([\d.,]+)(?:\s+para\s+(.+))?/i,
    );
    if (pixOutMatch) {
      const amount = parseBrazilianAmount(pixOutMatch[1]);
      if (amount <= 0) {
        return null;
      }
      return {
        amount,
        type: 'EXPENSE',
        paymentMethod: 'PIX',
        merchant: cleanMerchantName(pixOutMatch[2] || '', 'Pix Banco Inter'),
        bankName: this.bankName,
      };
    }

    // 3. Pix recebido
    const pixInMatch = raw.match(
      /(?:(?:voc[eê]\s+)?recebeu\s+um\s+pix|pix\s+recebido)\s+(?:no\s+valor\s+)?de\s+r\$\s*([\d.,]+)(?:\s+de\s+(.+))?/i,
    );
    if (pixInMatch) {
      const amount = parseBrazilianAmount(pixInMatch[1]);
      if (amount <= 0) {
        return null;
      }
      return {
        amount,
        type: 'INCOME',
        paymentMethod: 'PIX',
        merchant: cleanMerchantName(pixInMatch[2] || '', 'Pix Recebido'),
        bankName: this.bankName,
      };
    }

    return null;
  }
}
