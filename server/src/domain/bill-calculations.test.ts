import { describe, expect, it } from "vitest";
import { amountInWords, calculateBill, type BillAmountsInput, type BillLineInput } from "./bill-calculations.js";

const lines: BillLineInput[] = [
  { description: "Resin", hsnSac: "3901", quantity: "2.5", uom: "KGS", customUnit: "", rate: "10.20" },
  { description: "Packaging", hsnSac: "3923", quantity: "3", uom: "PCS", customUnit: "", rate: "4.10" },
];

const intraStateTax: BillAmountsInput = {
  discount: "1.25",
  otherCharges: "2.50",
  taxMode: "intraState",
  cgstRate: "9",
  sgstRate: "9",
  igstRate: "0",
};

describe("bill calculations", () => {
  it("uses decimal-safe line arithmetic, charges, split tax, and rupee rounding", () => {
    const result = calculateBill(lines, intraStateTax);

    expect(result.lineItems.map((line) => line.amount)).toEqual(["25.50", "12.30"]);
    expect(result.totalSaleValue).toBe("37.80");
    expect(result.taxableValue).toBe("36.55");
    expect(result.otherCharges).toBe("2.50");
    expect(result.taxableValueAfterCharges).toBe("39.05");
    expect(result.cgst).toBe("3.51");
    expect(result.sgst).toBe("3.51");
    expect(result.grandTotal).toBe("46.00");
    expect(result.roundOff).toBe("-0.07");
  });

  it("supports IGST without adding intra-state tax", () => {
    const result = calculateBill(lines, {
      ...intraStateTax,
      taxMode: "interState",
      cgstRate: "0",
      sgstRate: "0",
      igstRate: "18",
    });

    expect(result.igst).toBe("7.03");
    expect(result.cgst).toBe("0.00");
    expect(result.sgst).toBe("0.00");
  });

  it("rejects contradictory tax modes and discounts larger than sale value", () => {
    expect(() => calculateBill(lines, { ...intraStateTax, igstRate: "18" }))
      .toThrow("IGST cannot be combined");
    expect(() => calculateBill(lines, { ...intraStateTax, discount: "100" }))
      .toThrow("Discount cannot exceed");
  });

  it("spells Indian rupee and paise amounts", () => {
    expect(amountInWords("1234567.89"))
      .toBe("Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Eighty Nine Paise Only");
  });

  it("rejects totals that exceed the supported amount range after rounding", () => {
    expect(() => calculateBill(
      [{ ...lines[0], quantity: "1", rate: "999999999999.99" }],
      {
        ...intraStateTax,
        discount: "0",
        otherCharges: "0",
        cgstRate: "0",
        sgstRate: "0",
      },
    )).toThrow("Grand total exceeds the supported range");
  });
});
