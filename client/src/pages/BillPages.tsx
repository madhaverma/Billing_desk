import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, Download, Eye, FileCheck2, FileText, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, apiUrl } from "../lib/api";
import type { BillInput, BillLineInput, BillSnapshot, Buyer, BuyerAddress, ClientProfile } from "../types";
import { EmptyState, ErrorNotice, formatCurrency, formatDate, LoadingState, PageHeader, SectionHeading } from "../components/ui";

type DraftBillRecord = {
  id: string;
  billNumber: null;
  buyerId: string | null;
  status: "draft";
  currentVersion: 0;
  selectedVersion: 0;
  draftData: DraftBillForm;
};

type GeneratedBillRecord = {
  id: string;
  billNumber: string;
  buyerId: string | null;
  status: "issued" | "void";
  currentVersion: number;
  selectedVersion: number;
  snapshot: BillSnapshot;
};

type BillRecord = DraftBillRecord | GeneratedBillRecord;

type BillVersion = {
  versionNumber: number;
  changedBy: string;
  changeSummary: string;
  createdAt: string;
};

type BillListRow = {
  id: string;
  billNumber: string | null;
  buyerName: string;
  billDate: string;
  taxableValue: string;
  taxAmount: string;
  grandTotal: string;
  lastUpdatedAt: string;
  currentVersion: number;
  status: "draft" | "issued" | "void";
};

type Pagination = { page: number; limit: number; total: number; pages: number };

type NewBuyerDraft = Pick<Buyer, "name" | "gstin"> & {
  billingAddress: BuyerAddress;
};

type BillForm = Omit<BillInput, "buyer" | "buyerId"> & {
  buyerId: string;
  newBuyerMode: boolean;
  newBuyer: NewBuyerDraft;
};

type DraftBillForm = Omit<BillForm, "otherCharges"> & {
  otherCharges?: string;
  freight?: string;
  packaging?: string;
  insurance?: string;
};

