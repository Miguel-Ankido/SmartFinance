export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
}

/**
 * Converte valores monetários em formato brasileiro (1.234,56 / 45,90 / 45.90 / 1.200).
 */
export function parseBrazilianAmount(value: string): number {
  const cleaned = value.trim().replace(/[.,;:]+$/, '');
  if (!cleaned) {
    return 0;
  }

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      // Formato pt-BR: 1.234,56
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // Formato en-US: 1,234.56
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // Milhar sem decimais (ex: 1.200)
    normalized = cleaned.replace(/\./g, '');
  }

  const amount = Number.parseFloat(normalized);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function extractFirstMoneyAmount(raw: string): number {
  const match = raw.match(/(?:R\$|BRL)[\s\u00A0]*(\d[\d.,]*)/i);
  if (!match) {
    return 0;
  }
  return parseBrazilianAmount(match[1]);
}

const GENERIC_BANK_OR_TITLE_LABELS = new Set([
  'nubank',
  'nu',
  'nupay',
  'nu pay',
  'picpay',
  'picpay card',
  'banco inter',
  'inter',
  'itau',
  'itaucard',
  'iti',
  'banco do brasil',
  'bb',
  'ourocard',
  'santander',
  'santander way',
  'bradesco',
  'next',
  'caixa',
  'caixa tem',
  'c6',
  'c6 bank',
  'pagbank',
  'pagseguro',
  'google wallet',
  'carteira do google',
  'samsung wallet',
  'samsung pay',
  'carteira',
]);

/**
 * Detecta se um trecho capturado é apenas ruído de modalidade/parcelamento/cartão
 * (ex.: "crédito", "1x no crédito sem juros com NuPay", "cartão virtual final 1234")
 * e NÃO um nome real de estabelecimento.
 */
