import {
  calculateNetAmount,
  calculateNetQuantity,
  detectAmountBasis,
  detectWeightBasis,
} from './net-gross.util';

describe('Net vs Gross Calculator & Detector (Inventory Net Enforcement)', () => {
  describe('detectAmountBasis', () => {
    it('detects GROSS from German inkl. MwSt / Brutto markers', () => {
      const result = detectAmountBasis({
        rawText: 'Lieferantenrechnung Metro - Preise Brutto inkl. 7% MwSt',
      });
      expect(result.basis).toBe('gross');
      expect(result.vatRatePct).toBe(7);
    });

    it('detects NET from German Netto / zzgl. MwSt markers', () => {
      const result = detectAmountBasis({
        rawText: 'Lieferschein Transgourmet - Alle Preise Netto zzgl. 19% MwSt',
      });
      expect(result.basis).toBe('net');
      expect(result.vatRatePct).toBe(19);
    });

    it('detects GROSS mathematically when line item sum matches gross total instead of net subtotal', () => {
      const result = detectAmountBasis({
        netTotal: 100,
        taxAmount: 19,
        grossTotal: 119,
        lineItemsSum: 119,
      });
      expect(result.basis).toBe('gross');
      expect(result.vatRatePct).toBe(19);
    });

    it('detects NET mathematically when line item sum matches net subtotal', () => {
      const result = detectAmountBasis({
        netTotal: 200,
        taxAmount: 14,
        grossTotal: 214,
        lineItemsSum: 200,
      });
      expect(result.basis).toBe('net');
      expect(result.vatRatePct).toBe(7);
    });
  });

  describe('calculateNetAmount', () => {
    it('converts Gross 10.70 EUR at 7% VAT to exact Net 10.00 EUR', () => {
      const calc = calculateNetAmount(10.7, 'gross', 7);
      expect(calc.netAmount).toBe(10);
      expect(calc.grossAmount).toBe(10.7);
      expect(calc.taxAmount).toBe(0.7);
      expect(calc.wasConverted).toBe(true);
    });

    it('converts Gross 11.90 EUR at 19% VAT to exact Net 10.00 EUR', () => {
      const calc = calculateNetAmount(11.9, 'gross', 19);
      expect(calc.netAmount).toBe(10);
      expect(calc.taxAmount).toBe(1.9);
      expect(calc.wasConverted).toBe(true);
    });

    it('keeps Net 10.00 EUR unchanged when basis is already net', () => {
      const calc = calculateNetAmount(10, 'net', 7);
      expect(calc.netAmount).toBe(10);
      expect(calc.grossAmount).toBe(10.7);
      expect(calc.wasConverted).toBe(false);
    });
  });

  describe('detectWeightBasis & calculateNetQuantity', () => {
    it('extracts explicit net weight and tare from German delivery description', () => {
      const detected = detectWeightBasis('Oliven Dose Bruttogewicht 3,0 kg / Netto 2,5 kg Tara 0,5 kg');
      expect(detected.extractedNetQty).toBe(2.5);
      expect(detected.extractedTare).toBe(0.5);
    });

    it('subtracts tare weight from gross weight to produce Net inventory quantity', () => {
      const calc = calculateNetQuantity(12.45, 'gross', 2.45);
      expect(calc.netQuantity).toBe(10);
      expect(calc.grossQuantity).toBe(12.45);
      expect(calc.wasConverted).toBe(true);
    });

    it('clamps Net quantity to 0 if tare exceeds gross weight', () => {
      const calc = calculateNetQuantity(1.0, 'gross', 1.5);
      expect(calc.netQuantity).toBe(0);
    });
  });
});
