import type { BankParser, ParsedTransaction } from '../BankParserInterface';
import { cleanMerchantName, parseBrazilianAmount } from '../parserUtils';

export class PicPayParser implements BankParser {
  packageName = 'com.picpay';
  bankName = 'PicPay';

  parse(title: string, text: string): ParsedTransaction | null {
    const raw = `${title} ${text}`.trim();

    // 1. Você pagou (Pix / boleto / estabelecimento)
    const payMatch = raw.match(
      /voc(?:ê|e)\s+pagou(?:\s+um\s+boleto(?:\s+de)?)?\s+r\$\s*([\d.,]+)(?:\s+(?:para|em|no|na)\s+(.+))?/i,
    );
    if (payMatch) {
      const amount = parseBrazilianAmount(payMatch[1]);
      if (amount <= 0) {
        return null;
      }
      return {
        amount,
        type: 'EXPENSE',
        paymentMethod: raw.toLowerCase().includes('boleto') ? 'TRANSFER' : 'PIX',
        merchant: cleanMerchantName(payMatch[2] || '', 'Pagamento PicPay'),
        bankName: this.bankName,
      };
    }

    // 2. Pix enviado ("Você enviou um Pix de R$ X para Y" / "Pix enviado de R$ X para Y")
    const pixSentMatch = raw.match(
      /(?:voc[eê]\s+enviou\s+(?:um\s+)?pix|pix\s+enviado)\s+(?:no\s+valor\s+)?de\s+r\$\s*([\d.,]+)(?:\s+para\s+(.+))?/i,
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
        merchant: cleanMerchantName(pixSentMatch[2] || '', 'Pix PicPay'),
        bankName: this.bankName,
      };
    }

    // 3. Compra no cartão PicPay Card
    const cardMatch = raw.match(
      /compra(?:\s+aprovada)?(?:\s+no\s+cart[aã]o)?(?:\s+no\s+(d[eé]bito|cr[eé]dito))?\s+de\s+r\$\s*([\d.,]+)\s+(?:em|no|na)\s+(.+)/i,
    );
    if (cardMatch) {
      const amount = parseBrazilianAmount(cardMatch[2]);
      if (amount <= 0) {
        return null;
      }
      const mode = (cardMatch[1] || '').toLowerCase();
      return {
        amount,
        type: 'EXPENSE',
        paymentMethod: mode.startsWith('d') ? 'DEBIT' : 'CREDIT',
        merchant: cleanMerchantName(cardMatch[3], 'PicPay Card'),
        bankName: this.bankName,
      };
    }

    // 4. Recebimento Pix/Pagamento
    const receivedMatch = raw.match(
      /recebeu\s+(?:um\s+pix|um\s+pagamento)\s+(?:no\s+valor\s+)?de\s+r\$\s*([\d.,]+)(?:\s+de\s+(.+))?/i,
    );
    if (receivedMatch) {
      const amount = parseBrazilianAmount(receivedMatch[1]);
      if (amount <= 0) {
        return null;
      }
      return {
        amount,
        type: 'INCOME',
        paymentMethod: 'PIX',
        merchant: cleanMerchantName(receivedMatch[2] || '', 'Recebimento PicPay'),
        bankName: this.bankName,
      };
    }

    // 5. "<Pessoa> te pagou R$ X"
    const tePagouMatch = raw.match(
      /(?:^|.*?\s+)?(.+?)\s+te\s+pagou\s+r\$\s*([\d.,]+)/i,
    );
    if (tePagouMatch) {
      const amount = parseBrazilianAmount(tePagouMatch[2]);
      if (amount <= 0) {
        return null;
      }
      const rawSender = tePagouMatch[1]
        .replace(/^(?:picpay|picpay\s+neg[oó]cios|alerta|notifica[çc][ãa]o)[\s:-]*/i, '')
        .trim();

      return {
        amount,
        type: 'INCOME',
        paymentMethod: 'PIX',
        merchant: cleanMerchantName(rawSender, 'Transferência PicPay'),
        bankName: this.bankName,
      };
    }

    // 6. "Você recebeu R$ X de Y"
    const directReceivedMatch = raw.match(
      /voc(?:ê|e)\s+recebeu\s+r\$\s*([\d.,]+)(?:\s+de\s+(.+))?/i,
    );
    if (directReceivedMatch) {
      const amount = parseBrazilianAmount(directReceivedMatch[1]);
      if (amount <= 0) {
        return null;
      }
      return {
        amount,
        type: 'INCOME',
        paymentMethod: 'PIX',
        merchant: cleanMerchantName(directReceivedMatch[2] || '', 'Recebimento PicPay'),
        bankName: this.bankName,
      };
    }

    return null;
  }
}
