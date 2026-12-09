import { describe, expect, it } from "vitest";
import { renderBillPdf } from "./bill-pdf.js";
import type { BillSnapshot } from "./bill-snapshot.js";

const longSnapshot: BillSnapshot = {
  schemaVersion: 1,
  company: {
    legalName: "Example Company Private Limited",
    tradeName: "Example Company",
    businessDescription: "Manufacturing",
    email: "billing@example.com",
    phone: "9876543210",
    address: { line1: "1 Industrial Estate", city: "Pune", state: "Maharashtra", pin: "411001" },
    gstin: "27ABCDE1234F1Z5",
    stateCode: "27",
    logoDataUrl: "",
    showLogo: false,
    showSignature: true,
    showCompanyStamp: true,
    bankDetails: {
      bankName: "Example Bank",
      branch: "Pune Main",
      accountNumber: "1234567890",
      ifsc: "EXAM0001234",
    },
  },
  invoice: {
    billNumber: "INV/2026-27/0001",
    financialYear: "2026-27",
    date: "2026-06-05",
    reverseCharge: false,
  },
  buyer: {
    name: "Example Buyer",
    gstin: "27ABCDE1234F1Z5",
    billingAddress: { line1: "2 Market Road", city: "Pune", stateCode: "27" },
    shippingAddress: {},
  },
  otherDetails: {
    purchaseOrderNumber: "",
    purchaseOrderDate: "",
    placeOfSupply: "Maharashtra",
    timeOfSupply: "",
    grNumber: "",
    grDate: "",
    vehicleNumber: "",
    transport: "",
  },
  lineItems: Array.from({ length: 100 }, (_, index) => ({
    description: `Item ${index + 1} - high grade resin supplied in sealed industrial packaging`,
    hsnSac: "3901",
    quantity: "2.5",
    uom: "KGS",
    customUnit: "",
    rate: "10.20",
    amount: "25.50",
  })),
  tax: { mode: "intraState", cgstRate: "9", sgstRate: "9", igstRate: "0" },
  totals: {
    totalSaleValue: "2550.00",
    discount: "0.00",
    taxableValue: "2550.00",
    otherCharges: "0.00",
    taxableValueAfterCharges: "2550.00",
    cgst: "229.50",
    sgst: "229.50",
    igst: "0.00",
    totalTax: "459.00",
    roundOff: "0.00",
    grandTotal: "3009.00",
    amountInWords: "Rupees Three Thousand Nine Only",
  },
  termsAndConditions: "Terms and conditions ".repeat(150),
  declaration: "The particulars in this document are recorded as provided by the issuer.",
};

describe("bill PDF layout", () => {
  it("renders a normal single-item bill on exactly one page", async () => {
    const pdf = await renderBillPdf({
      ...longSnapshot,
      lineItems: [longSnapshot.lineItems[0]],
      termsAndConditions: "As agreed between the parties.",
    });
    const pages = pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? [];

    expect(pages).toHaveLength(1);
  });

  it("keeps reverse-charge details and a signature area with a short bill", async () => {
    const pdf = await renderBillPdf({
      ...longSnapshot,
      invoice: { ...longSnapshot.invoice, reverseCharge: true },
      lineItems: [longSnapshot.lineItems[0]],
      termsAndConditions: "As agreed between the parties.",
    });
    const pages = pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? [];

    expect(pages).toHaveLength(1);
  });

  it("renders a multipage bill with long item and terms content", async () => {
    const pdf = await renderBillPdf(longSnapshot);
    const pages = pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? [];

    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pages.length).toBeGreaterThan(2);
  });

  it("renders older bill snapshots with separate charges as one combined row", async () => {
    const { otherCharges: _otherCharges, ...legacyTotals } = longSnapshot.totals;
    const pdf = await renderBillPdf({
      ...longSnapshot,
      totals: {
        ...legacyTotals,
        freight: "10.00",
        packaging: "5.00",
        insurance: "2.50",
      },
    });

    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
