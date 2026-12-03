import type { BankParser, ParsedTransaction } from '../BankParserInterface';
import { cleanMerchantName, parseBrazilianAmount } from '../parserUtils';

export class NubankParser implements BankParser {
  packageName = 'com.nu.production';
  bankName = 'Nubank';

  parse(title: string, text: string): ParsedTransaction | null {
    const raw = `${title} ${text}`.trim();

    // 1. Compra no cartão com status no final ou no título (ex.: "Compra de R$ 45,90 no Supermercado aprovada"
    // ou "Compra no crédito aprovada Compra de R$ 45,90 em SUPERMERCADO EXTRA.")
    const cardMatch = raw.match(
      /compra(?:\s+no\s+(d[eé]bito|cr[eé]dito))?(?:\s+aprovad[ao]|\s+processad[ao])?(?:\s+de)?\s+(?:no\s+valor\s+de\s+)?r\$\s*([\d.,]+)\s+(?:no|na|em)\s+(.+)/i,
    );
    if (cardMatch) {
      const amount = parseBrazilianAmount(cardMatch[2]);
      if (amount <= 0) {
        return null;
      }
      const mode = `${cardMatch[1] || ''} ${title}`.toLowerCase();
      const paymentMethod = mode.includes('débito') || mode.includes('debito') ? 'DEBIT' : 'CREDIT';

      return {
        amount,
        type: 'EXPENSE',
        paymentMethod,
        merchant: cleanMerchantName(cardMatch[3], 'Compra Nubank'),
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
        merchant: cleanMerchantName(pixSentMatch[2], 'Transferência Nubank'),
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
        paymentMethod: 'TRANSFER',
        merchant: cleanMerchantName(billPayMatch[2] || '', 'Pagamento Nubank'),
        bankName: this.bankName,
      };
    }

    // 4. Pix ou transferência recebida (com ou sem nome do remetente)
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
        merchant: cleanMerchantName(pixReceivedMatch[2] || '', 'Pix Recebido'),
        bankName: this.bankName,
      };
    }

    return null;
  }
}