export function isPaymentMethodOrNoise(value: string, bankName?: string): boolean {
  const norm = normalizeText(value || '')
    .replace(/[.,;:\-–—•|()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!norm || norm.length < 2) {
    return true;
  }

  if (bankName && norm === normalizeText(bankName)) {
    return true;
  }

  if (GENERIC_BANK_OR_TITLE_LABELS.has(norm)) {
    return true;
  }

  // Valor monetário, data ou número puro sem letras
  if (/^(?:r\$\s*|brl\s*)?[\d\s.,/:h]+$/.test(norm)) {
    return true;
  }

  const remainder = norm
    .replace(/\b\d+\s*x\b/g, ' ')
    .replace(/\b(?:google|samsung|apple)\s+(?:pay|wallet)\b/g, ' ')
    .replace(/\bnu\s+pay\b/g, ' ')
    .replace(/\b(?:sem|com)\s+juros\b/g, ' ')
    .replace(/\ba\s+vista\b/g, ' ')
    .replace(/\b(?:limite\s+adicional|limite\s+extra|por\s+aproximacao)\b/g, ' ')
    .replace(
      /\b(?:credito|debito|funcao|cartao|virtual|fisico|temporario|adicional|titular|final|terminado|nupay|pix|ted|doc|boleto|fatura|parcelado|parcelada|parcelas?|juros|aproximacao|contactless|online|internacional|aprovado|aprovada|processado|processada|realizado|realizada|efetuado|efetuada|concluido|concluida|confirmado|confirmada|sucesso|foi|seu|sua|conta|corrente|digital|poupanca|saldo|valor|compra|pagamento|transferencia|gasto|estabelecimento|local|loja)\b/g,
      ' ',
    )
    .replace(/\b(?:em|no|na|nos|nas|de|do|da|dos|das|para|com|via|por|pelo|pela|o|a|os|as|um|uma|ao|e)\b/g, ' ')
    .replace(/\b\*{1,4}\d{2,4}\b/g, ' ')
    .replace(/\b\d{4}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return remainder.replace(/[^a-z0-9]/g, '').length < 2;
}

export function cleanMerchantName(raw: string, fallback: string, bankName?: string): string {
  let cleaned = (raw || '').replace(/[\r\n]+/g, ' ').trim();

  // Remove prefixos comuns de etiqueta ou preposição
  cleaned = cleaned
    .replace(/^(?:estabelecimento|local|loja)\s*[:\-–]?\s*/i, '')
    .replace(/^(?:em|no|na|para)\s+/i, '')
    .trim();

  // Remove sufixos comuns de status, modalidade/parcelamento, cartão, data/hora e valor
  cleaned = cleaned
    .replace(
      /\s+(?:foi\s+)?(?:aprovad[ao]|processad[ao]|realizad[ao]|efetuad[ao]|conclu[ií]d[ao]|confirmad[ao])(?:\s+com\s+sucesso)?\b.*$/i,
      '',
    )
    .replace(/\s+com\s+sucesso\b.*$/i, '')
    .replace(/\s+(?:no\s+valor\s+de|de)\s+(?:r\$|brl).*$/i, '')
    .replace(/\s+parcelad[ao]\s+em\s+\d+\s*x\b.*$/i, '')
    .replace(/\s+em\s+\d+\s*x\b.*$/i, '')
    .replace(/\s+(?:no|na|a|à)\s+(?:fun[çc][aã]o\s+)?(?:cr[eé]dito|d[eé]bito)\b.*$/i, '')
    .replace(
      /\s+(?:com|via|pelo|pela)\s+(?:o\s+)?(?:nupay|nu\s+pay|google\s+pay|samsung\s+pay|apple\s+pay|pix)\b.*$/i,
      '',
    )
    .replace(/\s+(?:por\s+)?aproxima[çc][aã]o\b.*$/i, '')
    .replace(/\s+(?:para\s+o|no|com\s+o|com|via)\s+(?:seu\s+)?cart[aã]o\b.*$/i, '')
    .replace(
      /\s+cart[aã]o\s+(?:de\s+(?:cr[eé]dito|d[eé]bito)|virtual|f[ií]sico|final|terminado\s+em|\*{2,}).*$/i,
      '',
    )
    .replace(/\s+(?:com\s+)?final\s+\*{0,4}\d{4}\b.*$/i, '')
    .replace(/\s+\*{2,4}\d{4}\b.*$/i, '')
    .replace(
      /\s+(?:em|no\s+dia)\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s+[aà]s\s+\d{1,2}[:h]\d{2})?.*$/i,
      '',
    )
    .replace(/\s+[aà]s\s+\d{1,2}[:h]\d{2}.*$/i, '')
    .replace(
      /\s*[:|•–\-]+\s*(?:\d+\s*x\b|em\s+\d+\s*x\b|no\s+(?:cr[eé]dito|d[eé]bito)|nupay|nu\s+pay|cart[aã]o).*$/i,
      '',
    )
    .replace(/[.,;:\-–—|•\s]+$/g, '')
    .replace(/^[.,;:\-–—|•\s]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleaned || cleaned.length < 2 || isPaymentMethodOrNoise(cleaned, bankName)) {
    return fallback;
  }

  return cleaned.slice(0, 60);
}

const LEADING_PAYMENT_CLAUSE_PATTERNS: RegExp[] = [
  /^[,.;:\-–—|•]+\s*/,
  /^(?:foi\s+)?(?:aprovad[ao]|processad[ao]|realizad[ao]|efetuad[ao]|confirmad[ao]|conclu[ií]d[ao])(?:\s+com\s+sucesso)?\b\s*/i,
  /^com\s+sucesso\b\s*/i,
  /^parcelad[ao]\s+em\s+\d+\s*x\b\s*/i,
  /^em\s+\d+\s*x\b\s*/i,
  /^\d+\s*x\b\s*/i,
  /^(?:no|na|a|à)\s+(?:fun[çc][aã]o\s+)?(?:cr[eé]dito|d[eé]bito)\b\s*/i,
  /^(?:sem\s+juros|com\s+juros|[aà]\s+vista)\b\s*/i,
  /^(?:com|via|no|pelo|pela)\s+(?:o\s+)?(?:nupay|nu\s+pay|google\s+pay|samsung\s+pay|apple\s+pay|pix)\b\s*/i,
  /^(?:com|usando)\s+(?:o\s+)?limite\s+(?:adicional|extra)\b\s*/i,
  /^(?:por\s+)?aproxima[çc][aã]o\b\s*/i,
  /^(?:para\s+o|no|com\s+o|com|via)\s+(?:seu\s+)?cart[aã]o(?:\s+(?:de\s+(?:cr[eé]dito|d[eé]bito)|virtual|f[ií]sico|tempor[aá]rio))?(?:\s+(?:com\s+)?final\s+\*{0,4}\d{4}|\s+\*{2,4}\d{4})?\b\s*/i,
  /^(?:com\s+)?final\s+\*{0,4}\d{4}\b\s*/i,
  /^\*{2,4}\d{4}\b\s*/i,
  /^(?:em|no\s+dia)\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s+[aà]s\s+\d{1,2}[:h]\d{2})?\b\s*/i,
  /^[aà]s\s+\d{1,2}[:h]\d{2}\b\s*/i,
];

function stripLeadingPaymentClauses(input: string): string {
  let current = (input || '').replace(/[\r\n]+/g, ' ').trim();
  for (let i = 0; i < 12; i++) {
    let changed = false;
    for (const pattern of LEADING_PAYMENT_CLAUSE_PATTERNS) {
      const next = current.replace(pattern, '').trim();
      if (next !== current) {
        current = next;
        changed = true;
      }
    }
    if (!changed) {
      break;
    }
  }
  return current;
}

const GENERIC_TITLE_PREFIX_REGEX =
  /^(?:compra|comprou|pix|transferencia|transferiu|pagamento|pagou|recebeu|alerta|aviso|notificacao|voce|sua\s+|seu\s+|cartao|fatura|debito|credito)\b/i;

/**
 * Extrai o nome real do estabelecimento a partir de título e corpo da notificação bancária,
 * ignorando cláusulas de pagamento/parcelamento ("no crédito", "1x no crédito sem juros com NuPay",
 * "cartão virtual final XXXX", "aprovada", etc.).
 */
