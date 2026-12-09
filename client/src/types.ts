export type UserRole = "admin" | "client";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  clientId: string | null;
  onboardingCompleted: boolean;
  bankDetailsCompleted: boolean;
  mustChangePassword: boolean;
};

export type ApiErrorBody = {
  error?: {
    code?: string;
    message?: string;
  };
};

export type Address = {
  _id?: string;
  label: string;
  type: "registered" | "factory" | "warehouse" | "billing" | "dispatch" | "other";
  line1: string;
  line2: string;
  area: string;
  city: string;
  state: string;
  stateCode: string;
  pin: string;
  country: string;
  isDefault: boolean;
};

export type Contact = {
  _id?: string;
  name: string;
  designation: string;
  phone: string;
  email: string;
  contactType: "primary" | "accounts" | "sales" | "other";
  isDefault: boolean;
};

export type GstRegistration = {
  _id?: string;
  gstin: string;
  state: string;
  stateCode: string;
  addressId: string | null;
  registrationType: string;
  isActive: boolean;
  isDefault: boolean;
};

export type InvoicePreferences = {
  billPrefix: string;
  startingSequence: number;
  defaultPaymentTerms: string;
  termsAndConditions: string;
  showLogo: boolean;
  showSignature: boolean;
  showCompanyStamp: boolean;
  defaultAddressId: string | null;
  defaultGstRegistrationId: string | null;
};

export type BankDetails = {
  bankName: string;
  branch: string;
  accountNumber: string;
  ifsc: string;
};

export type ClientProfile = {
  _id: string;
  legalName: string;
  tradeName: string;
  businessDescription: string;
  companyEmail: string;
  website: string;
  logoDataUrl: string;
  contacts: Contact[];
  addresses: Address[];
  gstRegistrations: GstRegistration[];
  invoicePreferences: InvoicePreferences;
  bankDetails: BankDetails;
};

export type BuyerAddress = {
  line1: string;
  line2: string;
  area: string;
  city: string;
  state: string;
  stateCode: string;
  pin: string;
  country: string;
};

export type Buyer = {
  _id: string;
  name: string;
  contactPerson: string;
  gstin: string;
  email: string;
  phone: string;
  billingAddress: BuyerAddress;
  shippingAddress: BuyerAddress;
  state: string;
  stateCode: string;
  pin: string;
  notes: string;
};

export type BillLineInput = {
  description: string;
  hsnSac: string;
  quantity: string;
  uom: "KGS" | "PCS" | "NOS" | "MTR" | "LTR" | "BOX" | "BAG" | "TON" | "CUSTOM";
  customUnit: string;
  rate: string;
  amount?: string;
};

export type BillInput = {
  billNumber?: string;
  buyerId?: string;
  buyer?: Partial<Buyer> & { name: string };
  invoiceDate: string;
  reverseCharge: boolean;
  companyAddressId?: string;
  gstRegistrationId?: string;
  otherDetails: {
    purchaseOrderNumber: string;
    purchaseOrderDate: string;
    placeOfSupply: string;
    timeOfSupply: string;
    grNumber: string;
    grDate: string;
    vehicleNumber: string;
    transport: string;
  };
  lineItems: BillLineInput[];
  discount: string;
  otherCharges: string;
  taxMode: "intraState" | "interState";
  cgstRate: string;
  sgstRate: string;
  igstRate: string;
};

export type BillSnapshot = {
  schemaVersion: number;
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
    bankDetails?: BankDetails;
  };
  invoice: {
    billNumber: string;
    financialYear: string;
    date: string;
    reverseCharge: boolean;
  };
  buyer: Record<string, unknown>;
  otherDetails: BillInput["otherDetails"];
  lineItems: Required<BillLineInput>[];
  tax: {
    mode: BillInput["taxMode"];
    cgstRate: string;
    sgstRate: string;
    igstRate: string;
  };
  totals: {
    totalSaleValue: string;
    discount: string;
    taxableValue: string;
    otherCharges?: string;
    freight?: string;
    packaging?: string;
    insurance?: string;
    taxableValueAfterCharges: string;
    cgst: string;
    sgst: string;
    igst: string;
    totalTax: string;
    roundOff: string;
    grandTotal: string;
    amountInWords: string;
  };
  termsAndConditions: string;
  declaration: string;
};
