import { Client } from "../models/Client.js";
import { Buyer } from "../models/Buyer.js";
import { calculateBill, type BillCalculation } from "../domain/bill-calculations.js";
import type { BillInput } from "../domain/bill-schema.js";
import { financialYearFor } from "./bill-number.js";

export class BillBuildError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "BillBuildError";
  }
}

export type BillSnapshot = {
  schemaVersion: 1;
  company: {
    legalName: string;
    tradeName: string;
    businessDescription: string;
    email: string;
    phone: string;
    address: Record<string, unknown>;
    gstin: string;
    stateCode: string;
    logoDataUrl: string;
    showLogo: boolean;
    showSignature: boolean;
    showCompanyStamp: boolean;
    bankDetails: {
      bankName: string;
      branch: string;
      accountNumber: string;
      ifsc: string;
    };
  };
  invoice: {
    billNumber: string;
    financialYear: string;
    date: string;
    reverseCharge: boolean;
  };
  buyer: Record<string, unknown>;
  otherDetails: BillInput["otherDetails"];
  lineItems: BillCalculation["lineItems"];
  tax: {
    mode: BillInput["taxMode"];
    cgstRate: string;
    sgstRate: string;
    igstRate: string;
  };
  totals: Omit<BillCalculation, "lineItems" | "otherCharges"> & {
    otherCharges?: string;
    freight?: string;
    packaging?: string;
    insurance?: string;
  };
  termsAndConditions: string;
  declaration: string;
};

export type PreparedBill = {
  snapshot: BillSnapshot;
  buyerId: string | null;
  buyerToSave: BillInput["buyer"] | null;
};

function normalizedName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

export async function prepareBill(
  clientId: string,
  billNumber: string,
  financialYear: string,
  input: BillInput,
): Promise<PreparedBill> {
  const client = await Client.findById(clientId);
  if (!client) {
    throw new BillBuildError(404, "CLIENT_NOT_FOUND", "Company profile was not found.");
  }
  if (!client.legalName || client.addresses.length === 0) {
    throw new BillBuildError(409, "PROFILE_INCOMPLETE", "Complete the company name and at least one address before generating a bill.");
  }

  const selectedAddressId = input.companyAddressId ?? client.invoicePreferences.defaultAddressId?.toString();
  const companyAddress = client.addresses.find((address) =>
    address._id.toString() === selectedAddressId);
  if (!companyAddress) {
    throw new BillBuildError(400, "INVALID_COMPANY_ADDRESS", "Select an address saved to this company profile.");
  }

  const selectedRegistrationId = input.gstRegistrationId
    ?? client.invoicePreferences.defaultGstRegistrationId?.toString();
  const registration = selectedRegistrationId
    ? client.gstRegistrations.find((item) =>
        item._id.toString() === selectedRegistrationId && item.isActive)
    : undefined;
  if (selectedRegistrationId && !registration) {
    throw new BillBuildError(400, "INVALID_GST_REGISTRATION", "Select an active GST registration saved to this company profile.");
  }

  let buyerId: string | null = null;
  let buyerToSave: BillInput["buyer"] | null = null;
  let buyerSnapshot: Record<string, unknown>;
  if (input.buyerId) {
    const buyer = await Buyer.findOne({ _id: input.buyerId, clientId });
    if (!buyer) throw new BillBuildError(404, "BUYER_NOT_FOUND", "The selected buyer was not found.");
    buyerId = buyer.id;
    const buyerData = buyer.toObject();
    buyerSnapshot = {
      name: buyerData.name,
      contactPerson: buyerData.contactPerson,
      gstin: buyerData.gstin,
      email: buyerData.email,
      phone: buyerData.phone,
      billingAddress: buyerData.billingAddress,
      shippingAddress: buyerData.shippingAddress,
      state: buyerData.state,
      stateCode: buyerData.stateCode,
      pin: buyerData.pin,
    };
  } else {
    if (!input.buyer) {
      throw new BillBuildError(400, "BUYER_REQUIRED", "Select a saved buyer or provide buyer details.");
    }
    const buyer = input.buyer;
    const existing = await Buyer.findOne({ clientId, normalizedName: normalizedName(buyer.name) });
    if (existing) {
      buyerId = existing.id;
      const existingData = existing.toObject();
      buyerSnapshot = {
        name: existingData.name,
        contactPerson: existingData.contactPerson,
        gstin: existingData.gstin,
        email: existingData.email,
        phone: existingData.phone,
        billingAddress: existingData.billingAddress,
        shippingAddress: existingData.shippingAddress,
        state: existingData.state,
        stateCode: existingData.stateCode,
        pin: existingData.pin,
      };
    } else {
      buyerToSave = buyer;
      buyerSnapshot = {
        name: buyer.name.trim().replace(/\s+/g, " "),
        contactPerson: buyer.contactPerson,
        gstin: buyer.gstin.toUpperCase(),
        email: buyer.email.toLowerCase(),
        phone: buyer.phone,
        billingAddress: buyer.billingAddress,
        shippingAddress: buyer.shippingAddress,
        state: buyer.state,
        stateCode: buyer.stateCode,
        pin: buyer.pin,
      };
    }
  }

  const calculation = calculateBill(input.lineItems, {
    discount: input.discount,
    otherCharges: input.otherCharges,
    taxMode: input.taxMode,
    cgstRate: input.cgstRate,
    sgstRate: input.sgstRate,
    igstRate: input.igstRate,
  });
  const { lineItems, ...totals } = calculation;
  const defaultContact = client.contacts.find((contact) => contact.isDefault) ?? client.contacts[0];
  const snapshot: BillSnapshot = {
    schemaVersion: 1,
    company: {
      legalName: client.legalName,
      tradeName: client.tradeName,
      businessDescription: client.businessDescription,
      email: client.companyEmail || defaultContact?.email || "",
      phone: defaultContact?.phone || "",
      address: companyAddress.toObject(),
      gstin: registration?.gstin ?? "",
      stateCode: registration?.stateCode ?? companyAddress.stateCode,
      logoDataUrl: client.logoDataUrl,
      showLogo: client.invoicePreferences.showLogo && Boolean(client.logoDataUrl),
      showSignature: client.invoicePreferences.showSignature,
      showCompanyStamp: client.invoicePreferences.showCompanyStamp,
      bankDetails: {
        bankName: client.bankDetails?.bankName ?? "",
        branch: client.bankDetails?.branch ?? "",
        accountNumber: client.bankDetails?.accountNumber ?? "",
        ifsc: client.bankDetails?.ifsc ?? "",
      },
    },
    invoice: {
      billNumber,
      financialYear,
      date: input.invoiceDate,
      reverseCharge: input.reverseCharge,
    },
    buyer: buyerSnapshot,
    otherDetails: input.otherDetails,
    lineItems,
    tax: {
      mode: input.taxMode,
      cgstRate: input.cgstRate,
      sgstRate: input.sgstRate,
      igstRate: input.igstRate,
    },
    totals,
    termsAndConditions: client.invoicePreferences.termsAndConditions,
    declaration: "The particulars in this document are recorded as provided by the issuer.",
  };

  return { snapshot, buyerId, buyerToSave };
}
