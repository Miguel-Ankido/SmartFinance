import type { BankParser, ParsedTransaction } from '../BankParserInterface';
import { cleanMerchantName, parseBrazilianAmount } from '../parserUtils';

export class InterParser implements BankParser {
  packageName = 'br.com.intermedium';
  bankName = 'Banco Inter';

  parse(title: string, text: string): ParsedTransaction | null {
    const raw = `${title} ${text}`.trim();

    // 1. Compra aprovada no cartão (débito ou crédito)
    const purchaseMatch = raw.match(
      /compra(?:\s+aprovada)?(?:\s+no\s+(d[eé]bito|cr[eé]dito))?.+?r\$\s*([\d.,]+)\s+(?:em|no|na)\s+(.+)/i,
    );
    if (purchaseMatch) {
      const amount = parseBrazilianAmount(purchaseMatch[2]);
      if (amount <= 0) {
        return null;
      }
      const mode = `${purchaseMatch[1] || ''} ${title}`.toLowerCase();
      const paymentMethod = mode.includes('débito') || mode.includes('debito') ? 'DEBIT' : 'CREDIT';

      return {
        amount,
        type: 'EXPENSE',
        paymentMethod,
        merchant: cleanMerchantName(purchaseMatch[3], 'Compra Banco Inter'),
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
