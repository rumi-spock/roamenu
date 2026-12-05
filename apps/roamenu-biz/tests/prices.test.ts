import { describe, expect, it } from 'vitest';
import { currencyDigits, parsePriceInput, priceInputText } from '@roamenu/shared-utils/prices';

describe('prices', () => {
  it('knows how many decimals a currency has', () => {
    expect(currencyDigits('EUR')).toBe(2);
    expect(currencyDigits('JPY')).toBe(0);
    expect(currencyDigits(null)).toBe(2);
    expect(currencyDigits('ZZZ')).toBe(2);
  });

  it('reads prices as owners type them', () => {
    expect(parsePriceInput('12,50', 'EUR')).toBe(1250);
    expect(parsePriceInput('12.5', 'EUR')).toBe(1250);
    expect(parsePriceInput('12', 'EUR')).toBe(1200);
    expect(parsePriceInput('1.200,00', 'EUR')).toBe(120000);
    expect(parsePriceInput('1 200', 'JPY')).toBe(1200);
    expect(parsePriceInput('1,200', 'JPY')).toBe(1200);
    expect(parsePriceInput('', 'EUR')).toBeNull();
    expect(parsePriceInput('12.50', 'JPY')).toBeUndefined();
    expect(parsePriceInput('twelve', 'EUR')).toBeUndefined();
  });

  it('shows stored prices for editing', () => {
    expect(priceInputText(1250, 'EUR')).toBe('12.50');
    expect(priceInputText(5, 'EUR')).toBe('0.05');
    expect(priceInputText(1200, 'JPY')).toBe('1200');
    expect(priceInputText(null, 'EUR')).toBe('');
    expect(parsePriceInput(priceInputText(1999, 'GBP'), 'GBP')).toBe(1999);
  });
});
