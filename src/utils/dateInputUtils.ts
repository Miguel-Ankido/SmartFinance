const WEEKDAY_NAMES = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

const MONTH_NAMES_LOWER = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

export function formatDateInput(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()}`;
}

/**
 * Aplica máscara DD/MM/AAAA conforme o usuário digita apenas números.
 */
export function applyDateInputMask(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) {
    return digits;
  }
  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Converte DD/MM/AAAA em timestamp validando estritamente a data de calendário
 * (rejeita datas inexistentes como 31/02/2026 ou meses > 12).
 */
export function parseStrictDateInput(
  dateStr: string,
  referenceTimestamp?: number,
): number | null {
  const match = (dateStr || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) {
    return null;
  }

  const day = Number.parseInt(match[1], 10);
  const monthIndex = Number.parseInt(match[2], 10) - 1;
  const year = Number.parseInt(match[3], 10);

  if (year < 2000 || year > 2100 || monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) {
    return null;
  }

  const ref =
    typeof referenceTimestamp === 'number' && Number.isFinite(referenceTimestamp)
      ? new Date(referenceTimestamp)
      : new Date();

  const parsed = new Date(
    year,
    monthIndex,
    day,
    ref.getHours(),
    ref.getMinutes(),
    ref.getSeconds(),
  );

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== monthIndex ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed.getTime();
}

export function shiftDateStringByDays(dateStr: string, deltaDays: number): string {
  const parsedTs = parseStrictDateInput(dateStr);
  const base = parsedTs !== null ? new Date(parsedTs) : new Date();
  base.setDate(base.getDate() + deltaDays);
  return formatDateInput(base);
}

export function formatFriendlyDatePreview(dateStr: string): string | null {
  const parsedTs = parseStrictDateInput(dateStr);
  if (parsedTs === null) {
    return null;
  }
  const d = new Date(parsedTs);
  const weekday = WEEKDAY_NAMES[d.getDay()] || '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = MONTH_NAMES_LOWER[d.getMonth()] || '';
  return `${weekday}, ${day} de ${month} de ${d.getFullYear()}`;
}
