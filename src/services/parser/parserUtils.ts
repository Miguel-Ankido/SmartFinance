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

export function cleanMerchantName(raw: string, fallback: string): string {
  let cleaned = (raw || '').trim();

  // Remove sufixos comuns de horário, status e final de cartão
  cleaned = cleaned
    .replace(/\s+(?:foi\s+)?(?:aprovad[ao]|processad[ao]|realizado|realizad[ao]|efetuad[ao]|conclu[ií]d[ao]|confirmad[ao])(?:\s+com\s+sucesso)?\b.*$/i, '')
    .replace(/\s+com\s+sucesso\b.*$/i, '')
    .replace(/\s+(?:no|com|via)\s+(?:seu\s+)?cart[aã]o.*$/i, '')
    .replace(/\s+cart[aã]o\s+(?:final|terminado\s+em|\*{2,}).*$/i, '')
    .replace(/\s+final\s+\*{0,4}\d{4}\b.*$/i, '')
    .replace(/\s+\*{2,4}\d{4}\b.*$/i, '')
    .replace(/\s+em\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s+[aà]s\s+\d{1,2}[:h]\d{2})?.*$/i, '')
    .replace(/\s+[aà]s\s+\d{1,2}[:h]\d{2}.*$/i, '')
    .replace(/\s+via\s+pix\b.*$/i, '')
    .replace(/[.,;:\-–\s]+$/g, '')
    .replace(/^[.,;:\-–\s]+/g, '')
    .trim();

  if (!cleaned || cleaned.length < 2) {
    return fallback;
  }

  return cleaned.slice(0, 60);
}
