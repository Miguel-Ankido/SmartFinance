import type { BankParser, ParsedTransaction } from './BankParserInterface';
import type { CategoryId } from '../../types/finance';
import type { TransactionType } from '../../types/database';
import { NubankParser } from './banks/NubankParser';
import { PicPayParser } from './banks/PicPayParser';
import { InterParser } from './banks/InterParser';
import { GenericBankParser } from './banks/GenericBankParser';
import { normalizeText } from './parserUtils';

const nubankParser = new NubankParser();
const picPayParser = new PicPayParser();
const interParser = new InterParser();

const itauParser = new GenericBankParser('com.itau', 'Itaú');
const bbParser = new GenericBankParser('br.com.bb.android', 'Banco do Brasil');
const santanderParser = new GenericBankParser('com.santander.app', 'Santander');
const bradescoParser = new GenericBankParser('com.bradesco', 'Bradesco');
const caixaParser = new GenericBankParser('br.com.gabba.Caixa', 'Caixa');
const c6Parser = new GenericBankParser('com.c6bank.app', 'C6 Bank');
const mercadoPagoParser = new GenericBankParser('com.mercadopago.wallet', 'Mercado Pago');
const pagBankParser = new GenericBankParser('br.com.uol.ps.myaccount', 'PagBank');
const googleWalletParser = new GenericBankParser(
  'com.google.android.apps.walletnfcrel',
  'Google Wallet',
  true,
);
const samsungWalletParser = new GenericBankParser(
  'com.samsung.android.spay',
  'Samsung Wallet',
  true,
);

const parsers: Record<string, BankParser> = {
  // Nubank
  'com.nu.production': nubankParser,
  // PicPay
  'com.picpay': picPayParser,
  'com.picpay.business': picPayParser,
  // Banco Inter
  'br.com.intermedium': interParser,
  // Itaú
  'com.itau': itauParser,
  'com.itau.pers': itauParser,
  'com.itaucard.activity': itauParser,
  'com.itau.iti': itauParser,
  'com.itau.empresas': itauParser,
  // Banco do Brasil
  'br.com.bb.android': bbParser,
  'br.com.bb.ourocard': bbParser,
  // Santander
  'br.com.santander.usuario': santanderParser,
  'com.santander.app': santanderParser,
  'br.com.santander.way': santanderParser,
  // Bradesco / Next
  'com.bradesco': bradescoParser,
  'br.com.bradesco.cartoes': bradescoParser,
  'br.com.bradesco.next': bradescoParser,
  // Caixa
  'br.com.gabba.Caixa': caixaParser,
  'br.com.caixa.tem': caixaParser,
  'br.com.caixa.cartoes': caixaParser,
  // C6 Bank
  'com.c6bank.app': c6Parser,
  // Mercado Pago & PagBank
  'com.mercadopago.wallet': mercadoPagoParser,
  'br.com.uol.ps.myaccount': pagBankParser,
  // Carteiras NFC
  'com.google.android.apps.walletnfcrel': googleWalletParser,
  'com.samsung.android.spay': samsungWalletParser,
};

export const SECURITY_BLACKLIST = [
  'codigo',
  'token',
  'senha',
  'verificacao',
  'seguranca',
  'chave de seguranca',
  'autenticacao',
  '2fa',
  'otp',
];

export const DECLINED_BLACKLIST = [
  'compra negada',
  'compra recusada',
  'compra nao aprovada',
  'compra cancelada',
  'transacao negada',
  'transacao recusada',
  'pagamento recusado',
  'pagamento negado',
  'pagamento nao realizado',
  'pix nao realizado',
  'pix recusado',
  'saldo insuficiente',
  'limite insuficiente',
  'cartao bloqueado',
  'agendado para',
  'agendamento de',
  'boleto disponivel',
  'boleto vence',
  'conta vence',
];

export const PROMOTIONAL_BLACKLIST = [
  'promocao',
  'promocoes',
  'oferta',
  'ofertas',
  'desconto',
  'descontos',
  'cashback',
  'de volta',
  'cupom',
  'cupons',
  'aproveite',
  'aproveitar',
  'garanta',
  'imperdivel',
  'imperdiveis',
  'emprestimo',
  'emprestimos',
  'pre-aprovado',
  'pre aprovado',
  'limite aumentado',
  'aumento de limite',
  'limite extra',
  'aumente seu limite',
  'rendimento',
  'rendeu',
  'investimento',
  'investimentos',
  'cdi',
  'cripto',
  'nucoin',
  'bonus',
  'sorteio',
  'sorteios',
  'premio',
  'premios',
  'indique e ganhe',
  'indique um amigo',
  'convide amigos',
  'seguro celular',
  'seguro de vida',
  'fatura fechada',
  'fatura do seu cartao fechou',
  'fatura fechou',
  'fatura disponivel',
  'sua fatura vence',
  'lembrete de fatura',
  'novidade no app',
  'conheca as vantagens',
  'conheca o novo',
  'experimente o novo',
  'compre com desconto',
  'parcelamento de fatura',
  'renegocie sua divida',
  'renegociacao',
];

export type ParseDiagnosticsStatus =
  | 'PARSED_TRANSACTION'
  | 'IGNORED_SECURITY'
  | 'IGNORED_DECLINED'
  | 'IGNORED_PROMO'
  | 'IGNORED_UNSUPPORTED_PACKAGE'
  | 'PARSE_NO_MATCH';

export interface NotificationParseDiagnostics {
  status: ParseDiagnosticsStatus;
  reason: string;
  bankName: string | null;
  transaction: ParsedTransaction | null;
}