function combineLegacyCharges(...values: Array<string | undefined>): string {
  const scale = 10000n;
  const total = values.reduce((sum, value) => {
    const [whole = "0", fraction = ""] = (value || "0").split(".");
    if (!/^\d+$/.test(whole) || !/^\d{0,4}$/.test(fraction)) return sum;
    return sum + BigInt(whole) * scale + BigInt(fraction.padEnd(4, "0") || "0");
  }, 0n);
  const whole = total / scale;
  const fraction = String(total % scale).padStart(4, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

const emptyBuyer = (): NewBuyerDraft => ({
  name: "",
  gstin: "",
  billingAddress: {
    line1: "",
    line2: "",
    area: "",
    city: "",
    state: "",
    stateCode: "",
    pin: "",
    country: "India",
  },
});

function blankLine(): BillLineInput {
  return { description: "", hsnSac: "", quantity: "1", uom: "PCS", customUnit: "", rate: "" };
}

function newBillForm(profile?: ClientProfile): BillForm {
  return {
    buyerId: "",
    newBuyerMode: false,
    newBuyer: emptyBuyer(),
    invoiceDate: new Date().toISOString().slice(0, 10),
    reverseCharge: false,
    companyAddressId: profile?.invoicePreferences.defaultAddressId
      ?? profile?.addresses.find((address) => address.isDefault)?._id
      ?? undefined,
    gstRegistrationId: profile?.invoicePreferences.defaultGstRegistrationId
      ?? profile?.gstRegistrations.find((registration) => registration.isDefault && registration.isActive)?._id
      ?? undefined,
    otherDetails: {
      purchaseOrderNumber: "",
      purchaseOrderDate: "",
      placeOfSupply: "",
      timeOfSupply: "",
      grNumber: "",
      grDate: "",
      vehicleNumber: "",
      transport: "",
    },
    lineItems: [blankLine()],
    billNumber: "",
    discount: "0",
    otherCharges: "0",
    taxMode: "intraState",
    cgstRate: "0",
    sgstRate: "0",
    igstRate: "0",
  };
}

function formFromRecord(record: BillRecord): BillForm {
  if (record.status === "draft") return formFromDraft(record.draftData);
  const { snapshot } = record;
  return {
    buyerId: record.buyerId ?? "",
    billNumber: record.billNumber,
    newBuyerMode: false,
    newBuyer: emptyBuyer(),
    invoiceDate: snapshot.invoice.date,
    reverseCharge: snapshot.invoice.reverseCharge,
    otherDetails: { ...snapshot.otherDetails },
    lineItems: snapshot.lineItems.map(({ description, hsnSac, quantity, uom, customUnit, rate }) => ({
      description,
      hsnSac,
      quantity,
      uom,
      customUnit,
      rate,
    })),
    discount: snapshot.totals.discount,
    otherCharges: snapshot.totals.otherCharges
      ?? combineLegacyCharges(snapshot.totals.freight, snapshot.totals.packaging, snapshot.totals.insurance),
    taxMode: snapshot.tax.mode,
    cgstRate: snapshot.tax.cgstRate,
    sgstRate: snapshot.tax.sgstRate,
    igstRate: snapshot.tax.igstRate,
  };
}

function formFromDraft(draftData: DraftBillForm): BillForm {
  const defaults = newBillForm();
  const { freight, packaging, insurance, ...draftFields } = draftData;
  return {
    ...defaults,
    ...draftFields,
    otherCharges: draftData.otherCharges
      ?? combineLegacyCharges(freight, packaging, insurance),
    newBuyer: {
      ...defaults.newBuyer,
      ...draftData.newBuyer,
      billingAddress: {
        ...defaults.newBuyer.billingAddress,
        ...draftData.newBuyer.billingAddress,
      },
    },
    otherDetails: { ...defaults.otherDetails, ...draftData.otherDetails },
    lineItems: draftData.lineItems.length
      ? draftData.lineItems.map((line) => ({ ...blankLine(), ...line }))
      : defaults.lineItems,
  };
}

function toApiInput(form: BillForm): BillInput {
  const {
    newBuyerMode,
    newBuyer,
    buyerId,
    lineItems,
    ...billFields
  } = form;
  const lines = lineItems.map(({ amount: _amount, ...line }) => line);
  if (newBuyerMode) {
    return {
      ...billFields,
      lineItems: lines,
      buyer: {
        ...newBuyer,
        state: newBuyer.billingAddress.state,
        stateCode: newBuyer.billingAddress.stateCode,
        pin: newBuyer.billingAddress.pin,
      },
    };
  }
  return {
    ...billFields,
    lineItems: lines,
    buyerId,
  };
}

export function BillsPage() {
  const [bills, setBills] = useState<BillListRow[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: 25, total: 0, pages: 0 });
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deletingBillId, setDeletingBillId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page), limit: "25", status });
    if (query.trim()) params.set("q", query.trim());
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    try {
      const result = await api<{ bills: BillListRow[]; pagination: Pagination }>(`/client/bills?${params}`);
      setBills(result.bills);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Bills could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [page, query, status, from, to]);

  useEffect(() => { void load(); }, [load]);

  async function deleteBill(bill: BillListRow) {
    const billLabel = bill.billNumber ?? "this draft";
    if (!window.confirm(`Permanently delete ${billLabel} and all its saved versions? This cannot be undone. An audit event will be retained.`)) return;

    setDeletingBillId(bill.id);
    setError("");
    setNotice("");
    try {
      await api<void>(`/client/bills/${bill.id}`, { method: "DELETE" });
      setNotice(`${billLabel} and its saved versions were permanently deleted.`);
      if (bills.length === 1 && page > 1) {
        setPage((current) => current - 1);
      } else {
        await load();
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Bill could not be deleted.");
    } finally {
      setDeletingBillId("");
    }
  }

  function clearFilters() {
    setQuery("");
    setStatus("all");
    setFrom("");
    setTo("");
    setPage(1);
  }

  const hasFilters = Boolean(query || status !== "all" || from || to);
  return (
    <div className="page-stack">
      <PageHeader
        title="Bills"
        description="Find bills and drafts, resume unfinished work, or download a generated bill."
        action={<Link className="button button--primary" to="/app/bills/new"><Plus size={17} />Create a bill</Link>}
      />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {notice && <div className="notice notice--success" role="status">{notice}</div>}
      <section className="surface-panel">
        <div className="filter-toolbar bill-filter-toolbar">
          <label className="search-field">
            <Search aria-hidden="true" size={18} />
            <span className="sr-only">Search bills</span>
            <input
              type="search"
              placeholder="Search invoice number or buyer"
              value={query}
              onChange={(event) => { setPage(1); setQuery(event.target.value); }}
            />
          </label>
          <label className="select-filter">
            <span className="sr-only">Bill status</span>
            <select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
              <option value="all">All bills</option>
              <option value="draft">Draft</option>
              <option value="issued">Issued</option>
              <option value="void">Void</option>
            </select>
          </label>
          <label className="date-filter">
            <span>From</span>
            <input type="date" value={from} max={to || undefined} onChange={(event) => { setPage(1); setFrom(event.target.value); }} />
          </label>
          <label className="date-filter">
            <span>To</span>
            <input type="date" value={to} min={from || undefined} onChange={(event) => { setPage(1); setTo(event.target.value); }} />
          </label>
          {hasFilters && <button className="button button--small button--secondary" type="button" onClick={clearFilters}>Clear filters</button>}
          <span className="result-count">{pagination.total} {pagination.total === 1 ? "bill" : "bills"}</span>
        </div>
        {loading ? <LoadingState label="Loading bills" /> : bills.length === 0 ? (
          <EmptyState
            title={hasFilters ? "No bills match these filters" : "No bills have been created"}
            description={hasFilters ? "Try a different search or date range." : "Create your first bill when your company profile and buyer details are ready."}
            action={hasFilters
              ? <button className="button button--secondary" type="button" onClick={clearFilters}>Clear filters</button>
              : <Link className="button button--secondary" to="/app/bills/new"><FileText size={16} />Create your first bill</Link>}
          />
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Invoice No. :</th><th>Buyer</th><th>Bill date</th><th>Taxable value</th><th>Tax</th><th>Grand total</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {bills.map((bill) => (
                    <tr key={bill.id}>
                      <td data-label="Bill">
                        <Link className="table-link" to={bill.status === "draft" ? `/app/bills/${bill.id}/edit` : `/app/bills/${bill.id}`}>
                          {bill.billNumber ?? "Draft"}
                        </Link>
                        <span className="table-secondary">
                          {bill.status === "draft" ? "Not generated" : `v${bill.currentVersion}`} · Updated {formatDate(bill.lastUpdatedAt)}
                        </span>
                      </td>
                      <td data-label="Buyer"><span className="table-primary">{bill.buyerName || "Buyer not selected"}</span></td>
                      <td data-label="Bill date">{bill.billDate ? formatDate(bill.billDate) : "—"}</td>
                      <td data-label="Taxable value" className="numeric-cell">{bill.status === "draft" ? "—" : formatCurrency(bill.taxableValue)}</td>
                      <td data-label="Tax" className="numeric-cell">{bill.status === "draft" ? "—" : formatCurrency(bill.taxAmount)}</td>
                      <td data-label="Grand total" className="numeric-cell numeric-cell--strong">{bill.status === "draft" ? "—" : formatCurrency(bill.grandTotal)}</td>
                      <td data-label="Status"><span className={`status-pill status-pill--${bill.status === "issued" ? "success" : "neutral"}`}><span />{bill.status === "issued" ? "Issued" : bill.status === "draft" ? "Draft" : "Void"}</span></td>
                      <td className="table-action">
                        <span className="row-actions">
                          {bill.status === "draft" ? (
                            <Link className="icon-link" to={`/app/bills/${bill.id}/edit`} aria-label="Resume draft"><Pencil size={16} /></Link>
                          ) : (
                            <>
                              <Link className="icon-link" to={`/app/bills/${bill.id}`} aria-label={`View ${bill.billNumber}`}><Eye size={16} /></Link>
                              <Link className="icon-link" to={`/app/bills/${bill.id}/print`} aria-label={`Print ${bill.billNumber}`}><Printer size={16} /></Link>
                              <a className="icon-link" href={apiUrl(`/client/bills/${bill.id}/pdf/download`)} aria-label={`Download PDF for ${bill.billNumber}`}><Download size={16} /></a>
                            </>
                          )}
                          <button
                            className="icon-link icon-link--danger"
                            type="button"
                            aria-label={`Delete ${bill.billNumber ?? "draft"}`}
                            title="Delete bill"
                            disabled={Boolean(deletingBillId)}
                            onClick={() => void deleteBill(bill)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pagination.pages > 1 && (
              <div className="pagination-bar">
                <span>Showing {(pagination.page - 1) * pagination.limit + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}</span>
                <div>
                  <button className="button button--small button--secondary" type="button" disabled={pagination.page <= 1} onClick={() => setPage((current) => current - 1)}><ArrowLeft size={14} />Previous</button>
                  <span className="page-count">Page {pagination.page} of {pagination.pages}</span>
                  <button className="button button--small button--secondary" type="button" disabled={pagination.page >= pagination.pages} onClick={() => setPage((current) => current + 1)}>Next<ArrowUpRight size={14} /></button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export function BillEditorPage() {
  const { billId } = useParams();
  const navigate = useNavigate();
  const editing = Boolean(billId);
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [form, setForm] = useState<BillForm>(() => newBillForm());
  const [billStatus, setBillStatus] = useState<"new" | BillRecord["status"]>("new");
  const [preview, setPreview] = useState<BillSnapshot | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      setBillStatus("new");
      setShowPreview(false);
      try {
        const [profileResult, buyerResult] = await Promise.all([
          api<{ profile: ClientProfile }>("/client/profile"),
          api<{ buyers: Buyer[] }>("/client/buyers?limit=100"),
        ]);
        if (!active) return;
        setProfile(profileResult.profile);
        setBuyers(buyerResult.buyers);
        if (billId) {
          const { bill } = await api<{ bill: BillRecord }>(`/client/bills/${billId}`);
          if (!active) return;
          setBillStatus(bill.status);
          setForm(formFromRecord(bill));
        } else {
          setForm(newBillForm(profileResult.profile));
        }
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : "Bill details could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [billId]);

  function updateForm<K extends keyof BillForm>(key: K, value: BillForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setPreview(null);
  }

  function updateLine(index: number, key: keyof BillLineInput, value: string) {
    setForm((current) => ({
      ...current,
      lineItems: current.lineItems.map((line, row) => row === index ? { ...line, [key]: value } : line),
    }));
    setPreview(null);
  }

  function updateOtherDetail(key: keyof BillInput["otherDetails"], value: string) {
    setForm((current) => ({ ...current, otherDetails: { ...current.otherDetails, [key]: value } }));
    setPreview(null);
  }

  function updateNewBuyerAddress(key: keyof BuyerAddress, value: string) {
    setForm((current) => ({
      ...current,
      newBuyer: {
        ...current.newBuyer,
        billingAddress: { ...current.newBuyer.billingAddress, [key]: value },
      },
    }));
    setPreview(null);
  }

  async function getPreview() {
    if ((billStatus === "new" || billStatus === "draft") && !form.billNumber?.trim()) {
      setError("Enter an invoice number before reviewing the bill.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const input = toApiInput(form);
      const path = editing && billStatus !== "draft" ? `/client/bills/${billId}/preview` : "/client/bills/preview";
      const result = await api<{ snapshot: BillSnapshot }>(path, {
        method: "POST",
        body: JSON.stringify(input),
      });
      setPreview(result.snapshot);
      setShowPreview(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Bill preview could not be prepared.");
      setShowPreview(false);
    } finally {
      setBusy(false);
    }
  }

  async function saveBill() {
    if ((billStatus === "new" || billStatus === "draft") && !form.billNumber?.trim()) {
      setError("Enter an invoice number before generating the bill.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const input = toApiInput(form);
      const result = billStatus === "draft"
        ? await api<{ bill: { id: string } }>(`/client/bills/${billId}/generate`, {
            method: "POST",
            body: JSON.stringify(input),
          })
        : editing
        ? await api<{ bill: { id: string } }>(`/client/bills/${billId}`, {
            method: "PATCH",
            body: JSON.stringify({ summary: "Bill updated", bill: input }),
          })
        : await api<{ bill: { id: string } }>("/client/bills", {
            method: "POST",
            body: JSON.stringify(input),
          });
      navigate(`/app/bills/${result.bill.id}`, { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Bill could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    setBusy(true);
    setError("");
    try {
      const isExistingDraft = billStatus === "draft" && billId;
      const result = await api<{ bill: { id: string } }>(
        isExistingDraft ? `/client/bills/${billId}/draft` : "/client/bills/drafts",
        {
          method: isExistingDraft ? "PATCH" : "POST",
          body: JSON.stringify(form),
        },
      );
      setBillStatus("draft");
      setPreview(null);
      setShowPreview(false);
      if (!billId) navigate(`/app/bills/${result.bill.id}/edit`, { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Draft could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState label={editing ? "Loading bill for editing" : "Preparing a new bill"} />;
  if (!profile) return <div className="page-stack"><PageHeader title={editing ? "Edit bill" : "Create a bill"} /><ErrorNotice message={error || "Company profile could not be loaded."} /></div>;

  if (showPreview && preview) {
    return (
      <div className="page-stack">
        <PageHeader
          title={billStatus === "draft" ? "Review bill draft" : editing ? "Review bill changes" : "Review bill"}
          description="Check the company, buyer, line items, and totals before generating or saving."
          action={
            <div className="button-row">
              <button className="button button--secondary" type="button" onClick={() => setShowPreview(false)}><ArrowLeft size={16} />Back to bill form</button>
              {(billStatus === "new" || billStatus === "draft") && (
                <button className="button button--secondary" type="button" disabled={busy} onClick={() => void saveDraft()}>
                  {busy ? "Saving draft…" : "Save as draft"}
                </button>
              )}
              <button className="button button--primary" type="button" disabled={busy} onClick={() => void saveBill()}>
                {busy ? "Saving…" : billStatus === "draft" || billStatus === "new" ? "Generate bill" : "Save new version"}{busy ? null : <Check size={17} />}
              </button>
            </div>
          }
        />
        {error && <ErrorNotice message={error} />}
        <InvoicePreview snapshot={preview} />
        <div className="review-actions">
          <button className="button button--secondary" type="button" onClick={() => setShowPreview(false)}><ArrowLeft size={16} />Make changes</button>
        </div>
      </div>
    );
  }

  const defaultCompanyAddress = profile.addresses.find((address) => address._id === form.companyAddressId)
    ?? profile.addresses.find((address) => address.isDefault)
    ?? profile.addresses[0];
  return (
    <div className="page-stack">
      <PageHeader
        title={billStatus === "draft" ? "Edit bill draft" : editing ? "Edit bill" : "Create a bill"}
        description={billStatus === "draft"
          ? "Continue this draft and enter its invoice number before generating."
          : editing
            ? "Your changes will be saved as a new, immutable bill version."
            : "Enter the bill details and review the calculated totals before generating it."}
        action={
          <div className="button-row">
            <Link className="button button--secondary" to={editing ? billStatus === "draft" ? "/app/bills" : `/app/bills/${billId}` : "/app/bills"}><ArrowLeft size={16} />Cancel</Link>
            {(billStatus === "new" || billStatus === "draft") && (
              <button className="button button--secondary" type="button" disabled={busy} onClick={() => void saveDraft()}>
                {busy ? "Saving draft…" : "Save as draft"}
              </button>
            )}
            <button className="button button--primary" type="button" disabled={busy} onClick={() => void getPreview()}>
              {busy ? "Preparing preview…" : billStatus === "new" || billStatus === "draft" ? "Review & generate" : "Review changes"}<ArrowRight size={17} />
            </button>
          </div>
        }
      />
      {error && <ErrorNotice message={error} />}
      <div className="editor-layout">
        <div className="editor-main surface-panel form-panel bill-editor-panel">
          <section className="bill-editor-section">
            <SectionHeading title="Bill details" />
            <div className="form-grid">
              <Field label="Bill date" type="date" required value={form.invoiceDate} onChange={(value) => updateForm("invoiceDate", value)} />
              {(billStatus === "new" || billStatus === "draft") && (
                <Field label="Invoice No. :" required value={form.billNumber ?? ""} onChange={(value) => updateForm("billNumber", value)} maxLength={80} />
              )}
              {!editing && (
                <>
                  <SelectField
                    label="Company address"
                    required
                    value={form.companyAddressId ?? ""}
                    options={profile.addresses.map((address) => ({ value: address._id ?? "", label: address.label }))}
                    onChange={(value) => updateForm("companyAddressId", value || undefined)}
                  />
                  <SelectField
                    label="GST registration"
                    value={form.gstRegistrationId ?? ""}
                    options={[
                      { value: "", label: "No GST registration" },
                      ...profile.gstRegistrations.filter((registration) => registration.isActive).map((registration) => ({
                        value: registration._id ?? "",
                        label: `${registration.gstin} · ${registration.state}`,
                      })),
                    ]}
                    onChange={(value) => updateForm("gstRegistrationId", value || undefined)}
                  />
                </>
              )}
              {editing && <p className="form-helper form-grid__wide">Seller details remain tied to the original bill snapshot.</p>}
              {(billStatus === "new" || billStatus === "draft") && <p className="form-helper form-grid__wide">Enter your unique invoice number. Duplicate invoice numbers are rejected.</p>}
            </div>
          </section>

          <section className="bill-editor-section">
            <SectionHeading title="Buyer" action={<Link className="text-link" to="/app/buyers">Manage buyers <ArrowRight size={15} /></Link>} />
            <div className="choice-row">
              <label className="radio-card">
                <input type="radio" name="buyer-mode" checked={!form.newBuyerMode} onChange={() => { updateForm("newBuyerMode", false); updateForm("buyerId", ""); }} />
                <span>Choose a saved buyer</span>
              </label>
              <label className="radio-card">
                <input type="radio" name="buyer-mode" checked={form.newBuyerMode} onChange={() => { updateForm("newBuyerMode", true); updateForm("buyerId", ""); }} />
                <span>Add buyer details</span>
              </label>
            </div>
            {form.newBuyerMode ? (
              <div className="form-grid">
                <Field label="Company name" required value={form.newBuyer.name} onChange={(value) => setForm((current) => ({ ...current, newBuyer: { ...current.newBuyer, name: value } }))} />
                <Field label="GSTIN" value={form.newBuyer.gstin} onChange={(value) => setForm((current) => ({ ...current, newBuyer: { ...current.newBuyer, gstin: value.toUpperCase() } }))} maxLength={15} />
                <fieldset className="address-fields form-grid__wide">
                  <legend>Billing address <span className="required-mark">*</span></legend>
                  <div className="form-grid form-grid--nested">
                    <Field label="Billing address line 1" required value={form.newBuyer.billingAddress.line1} onChange={(value) => updateNewBuyerAddress("line1", value)} />
                    <Field label="Billing address city" required value={form.newBuyer.billingAddress.city} onChange={(value) => updateNewBuyerAddress("city", value)} />
                    <Field label="Billing address state" required value={form.newBuyer.billingAddress.state} onChange={(value) => updateNewBuyerAddress("state", value)} />
                    <Field label="Billing address state code" value={form.newBuyer.billingAddress.stateCode} onChange={(value) => updateNewBuyerAddress("stateCode", value)} maxLength={4} />
                    <Field label="Billing address PIN code" value={form.newBuyer.billingAddress.pin} onChange={(value) => updateNewBuyerAddress("pin", value)} maxLength={12} />
                  </div>
                </fieldset>
              </div>
            ) : buyers.length > 0 ? (
              <SelectField
                label="Saved buyer"
                required
                value={form.buyerId}
                options={[{ value: "", label: "Select a buyer" }, ...buyers.map((buyer) => ({ value: buyer._id, label: buyer.name }))]}
                onChange={(value) => updateForm("buyerId", value)}
              />
            ) : (
              <div className="empty-buyer">
                <p>No saved buyers are available yet.</p>
                <Link className="button button--secondary" to="/app/buyers"><Plus size={16} />Add a buyer</Link>
              </div>
            )}
          </section>

          <section className="bill-editor-section">
            <SectionHeading title="Goods and services" />
            <div className="line-items">
              {form.lineItems.map((line, index) => (
                <fieldset className="line-item" key={`line-${index}`}>
                  <legend>Item {index + 1}</legend>
                  <div className="line-item__grid">
                    <Field label={`Item ${index + 1} description`} required value={line.description} onChange={(value) => updateLine(index, "description", value)} className="line-item__description" maxLength={240} />
                    <Field label={`Item ${index + 1} HSN/SAC`} value={line.hsnSac} onChange={(value) => updateLine(index, "hsnSac", value)} maxLength={20} />
                    <Field label={`Item ${index + 1} quantity`} type="number" required value={line.quantity} onChange={(value) => updateLine(index, "quantity", value)} min="0.0001" step="0.0001" />
                    <SelectField label={`Item ${index + 1} unit`} value={line.uom} options={["KGS", "PCS", "NOS", "MTR", "LTR", "BOX", "BAG", "TON", "CUSTOM"]} onChange={(value) => updateLine(index, "uom", value as BillLineInput["uom"])} />
                    {line.uom === "CUSTOM" && <Field label={`Item ${index + 1} custom unit`} required value={line.customUnit} onChange={(value) => updateLine(index, "customUnit", value)} maxLength={24} />}
                    <Field label={`Item ${index + 1} rate`} type="number" required value={line.rate} onChange={(value) => updateLine(index, "rate", value)} min="0" step="0.0001" />
                    {form.lineItems.length > 1 && <button className="button button--text button--danger-text line-item__remove" type="button" aria-label={`Remove item ${index + 1}`} onClick={() => { setForm((current) => ({ ...current, lineItems: current.lineItems.filter((_, row) => row !== index) })); setPreview(null); }}><Trash2 size={16} />Remove</button>}
                  </div>
                </fieldset>
              ))}
            </div>
            <button className="button button--secondary" type="button" disabled={form.lineItems.length >= 100} onClick={() => { setForm((current) => ({ ...current, lineItems: [...current.lineItems, blankLine()] })); setPreview(null); }}>
              <Plus size={16} />Add line item
            </button>
          </section>

          <section className="bill-editor-section">
            <SectionHeading title="Tax and charges" />
            <div className="form-grid">
              <SelectField label="Tax mode" value={form.taxMode} options={[
                { value: "intraState", label: "Intra-state · CGST and SGST" },
                { value: "interState", label: "Inter-state · IGST" },
              ]} onChange={(value) => {
                const mode = value as BillInput["taxMode"];
                setForm((current) => ({
                  ...current,
                  taxMode: mode,
                  cgstRate: mode === "interState" ? "0" : current.cgstRate,
                  sgstRate: mode === "interState" ? "0" : current.sgstRate,
                  igstRate: mode === "intraState" ? "0" : current.igstRate,
                }));
                setPreview(null);
              }} />
              {form.taxMode === "intraState" ? (
                <>
                  <Field label="CGST rate (%)" type="number" value={form.cgstRate} onChange={(value) => updateForm("cgstRate", value)} min="0" max="100" step="0.01" />
                  <Field label="SGST rate (%)" type="number" value={form.sgstRate} onChange={(value) => updateForm("sgstRate", value)} min="0" max="100" step="0.01" />
                </>
              ) : (
                <Field label="IGST rate (%)" type="number" value={form.igstRate} onChange={(value) => updateForm("igstRate", value)} min="0" max="100" step="0.01" />
              )}
              <Field label="Discount" type="number" value={form.discount} onChange={(value) => updateForm("discount", value)} min="0" step="0.01" />
              <Field label="Packaging / Insurance Charges" type="number" value={form.otherCharges} onChange={(value) => updateForm("otherCharges", value)} min="0" step="0.01" />
              <p className="form-helper form-grid__wide">Combine freight, packaging, and insurance into one amount.</p>
            </div>
            <p className="form-helper">Tax and charge values are recalculated by the server before preview and save.</p>
          </section>

          <details className="bill-editor-section form-details">
            <summary>Purchase, delivery, and transport details <ChevronDown size={17} /></summary>
            <div className="form-grid">
              <Field label="Purchase order date" type="date" value={form.otherDetails.purchaseOrderDate} onChange={(value) => updateOtherDetail("purchaseOrderDate", value)} />
              <Field label="Place of supply" value={form.otherDetails.placeOfSupply} onChange={(value) => updateOtherDetail("placeOfSupply", value)} maxLength={120} />
              <Field label="G.R. number" value={form.otherDetails.grNumber} onChange={(value) => updateOtherDetail("grNumber", value)} maxLength={80} />
              <Field label="G.R. date" type="date" value={form.otherDetails.grDate} onChange={(value) => updateOtherDetail("grDate", value)} />
              <Field label="Vehicle number" value={form.otherDetails.vehicleNumber} onChange={(value) => updateOtherDetail("vehicleNumber", value)} maxLength={40} />
              <Field label="Transport" value={form.otherDetails.transport} onChange={(value) => updateOtherDetail("transport", value)} maxLength={120} />
            </div>
          </details>
        </div>

        <aside className="editor-aside">
          <section className="surface-panel editor-summary">
            <span className="editor-summary__icon"><FileCheck2 size={19} /></span>
            <h2>Bill checklist</h2>
            <ul>
              <li><span className={form.invoiceDate ? "check-dot check-dot--done" : "check-dot"} />Bill date selected</li>
              <li><span className={form.newBuyerMode ? form.newBuyer.name ? "check-dot check-dot--done" : "check-dot" : form.buyerId ? "check-dot check-dot--done" : "check-dot"} />Buyer selected</li>
              <li><span className={form.lineItems.some((line) => line.description && line.rate) ? "check-dot check-dot--done" : "check-dot"} />At least one item entered</li>
              <li><span className={defaultCompanyAddress ? "check-dot check-dot--done" : "check-dot"} />Company address available</li>
            </ul>
            <div className="editor-summary__divider" />
            <p>Enter a unique invoice number before generating. Drafts remain unnumbered.</p>
          </section>
          <div className="editor-note"><strong>{billStatus === "draft" || billStatus === "new" ? "Drafts" : "Saved versions"}</strong><p>{billStatus === "draft" || billStatus === "new" ? "Save incomplete details and return later. Drafts do not reserve or issue invoice numbers." : "Editing a bill creates a new version. Earlier versions remain available in the bill history."}</p></div>
        </aside>
      </div>
    </div>
  );
}

export function BillDetailPage() {
  const { billId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedVersion = Number(searchParams.get("version")) || undefined;
  const [bill, setBill] = useState<BillRecord | null>(null);
  const [versions, setVersions] = useState<BillVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const versionQuery = requestedVersion ? `?version=${requestedVersion}` : "";
      const [billResult, versionResult] = await Promise.all([
        api<{ bill: BillRecord }>(`/client/bills/${billId}${versionQuery}`),
        api<{ versions: BillVersion[] }>(`/client/bills/${billId}/versions`),
      ]);
      setBill(billResult.bill);
      setVersions(versionResult.versions);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Bill details could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [billId, requestedVersion]);

  useEffect(() => { void load(); }, [load]);
  if (loading) return <LoadingState label="Loading bill details" />;
  if (!bill) return <div className="page-stack"><PageHeader title="Bill details" /><ErrorNotice message={error || "This bill could not be found."} onRetry={() => void load()} /></div>;
  if (bill.status === "draft") return <Navigate to={`/app/bills/${bill.id}/edit`} replace />;

  const version = requestedVersion ?? bill.currentVersion;
  const selectedIsCurrent = version === bill.currentVersion;
  const pdfPath = `/client/bills/${billId}/pdf?version=${version}`;
  return (
    <div className="page-stack">
      <PageHeader
        title={bill.billNumber}
        description={`Version ${version} · Bill date ${formatDate(bill.snapshot.invoice.date)} · ${bill.snapshot.buyer.name}`}
        action={<Link className="button button--secondary" to="/app/bills"><ArrowLeft size={16} />Back to bills</Link>}
      />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      <div className="bill-detail-toolbar">
        <div className="bill-version-picker">
          <label htmlFor="bill-version">Viewing version</label>
          <select
            id="bill-version"
            value={version}
            onChange={(event) => setSearchParams(event.target.value === String(bill.currentVersion) ? {} : { version: event.target.value })}
          >
            {versions.map((item) => <option key={item.versionNumber} value={item.versionNumber}>Version {item.versionNumber}{item.versionNumber === bill.currentVersion ? " · Current" : ""}</option>)}
          </select>
        </div>
        <div className="button-row">
          <Link className="button button--secondary" to={`/app/bills/${billId}/print?version=${version}`}><Printer size={16} />Print</Link>
          <a className="button button--secondary" href={apiUrl(`/client/bills/${billId}/pdf/download?version=${version}`)}><Download size={16} />Download PDF</a>
          {selectedIsCurrent && bill.status === "issued" && <Link className="button button--primary" to={`/app/bills/${billId}/edit`}><Pencil size={16} />Edit bill</Link>}
        </div>
      </div>

      <div className="bill-summary-grid">
        <section className="surface-panel bill-summary-card">
          <span>Buyer</span><strong>{String(bill.snapshot.buyer.name ?? "")}</strong>
          <small>{String(bill.snapshot.buyer.gstin || "GSTIN not recorded")}</small>
        </section>
        <section className="surface-panel bill-summary-card">
          <span>Taxable value</span><strong>{formatCurrency(bill.snapshot.totals.taxableValueAfterCharges)}</strong>
          <small>Before tax</small>
        </section>
        <section className="surface-panel bill-summary-card bill-summary-card--total">
          <span>Grand total</span><strong>{formatCurrency(bill.snapshot.totals.grandTotal)}</strong>
          <small>Version {version}</small>
        </section>
      </div>

      <section className="surface-panel pdf-preview-panel">
        <SectionHeading title="Bill PDF preview" action={<a className="text-link" href={apiUrl(pdfPath)} target="_blank" rel="noreferrer">Open PDF <ArrowRight size={15} /></a>} />
        <iframe className="pdf-preview-frame" src={apiUrl(pdfPath)} title={`PDF preview of ${bill.billNumber}, version ${version}`} />
      </section>
      <section className="surface-panel version-history-panel">
        <SectionHeading title="Version history" />
        <ol className="version-list">
          {versions.map((item) => (
            <li key={item.versionNumber} className={item.versionNumber === version ? "version-list__active" : ""}>
              <span className="version-list__number">v{item.versionNumber}</span>
              <span className="version-list__copy"><strong>{item.changeSummary}</strong><small>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.createdAt))}</small></span>
              {item.versionNumber === bill.currentVersion && <span className="status-pill status-pill--success"><span />Current</span>}
              {item.versionNumber !== version && <Link className="text-link" to={`/app/bills/${billId}?version=${item.versionNumber}`}>View version</Link>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export function BillPrintPage() {
  const { billId = "" } = useParams();
  const [searchParams] = useSearchParams();
  const version = Number(searchParams.get("version")) || undefined;
  const iframe = useRef<HTMLIFrameElement>(null);
  const loggedPrintEvent = useRef("");
  const [error, setError] = useState("");

  useEffect(() => {
    const eventKey = `${billId}:${version ?? "current"}`;
    if (loggedPrintEvent.current === eventKey) return;
    loggedPrintEvent.current = eventKey;
    let active = true;
    void api<void>(`/client/bills/${billId}/print`, {
      method: "POST",
      body: JSON.stringify(version ? { version } : {}),
    }).catch((requestError) => {
      if (active) setError(requestError instanceof Error ? requestError.message : "The print event could not be recorded.");
    });
    return () => { active = false; };
  }, [billId, version]);

  function printBill() {
    const printWindow = iframe.current?.contentWindow;
    if (!printWindow) {
      setError("The PDF preview is not ready yet. Wait for it to load, then try printing again.");
      return;
    }
    printWindow.focus();
    printWindow.print();
  }

  const pdfUrl = apiUrl(`/client/bills/${billId}/pdf${version ? `?version=${version}` : ""}`);
  return (
    <div className="print-page">
      <div className="print-toolbar">
        <Link className="button button--secondary" to={`/app/bills/${billId}${version ? `?version=${version}` : ""}`}><ArrowLeft size={16} />Back to bill</Link>
        <div>
          <a className="button button--secondary" href={apiUrl(`/client/bills/${billId}/pdf/download${version ? `?version=${version}` : ""}`)}><Download size={16} />Download PDF</a>
          <button className="button button--primary" type="button" onClick={printBill}><Printer size={16} />Print bill</button>
        </div>
      </div>
      {error && <ErrorNotice message={error} />}
      <iframe ref={iframe} className="print-pdf-frame" src={pdfUrl} title="Bill prepared for printing" />
      <p className="print-fallback">If your browser cannot print the preview, download the PDF and print it from your device’s PDF viewer.</p>
    </div>
  );
}

function InvoicePreview({ snapshot }: { snapshot: BillSnapshot }) {
  const buyer = snapshot.buyer;
  const address = snapshot.company.address;
  const buyerBillingAddress = buyer.billingAddress as Record<string, unknown> | undefined;
  const buyerShippingAddress = buyer.shippingAddress as Record<string, unknown> | undefined;
  const companyAddressLine = [
    address.line1,
    address.line2,
    address.area,
    address.city,
    address.state,
    address.pin,
  ].filter(Boolean).map(String).join(", ");
  const buyerAddressLine = [
    buyerBillingAddress?.line1,
    buyerBillingAddress?.city,
    buyerBillingAddress?.state,
  ].filter(Boolean).map(String).join(", ");
  const buyerShippingLine = [
    buyerShippingAddress?.line1,
    buyerShippingAddress?.city,
    buyerShippingAddress?.state,
  ].filter(Boolean).map(String).join(", ");
  const otherDetails = snapshot.otherDetails;

  return (
    <article className="invoice-preview">
      <header className="invoice-preview__company">
        {snapshot.company.showLogo && snapshot.company.logoDataUrl && <img src={snapshot.company.logoDataUrl} alt="Company logo" />}
        <div>
          <p>{snapshot.company.gstin && `GSTIN ${snapshot.company.gstin}`}</p>
          <h2>{snapshot.company.tradeName || snapshot.company.legalName}</h2>
          <span>{snapshot.company.businessDescription}</span>
          <small>{companyAddressLine}</small>
          <small>{snapshot.company.email}{snapshot.company.phone ? ` · ${snapshot.company.phone}` : ""}</small>
        </div>
        <strong className="invoice-title">Bill</strong>
      </header>
      <div className="invoice-meta-grid">
        <div><span>Invoice No. :</span><strong>{snapshot.invoice.billNumber === "PREVIEW" ? "Enter invoice number" : snapshot.invoice.billNumber}</strong></div>
        <div><span>Invoice date</span><strong>{formatDate(snapshot.invoice.date)}</strong></div>
        <div><span>Financial year</span><strong>{snapshot.invoice.financialYear}</strong></div>
        <div><span>Reverse charge</span><strong>{snapshot.invoice.reverseCharge ? "Yes" : "No"}</strong></div>
      </div>
      <div className="invoice-party-grid">
        <section><span>Bill to</span><strong>{String(buyer.name ?? "")}</strong><small>{buyerAddressLine ? `Billing: ${buyerAddressLine}` : "Billing address not recorded"}</small><small>{buyerShippingLine ? `Shipping: ${buyerShippingLine}` : "Shipping address not recorded"}</small><small>{buyer.gstin ? `GSTIN ${String(buyer.gstin)}` : "GSTIN not recorded"}{buyer.stateCode ? ` · State code ${String(buyer.stateCode)}` : ""}</small></section>
        <section><span>Order and delivery</span><small>{otherDetails.purchaseOrderNumber ? `Purchase order ${otherDetails.purchaseOrderNumber}${otherDetails.purchaseOrderDate ? ` · ${formatDate(otherDetails.purchaseOrderDate)}` : ""}` : "Purchase order not recorded"}</small><small>{otherDetails.placeOfSupply ? `Place of supply: ${otherDetails.placeOfSupply}` : "Place of supply not recorded"}</small><small>{otherDetails.timeOfSupply ? `Time of supply: ${otherDetails.timeOfSupply}` : "Time of supply not recorded"}</small><small>{otherDetails.grNumber ? `G.R. ${otherDetails.grNumber}${otherDetails.grDate ? ` · ${formatDate(otherDetails.grDate)}` : ""}` : "G.R. not recorded"}</small><small>{otherDetails.vehicleNumber ? `Vehicle ${otherDetails.vehicleNumber}` : "Vehicle not recorded"}</small><small>{otherDetails.transport ? `Transport: ${otherDetails.transport}` : "Transport not recorded"}</small></section>
      </div>
      <div className="invoice-table-scroll">
        <table className="invoice-table">
          <thead><tr><th>Sr.</th><th>Description</th><th>HSN/SAC</th><th>Qty</th><th>UOM</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>{snapshot.lineItems.map((item, index) => (
            <tr key={`${index}-${item.description}`}><td>{index + 1}</td><td>{item.description}</td><td>{item.hsnSac}</td><td>{item.quantity}</td><td>{item.uom === "CUSTOM" ? item.customUnit : item.uom}</td><td>{formatCurrency(item.rate)}</td><td>{formatCurrency(item.amount)}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <div className="invoice-bottom-grid">
        <div className="invoice-words"><span>Amount in words</span><p>{snapshot.totals.amountInWords}</p></div>
        <dl className="invoice-totals">
          <Row label="Total sale value" value={snapshot.totals.totalSaleValue} />
          <Row label="Discount" value={snapshot.totals.discount} />
          <Row label="Taxable value" value={snapshot.totals.taxableValue} />
          <Row
            label="Packaging / Insurance Charges"
            value={snapshot.totals.otherCharges
              ?? combineLegacyCharges(snapshot.totals.freight, snapshot.totals.packaging, snapshot.totals.insurance)}
          />
          <Row label="Taxable value after charges" value={snapshot.totals.taxableValueAfterCharges} />
          {snapshot.tax.mode === "intraState" ? (
            <>
              <Row label={`CGST @ ${snapshot.tax.cgstRate}%`} value={snapshot.totals.cgst} />
              <Row label={`SGST @ ${snapshot.tax.sgstRate}%`} value={snapshot.totals.sgst} />
            </>
          ) : <Row label={`IGST @ ${snapshot.tax.igstRate}%`} value={snapshot.totals.igst} />}
          <Row label="Round off" value={snapshot.totals.roundOff} />
          <Row label="Grand total" value={snapshot.totals.grandTotal} strong />
        </dl>
      </div>
      {snapshot.invoice.reverseCharge && (
        <div className="invoice-reverse-charge">
          <strong>Bill amount subject to reverse charges</strong>
          <dl>
            <Row label="Taxable amount" value={snapshot.totals.taxableValueAfterCharges} />
            <Row label="CGST" value={snapshot.totals.cgst} />
            <Row label="SGST" value={snapshot.totals.sgst} />
            <Row label="IGST" value={snapshot.totals.igst} />
            <Row label="Total tax" value={snapshot.totals.totalTax} strong />
          </dl>
        </div>
      )}
      <footer className="invoice-preview__footer">
        <div><strong>Terms and conditions</strong><p>{snapshot.termsAndConditions || "As agreed between the parties."}</p><small>{snapshot.declaration} E. & O.E.</small></div>
        {(snapshot.company.showSignature || snapshot.company.showCompanyStamp) && (
          <div className="invoice-signature">
            {snapshot.company.showCompanyStamp && <span className="invoice-stamp">Company stamp</span>}
            {snapshot.company.showSignature && <strong>For {snapshot.company.tradeName || snapshot.company.legalName}<small>Authorized Signatory</small></strong>}
          </div>
        )}
      </footer>
    </article>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className={strong ? "invoice-total-row invoice-total-row--strong" : "invoice-total-row"}><dt>{label}</dt><dd>{formatCurrency(value)}</dd></div>;
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  min,
  max,
  step,
  maxLength,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  min?: string;
  max?: string;
  step?: string;
  maxLength?: number;
  className?: string;
}) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <label className={`field ${className}`} htmlFor={id}>
      <span>{label}{required && <span className="required-mark"> *</span>}</span>
      <input id={id} type={type} required={required} min={min} max={max} step={step} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
  required = false,
}: {
  label: string;
  value: string;
  options: string[] | Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <label className="field" htmlFor={id}>
      <span>{label}{required && <span className="required-mark"> *</span>}</span>
      <select id={id} value={value} required={required} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => {
          const item = typeof option === "string" ? { value: option, label: option } : option;
          return <option key={item.value} value={item.value}>{item.label}</option>;
        })}
      </select>
    </label>
  );
}