export function extractPurchaseMerchant(
  title: string,
  text: string,
  bankName: string,
  fallback: string,
): string {
  const cleanTitle = (title || '').replace(/[\r\n]+/g, ' ').trim();
  const cleanText = (text || '').replace(/[\r\n]+/g, ' ').trim();
  const combined = `${cleanTitle} ${cleanText}`.trim();

  const tryCandidate = (raw?: string): string | null => {
    if (!raw) {
      return null;
    }
    const cleaned = cleanMerchantName(raw, '', bankName);
    return cleaned || null;
  };

  // 1. Campo rotulado explicitamente ("Estabelecimento: Amazon", "Local: Uber", "Loja: Kabum")
  for (const source of [cleanText, cleanTitle]) {
    const labeled = source.match(/(?:estabelecimento|local|loja)\s*[:\-–]\s*([^\n.;|]+)/i);
    const candidate = tryCandidate(labeled?.[1]);
    if (candidate) {
      return candidate;
    }
  }

  // 2. Estabelecimento ANTES do valor monetário ("Compra em Amazon de R$ 17,90",
  // "Sua compra na Uber no valor de R$ 53,95 em 1x no crédito sem juros com NuPay")
  for (const source of [cleanText, cleanTitle]) {
    const beforeMoney = source.match(
      /(?:compra|pagamento|gasto)(?:\s+(?:aprovad[ao]|processad[ao]|realizad[ao]|efetuad[ao]|no\s+(?:cr[eé]dito|d[eé]bito)|com\s+nupay))*\s+(?:em|na|no)\s+(.+?)\s+(?:no\s+valor\s+de|no\s+cr[eé]dito\s+de|no\s+d[eé]bito\s+de|de|por)\s+(?:r\$|brl)/i,
    );
    const candidate = tryCandidate(beforeMoney?.[1]);
    if (candidate) {
      return candidate;
    }
  }

  // 3. Trecho APÓS o valor monetário (remove cláusulas de parcelamento/crédito/NuPay/cartão/aprovada)
  const moneySources = [cleanText, combined];
  for (const source of moneySources) {
    const moneyMatch = source.match(/(?:R\$|BRL)[\s\u00A0]*\d[\d.,]*/i);
    if (!moneyMatch || moneyMatch.index === undefined) {
      continue;
    }
    const afterMoney = source.slice(moneyMatch.index + moneyMatch[0].length);

    // 3a. Remove cláusulas de pagamento no início do trecho após R$
    const strippedTail = stripLeadingPaymentClauses(afterMoney);
    const directTailCandidate = tryCandidate(strippedTail);
    if (directTailCandidate) {
      return directTailCandidate;
    }

    // 3b. Varre todas as ocorrências de "em/na/no/para <X>" após R$ (cobre frases intermediárias novas)
    const prepRegex = /\b(?:em|na|no|para)\s+/gi;
    let prepMatch: RegExpExecArray | null;
    while ((prepMatch = prepRegex.exec(afterMoney)) !== null) {
      const slice = afterMoney.slice(prepMatch.index + prepMatch[0].length);
      const candidate = tryCandidate(slice);
      if (candidate) {
        return candidate;
      }
    }
  }

  // 4. Estabelecimento no início do corpo antes de separador ("Uber - 1x no crédito sem juros com NuPay",
  // "Amazon • Compra de R$ 17,90")
  if (cleanText) {
    const prefixSep = cleanText.match(
      /^([^:|•–\-]{2,50}?)\s*[:|•–\-]\s*(?:compra\b|pagamento\b|r\$|brl|\d+\s*x\b|no\s+(?:cr[eé]dito|d[eé]bito)|em\s+\d+\s*x\b|nupay|nu\s+pay)/i,
    );
    const candidate = tryCandidate(prefixSep?.[1]);
    if (candidate) {
      return candidate;
    }

    // Corpo contendo exclusivamente o nome do estabelecimento (quando valor está no título)
    if (
      !/(?:r\$|brl)/i.test(cleanText) &&
      !GENERIC_TITLE_PREFIX_REGEX.test(normalizeText(cleanText))
    ) {
      const bodyOnlyCandidate = tryCandidate(cleanText);
      if (bodyOnlyCandidate) {
        return bodyOnlyCandidate;
      }
    }
  }

  // 5. Estabelecimento dentro do título após preposição ("Compra aprovada em Amazon", "Compra na Uber")
  if (cleanTitle) {
    const titlePrepRegex = /\b(?:em|na|no|para)\s+/gi;
    let titleMatch: RegExpExecArray | null;
    while ((titleMatch = titlePrepRegex.exec(cleanTitle)) !== null) {
      const slice = cleanTitle.slice(titleMatch.index + titleMatch[0].length);
      const candidate = tryCandidate(slice);
      if (candidate) {
        return candidate;
      }
    }

    // 6. Título inteiro como estabelecimento (ex.: "Amazon", "Uber", "Cafeteria Express")
    if (
      !/(?:r\$|brl)/i.test(cleanTitle) &&
      !GENERIC_TITLE_PREFIX_REGEX.test(normalizeText(cleanTitle))
    ) {
      const titleCandidate = tryCandidate(cleanTitle);
      if (titleCandidate) {
        return titleCandidate;
      }
    }
  }

  return fallback;
}
