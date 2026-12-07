import {
  applyDateInputMask,
  formatDateInput,
  formatFriendlyDatePreview,
  parseStrictDateInput,
  shiftDateStringByDays,
} from '../src/utils/dateInputUtils';

describe('dateInputUtils', () => {
  it('masks numeric input into DD/MM/AAAA', () => {
    expect(applyDateInputMask('07')).toBe('07');
    expect(applyDateInputMask('0712')).toBe('07/12');
    expect(applyDateInputMask('07122026')).toBe('07/12/2026');
    expect(applyDateInputMask('07/12/202699')).toBe('07/12/2026');
  });

  it('parses valid calendar dates and rejects invalid ones', () => {
    const refTs = new Date(2026, 11, 7, 14, 30, 0).getTime();
    const parsed = parseStrictDateInput('05/12/2026', refTs);
    expect(parsed).not.toBeNull();
    const d = new Date(parsed!);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(5);
    expect(d.getHours()).toBe(14);
    expect(d.getMinutes()).toBe(30);

    // Reject impossible calendar dates (no silent overflow into March)
    expect(parseStrictDateInput('31/02/2026')).toBeNull();
    expect(parseStrictDateInput('29/02/2026')).toBeNull();
    expect(parseStrictDateInput('29/02/2024')).not.toBeNull(); // leap year
    expect(parseStrictDateInput('15/13/2026')).toBeNull();
    expect(parseStrictDateInput('07/12')).toBeNull();
  });

  it('shifts dates across month boundaries and formats friendly preview', () => {
    expect(shiftDateStringByDays('01/12/2026', -1)).toBe('30/11/2026');
    expect(shiftDateStringByDays('31/12/2026', 1)).toBe('01/01/2027');
    expect(formatDateInput(new Date(2026, 11, 7))).toBe('07/12/2026');
    expect(formatFriendlyDatePreview('07/12/2026')).toBe('Segunda-feira, 07 de dezembro de 2026');
    expect(formatFriendlyDatePreview('31/02/2026')).toBeNull();
  });
});