export function inferCategoryFromMerchant(
  merchant: string,
  type: TransactionType,
): CategoryId {
  if (type === 'INCOME') {
    return 'salary';
  }

  const normalized = normalizeText(merchant);

  if (
    /supermercado|mercado|padaria|ifood|restaurante|lanchonete|burger|pizza|cafe|acai|hortifruti|atacadao|assai|carrefour|pao de acucar/.test(
      normalized,
    )
  ) {
    return 'food';
  }

  if (
    /uber|99pop|99app|99\*|posto|ipiranga|shell|petrobras|metro|cptm|bilhete unico|pedagio|sem parar|veloe|estacionamento|onibus/.test(
      normalized,
    )
  ) {
    return 'transport';
  }

  if (
    /netflix|spotify|cinema|cinemark|ingresso|steam|playstation|xbox|nintendo|prime video|disney|hbo|youtube|show|bar\b|evento/.test(
      normalized,
    )
  ) {
    return 'entertainment';
  }

  if (
    /sabesp|enel|claro|vivo|tim\b|oi\b|internet|aluguel|condominio|energia|luz\b|agua\b|gas\b|seguro|faculdade|senac|escola/.test(
      normalized,
    )
  ) {
    return 'bills';
  }

  if (
    /amazon|mercado livre|mercadolivre|shopee|magalu|magazine|shein|aliexpress|renner|riachuelo|cea\b|zara|farmacia|drogasil|raia/.test(
      normalized,
    )
  ) {
    return 'shopping';
  }

  return 'others';
}

function resolveParser(packageName: string, title: string, text: string): BankParser | undefined {
  const direct = parsers[packageName];
  if (direct) {
    return direct;
  }

  const hint = normalizeText(`${packageName} ${title} ${text}`);
  if (hint.includes('picpay')) return picPayParser;
  if (hint.includes('nubank') || packageName.toLowerCase().includes('.nu.')) return nubankParser;
  if (hint.includes('banco inter') || hint.includes('intermedium') || /\binter\b/.test(hint)) return interParser;
  if (hint.includes('itau')) return itauParser;
  if (hint.includes('banco do brasil') || hint.includes('ourocard')) return bbParser;
  if (hint.includes('santander')) return santanderParser;
  if (hint.includes('bradesco') || hint.includes('next')) return bradescoParser;
  if (hint.includes('caixa')) return caixaParser;
  if (hint.includes('c6 bank') || hint.includes('c6bank')) return c6Parser;
  if (hint.includes('mercado pago') || hint.includes('mercadopago')) return mercadoPagoParser;
  if (hint.includes('pagbank') || hint.includes('pagseguro')) return pagBankParser;
  if (hint.includes('google wallet') || hint.includes('carteira do google')) return googleWalletParser;
  if (hint.includes('samsung wallet') || hint.includes('samsung pay')) return samsungWalletParser;

  return undefined;
}

export function parseNotificationDetailed(
  packageName: string,
  title: string,
  text: string,
): NotificationParseDiagnostics {
  const notificationContent = normalizeText(`${title} ${text}`);

  const securityHit = SECURITY_BLACKLIST.find(term => notificationContent.includes(term));
  if (securityHit) {
    return {
      status: 'IGNORED_SECURITY',
      reason: `Bloqueada por segurança (termo: "${securityHit}").`,
      bankName: null,
      transaction: null,
    };
  }

  const declinedHit = DECLINED_BLACKLIST.find(term => notificationContent.includes(term));
  if (declinedHit) {
    return {
      status: 'IGNORED_DECLINED',
      reason: `Transação recusada/agendada/lembrete (termo: "${declinedHit}").`,
      bankName: null,
      transaction: null,
    };
  }

  const promoHit = PROMOTIONAL_BLACKLIST.find(term => notificationContent.includes(term));
  if (promoHit) {
    return {
      status: 'IGNORED_PROMO',
      reason: `Notificação promocional ou fatura fechada (termo: "${promoHit}").`,
      bankName: null,
      transaction: null,
    };
  }

  const parser = resolveParser(packageName, title, text);
  if (!parser) {
    return {
      status: 'IGNORED_UNSUPPORTED_PACKAGE',
      reason: `Nenhum parser cadastrado para o pacote "${packageName}".`,
      bankName: null,
      transaction: null,
    };
  }

  let parsed = parser.parse(title, text);

  // Fallback genérico para bancos com parser dedicado caso o texto real use variação nova
  if ((!parsed || !Number.isFinite(parsed.amount) || parsed.amount <= 0) && !(parser instanceof GenericBankParser)) {
    const genericFallback = new GenericBankParser(parser.packageName, parser.bankName, false);
    parsed = genericFallback.parse(title, text);
  }

  if (!parsed || !Number.isFinite(parsed.amount) || parsed.amount <= 0) {
    return {
      status: 'PARSE_NO_MATCH',
      reason: `Texto não corresponde a compra/Pix com valor identificável (${parser.bankName}).`,
      bankName: parser.bankName,
      transaction: null,
    };
  }

  const resolvedTransaction: ParsedTransaction = {
    ...parsed,
    category: parsed.category ?? inferCategoryFromMerchant(parsed.merchant, parsed.type),
  };

  return {
    status: 'PARSED_TRANSACTION',
    reason: `Convertida com sucesso (${resolvedTransaction.bankName} • ${resolvedTransaction.paymentMethod}).`,
    bankName: resolvedTransaction.bankName,
    transaction: resolvedTransaction,
  };
}

export function parseNotification(
  packageName: string,
  title: string,
  text: string,
): ParsedTransaction | null {
  return parseNotificationDetailed(packageName, title, text).transaction;
}

export type { BankParser, ParsedTransaction } from './BankParserInterface';
