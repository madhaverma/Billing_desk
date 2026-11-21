import { Decimal } from "decimal.js";

export type BillLineInput = {
  description: string;
  hsnSac: string;
  quantity: string;
  uom: string;
  customUnit: string;
  rate: string;
};

export type BillAmountsInput = {
  discount: string;
  otherCharges: string;
  taxMode: "intraState" | "interState";
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
};

export type CalculatedLineItem = BillLineInput & {
  quantity: string;
  rate: string;
  amount: string;
};

export type BillCalculation = {
  lineItems: CalculatedLineItem[];
  totalSaleValue: string;
  discount: string;
  taxableValue: string;
  otherCharges: string;
  taxableValueAfterCharges: string;
  cgst: string;
  sgst: string;
  igst: string;
  totalTax: string;
  roundOff: string;
  grandTotal: string;
  amountInWords: string;
};

const ROUNDING = Decimal.ROUND_HALF_UP;
const MAX_AMOUNT = new Decimal("999999999999.99");

function amount(value: string, field: string): Decimal {
  const parsed = new Decimal(value);
  if (!parsed.isFinite() || parsed.isNegative() || parsed.gt(MAX_AMOUNT)) {
    throw new RangeError(`${field} must be a non-negative amount within the supported range.`);
  }
  return parsed;
}

function formatAmount(value: Decimal): string {
  return value.toDecimalPlaces(2, ROUNDING).toFixed(2);
}

function wordsBelowThousand(value: number): string {
  const ones = [
    "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const words: string[] = [];
  let remainder = value;

  if (remainder >= 100) {
    words.push(ones[Math.floor(remainder / 100)], "Hundred");
    remainder %= 100;
  }
  if (remainder >= 20) {
    words.push(tens[Math.floor(remainder / 10)]);
    remainder %= 10;
  }
  if (remainder > 0) words.push(ones[remainder]);
  return words.join(" ");
}

function integerToIndianWords(value: bigint): string {
  if (value === 0n) return "Zero";
  const scales = ["Thousand", "Lakh", "Crore", "Arab", "Kharab", "Neel", "Padma", "Shankh"];
  let remainder = value;
  const groups: string[] = [];
  const lastGroup = Number(remainder % 1000n);
  remainder /= 1000n;
  if (lastGroup > 0) groups.unshift(wordsBelowThousand(lastGroup));

  for (const scale of scales) {
    if (remainder === 0n) break;
    const group = Number(remainder % 100n);
    remainder /= 100n;
    if (group > 0) groups.unshift(`${wordsBelowThousand(group)} ${scale}`);
  }

  if (remainder > 0n) throw new RangeError("Amount is too large to convert to words.");
  return groups.join(" ");
}

export function amountInWords(value: string): string {
  const rounded = new Decimal(value).toDecimalPlaces(2, ROUNDING).toFixed(2);
  const [rupeesText, paiseText] = rounded.split(".");
  const rupees = BigInt(rupeesText);
  const paise = Number(paiseText);
  const words = `Rupees ${integerToIndianWords(rupees)}`;
  return `${words}${paise ? ` and ${integerToIndianWords(BigInt(paise))} Paise` : ""} Only`;
}

export function calculateBill(
  lines: BillLineInput[],
  input: BillAmountsInput,
): BillCalculation {
  const lineItems = lines.map((line) => {
    const quantity = amount(line.quantity, "Quantity");
    if (quantity.isZero()) throw new RangeError("Quantity must be greater than zero.");
    const rate = amount(line.rate, "Rate");
    const lineAmount = quantity.mul(rate).toDecimalPlaces(2, ROUNDING);
    if (lineAmount.gt(MAX_AMOUNT)) throw new RangeError("Line amount exceeds the supported range.");
    return {
      ...line,
      quantity: quantity.toString(),
      rate: rate.toString(),
      amount: formatAmount(lineAmount),
    };
  });

  const totalSaleValue = lineItems.reduce(
    (total, line) => total.plus(line.amount),
    new Decimal(0),
  );
  if (totalSaleValue.gt(MAX_AMOUNT)) {
    throw new RangeError("Total sale value exceeds the supported range.");
  }
  const discount = amount(input.discount, "Discount");
  if (discount.gt(totalSaleValue)) throw new RangeError("Discount cannot exceed total sale value.");
  const otherCharges = amount(input.otherCharges, "Packaging / Insurance Charges");
  const taxableGoods = totalSaleValue.minus(discount);
  const taxableValue = taxableGoods.toDecimalPlaces(2, ROUNDING);
  const taxableValueAfterCharges = taxableGoods.plus(otherCharges)
    .toDecimalPlaces(2, ROUNDING);
  if (taxableValueAfterCharges.gt(MAX_AMOUNT)) {
    throw new RangeError("Taxable value after charges exceeds the supported range.");
  }
  const cgstRate = amount(input.cgstRate, "CGST rate");
  const sgstRate = amount(input.sgstRate, "SGST rate");
  const igstRate = amount(input.igstRate, "IGST rate");

  if (input.taxMode === "intraState" && !igstRate.isZero()) {
    throw new RangeError("IGST cannot be combined with CGST/SGST.");
  }
  if (input.taxMode === "interState" && (!cgstRate.isZero() || !sgstRate.isZero())) {
    throw new RangeError("CGST/SGST cannot be combined with IGST.");
  }

  const cgst = input.taxMode === "intraState"
    ? taxableValueAfterCharges.mul(cgstRate).div(100).toDecimalPlaces(2, ROUNDING)
    : new Decimal(0);
  const sgst = input.taxMode === "intraState"
    ? taxableValueAfterCharges.mul(sgstRate).div(100).toDecimalPlaces(2, ROUNDING)
    : new Decimal(0);
  const igst = input.taxMode === "interState"
    ? taxableValueAfterCharges.mul(igstRate).div(100).toDecimalPlaces(2, ROUNDING)
    : new Decimal(0);
  const totalTax = cgst.plus(sgst).plus(igst);
  const beforeRoundOff = taxableValueAfterCharges.plus(totalTax);
  const grandTotal = beforeRoundOff.toDecimalPlaces(0, ROUNDING);
  if (grandTotal.gt(MAX_AMOUNT)) {
    throw new RangeError("Grand total exceeds the supported range.");
  }
  const roundOff = grandTotal.minus(beforeRoundOff);
  const grandTotalText = formatAmount(grandTotal);

  return {
    lineItems,
    totalSaleValue: formatAmount(totalSaleValue),
    discount: formatAmount(discount),
    taxableValue: formatAmount(taxableValue),
    otherCharges: formatAmount(otherCharges),
    taxableValueAfterCharges: formatAmount(taxableValueAfterCharges),
    cgst: formatAmount(cgst),
    sgst: formatAmount(sgst),
    igst: formatAmount(igst),
    totalTax: formatAmount(totalTax),
    roundOff: formatAmount(roundOff),
    grandTotal: grandTotalText,
    amountInWords: amountInWords(grandTotalText),
  };
}
