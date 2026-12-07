import type { BankParser, ParsedTransaction } from '../BankParserInterface';
import {
  cleanMerchantName,
  extractFirstMoneyAmount,
  extractPurchaseMerchant,
  normalizeText,
  parseBrazilianAmount,
} from '../parserUtils';

export class NubankParser implements BankParser {
  packageName = 'com.nu.production';
  bankName = 'Nubank';

  parse(title: string, text: string): ParsedTransaction | null {
    const raw = `${title} ${text}`.trim();
    const normalized = normalizeText(raw);

    // 1. Pix ou transferência recebida (com ou sem nome do remetente)
    const pixReceivedMatch = raw.match(
      /(?:voc(?:ê|e)\s+)?recebeu\s+(?:(?:uma\s+transfer(?:ência|encia)|um\s+pix)\s+)?(?:no\s+valor\s+)?de\s+r\$\s*([\d.,]+)(?:\s+de\s+(.+))?/i,
    );
    if (pixReceivedMatch) {
      const amount = parseBrazilianAmount(pixReceivedMatch[1]);
      if (amount <= 0) {
        return null;
      }
      return {
        amount,
        type: 'INCOME',
        paymentMethod: 'PIX',
        merchant: cleanMerchantName(pixReceivedMatch[2] || '', 'Pix Recebido', this.bankName),
        bankName: this.bankName,
      };
    }

    // 2. Pix ou transferência enviada ("Transferência de R$ X enviada para Y" ou "Você transferiu R$ X para Y")
    const pixSentMatch = raw.match(
      /(?:(?:transfer(?:ê|e)ncia|pix)(?:\s+enviad[oa])?\s+(?:no\s+valor\s+)?de|voc[eê]\s+(?:transferiu|enviou\s+(?:um\s+)?pix\s+de))\s+r\$\s*([\d.,]+)\s+(?:enviad[oa]\s+)?para\s+(.+)/i,
    );
    if (pixSentMatch) {
      const amount = parseBrazilianAmount(pixSentMatch[1]);
      if (amount <= 0) {
        return null;
      }
      return {
        amount,
        type: 'EXPENSE',
        paymentMethod: 'PIX',
        merchant: cleanMerchantName(pixSentMatch[2], 'Transferência Nubank', this.bankName),
        bankName: this.bankName,
      };
    }

    // 3. Pagamento de conta/boleto ("Você pagou R$ X para Y" / "Pagamento de R$ X em Y")
    const billPayMatch = raw.match(
      /(?:voc[eê]\s+pagou|pagamento(?:\s+de\s+boleto)?(?:\s+efetuado|\s+realizado)?\s+de)\s+r\$\s*([\d.,]+)(?:\s+(?:para|em|no|na)\s+(.+))?/i,
    );
    if (billPayMatch) {
      const amount = parseBrazilianAmount(billPayMatch[1]);
      if (amount <= 0) {
        return null;
      }
      return {
        amount,
        type: 'EXPENSE',
        paymentMethod: normalized.includes('pix') ? 'PIX' : 'TRANSFER',
        merchant: cleanMerchantName(billPayMatch[2] || '', 'Pagamento Nubank', this.bankName),
        bankName: this.bankName,
      };
    }

    // 4. Compra no cartão (crédito, débito ou NuPay) em qualquer variação real do Nubank
    const isCardOrNuPayPurchase =
      /\b(compra|comprou|gasto|nupay|nu\s+pay)\b/.test(normalized) ||
      (/\b(aprovad[ao]|processad[ao]|realizad[ao])\b/.test(normalized) &&
        /\b(credito|debito|cartao)\b/.test(normalized));

    if (isCardOrNuPayPurchase) {
      const amount = extractFirstMoneyAmount(raw);
      if (amount <= 0) {
        return null;
      }

      const isDebit = normalized.includes('debito') && !normalized.includes('credito');
      const paymentMethod = isDebit ? 'DEBIT' : 'CREDIT';
      const merchant = extractPurchaseMerchant(title, text, this.bankName, 'Compra Nubank');

      return {
        amount,
        type: 'EXPENSE',
        paymentMethod,
        merchant,
        bankName: this.bankName,
      };
    }

    return null;
  }
}
