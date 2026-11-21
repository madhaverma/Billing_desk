import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Building2, MapPin, Pencil, Plus, Search, Trash2, UserRound } from "lucide-react";
import { api } from "../lib/api";
import type { Buyer, BuyerAddress } from "../types";
import { EmptyState, ErrorNotice, LoadingState, PageHeader, SectionHeading } from "../components/ui";

type BuyerDraft = {
  name: string;
  contactPerson: string;
  gstin: string;
  email: string;
  phone: string;
  state: string;
  stateCode: string;
  pin: string;
  notes: string;
  billingAddress: BuyerAddress;
  shippingAddress: BuyerAddress;
};

const blankAddress = (): BuyerAddress => ({
  line1: "",
  line2: "",
  area: "",
  city: "",
  state: "",
  stateCode: "",
  pin: "",
  country: "India",
});

const blankDraft = (): BuyerDraft => ({
  name: "",
  contactPerson: "",
  gstin: "",
  email: "",
  phone: "",
  state: "",
  stateCode: "",
  pin: "",
  notes: "",
  billingAddress: blankAddress(),
  shippingAddress: blankAddress(),
});

export function BuyerPage() {
  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingBuyerId, setEditingBuyerId] = useState("");
  const [draft, setDraft] = useState<BuyerDraft>(blankDraft);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "100" });
      if (search) params.set("q", search);
      const result = await api<{ buyers: Buyer[] }>(`/client/buyers?${params}`);
      setBuyers(result.buyers);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Buyers could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => { void load(); }, [load]);

  function startCreate() {
    setDraft(blankDraft());
    setEditingBuyerId("");
    setNotice("");
    setFormOpen(true);
  }

  function startEdit(buyer: Buyer) {
    setDraft({
      name: buyer.name,
      contactPerson: buyer.contactPerson,
      gstin: buyer.gstin,
      email: buyer.email,
      phone: buyer.phone,
      state: buyer.state,
      stateCode: buyer.stateCode,
      pin: buyer.pin,
      notes: buyer.notes,
      billingAddress: { ...blankAddress(), ...buyer.billingAddress },
      shippingAddress: { ...blankAddress(), ...buyer.shippingAddress },
    });
    setEditingBuyerId(buyer._id);
    setNotice("");
    setFormOpen(true);
  }

  function updateAddress(
    kind: "billingAddress" | "shippingAddress",
    key: keyof BuyerAddress,
    value: string,
  ) {
    setDraft((current) => ({ ...current, [kind]: { ...current[kind], [key]: value } }));
  }

  async function saveBuyer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const path = editingBuyerId ? `/client/buyers/${editingBuyerId}` : "/client/buyers";
      const response = await api<{ buyer: Buyer; duplicate?: boolean }>(path, {
        method: editingBuyerId ? "PATCH" : "POST",
        body: JSON.stringify(draft),
      });
      setNotice(response.duplicate ? "A buyer with this name already exists; the existing record was kept." : editingBuyerId ? "Buyer details saved." : "Buyer added.");
      setFormOpen(false);
      setEditingBuyerId("");
      setDraft(blankDraft());
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Buyer details could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteBuyer(buyer: Buyer) {
    if (!window.confirm(`Delete ${buyer.name}? Buyers linked to bill history cannot be deleted.`)) return;
    setError("");
    setNotice("");
    try {
      await api<void>(`/client/buyers/${buyer._id}`, { method: "DELETE" });
      setNotice("Buyer deleted.");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Buyer could not be deleted.");
    }
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Buyers"
        description="Keep billing and shipping details ready for your next bill."
        action={<button className="button button--primary" type="button" onClick={startCreate}><Plus size={17} />Add buyer</button>}
      />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {notice && <div className="notice notice--success" role="status">{notice}</div>}
      {formOpen && (
        <section className="surface-panel form-panel">
          <SectionHeading title={editingBuyerId ? "Edit buyer" : "New buyer"} action={<button className="text-button" type="button" onClick={() => setFormOpen(false)}>Close</button>} />
          <form className="form-grid" onSubmit={(event) => void saveBuyer(event)}>
            <Field label="Buyer name" required value={draft.name} onChange={(value) => setDraft({ ...draft, name: value })} />
            <Field label="Contact person" value={draft.contactPerson} onChange={(value) => setDraft({ ...draft, contactPerson: value })} />
            <Field label="GSTIN" value={draft.gstin} onChange={(value) => setDraft({ ...draft, gstin: value.toUpperCase() })} maxLength={15} />
            <Field label="Email" type="email" value={draft.email} onChange={(value) => setDraft({ ...draft, email: value })} />
            <Field label="Phone" type="tel" value={draft.phone} onChange={(value) => setDraft({ ...draft, phone: value })} />
            <Field label="State" value={draft.state} onChange={(value) => setDraft({ ...draft, state: value })} />
            <Field label="State code" value={draft.stateCode} onChange={(value) => setDraft({ ...draft, stateCode: value })} maxLength={4} />
            <Field label="PIN code" value={draft.pin} onChange={(value) => setDraft({ ...draft, pin: value })} maxLength={12} />
            <AddressFields title="Billing address" value={draft.billingAddress} onChange={(key, value) => updateAddress("billingAddress", key, value)} />
            <details className="form-details form-grid__wide">
              <summary>Shipping address and notes</summary>
              <div className="form-grid form-grid--nested">
                <AddressFields title="Shipping address" value={draft.shippingAddress} onChange={(key, value) => updateAddress("shippingAddress", key, value)} />
                <label className="field form-grid__wide">
                  <span>Notes</span>
                  <textarea rows={3} maxLength={2000} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
                </label>
              </div>
            </details>
            <div className="form-actions form-grid__wide">
              <button className="button button--primary" type="submit" disabled={busy}>{busy ? "Saving buyer…" : editingBuyerId ? "Save buyer" : "Add buyer"}</button>
              <button className="button button--secondary" type="button" onClick={() => setFormOpen(false)}>Cancel</button>
            </div>
          </form>
        </section>
      )}

      <section className="surface-panel">
        <div className="filter-toolbar">
          <label className="search-field">
            <Search aria-hidden="true" size={18} />
            <span className="sr-only">Search buyers</span>
            <input type="search" placeholder="Search buyers by name" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <span className="result-count">{buyers.length} {buyers.length === 1 ? "buyer" : "buyers"}</span>
        </div>
        {loading ? <LoadingState label="Loading buyers" /> : buyers.length === 0 ? (
          <EmptyState
            title={search ? "No buyers found" : "No buyers saved yet"}
            description={search ? "Try another name or clear the search." : "Save a buyer once and reuse their details on future bills."}
            action={search
              ? <button className="button button--secondary" type="button" onClick={() => setQuery("")}>Clear search</button>
              : <button className="button button--secondary" type="button" onClick={startCreate}><Plus size={16} />Add your first buyer</button>}
          />
        ) : (
          <div className="buyer-grid">
            {buyers.map((buyer) => (
              <article className="buyer-card" key={buyer._id}>
                <div className="buyer-card__top">
                  <span className="buyer-avatar"><Building2 size={19} /></span>
                  <div className="buyer-card__title"><h2>{buyer.name}</h2><span>{buyer.gstin || "GSTIN not added"}</span></div>
                  <div className="buyer-actions">
                    <button className="icon-button" type="button" aria-label={`Edit ${buyer.name}`} onClick={() => startEdit(buyer)}><Pencil size={16} /></button>
                    <button className="icon-button icon-button--danger" type="button" aria-label={`Delete ${buyer.name}`} onClick={() => void deleteBuyer(buyer)}><Trash2 size={16} /></button>
                  </div>
                </div>
                <div className="buyer-card__details">
                  {buyer.contactPerson && <span><UserRound size={15} />{buyer.contactPerson}</span>}
                  {buyer.email && <a href={`mailto:${buyer.email}`}>{buyer.email}</a>}
                  {buyer.phone && <a href={`tel:${buyer.phone}`}>{buyer.phone}</a>}
                  {(buyer.billingAddress.city || buyer.billingAddress.state) && (
                    <span><MapPin size={15} />{[buyer.billingAddress.city, buyer.billingAddress.state].filter(Boolean).join(", ")}</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function AddressFields({
  title,
  value,
  onChange,
}: {
  title: string;
  value: BuyerAddress;
  onChange: (key: keyof BuyerAddress, value: string) => void;
}) {
  return (
    <fieldset className="address-fields form-grid__wide">
      <legend>{title}</legend>
      <div className="form-grid form-grid--nested">
        <Field label={`${title} line 1`} value={value.line1} onChange={(next) => onChange("line1", next)} />
        <Field label={`${title} line 2`} value={value.line2} onChange={(next) => onChange("line2", next)} />
        <Field label={`${title} area`} value={value.area} onChange={(next) => onChange("area", next)} />
        <Field label={`${title} city`} value={value.city} onChange={(next) => onChange("city", next)} />
        <Field label={`${title} state`} value={value.state} onChange={(next) => onChange("state", next)} />
        <Field label={`${title} state code`} value={value.stateCode} onChange={(next) => onChange("stateCode", next)} />
        <Field label={`${title} PIN code`} value={value.pin} onChange={(next) => onChange("pin", next)} />
        <Field label={`${title} country`} value={value.country} onChange={(next) => onChange("country", next)} />
      </div>
    </fieldset>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  maxLength?: number;
}) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <label className="field" htmlFor={id}>
      <span>{label}{required && <span className="required-mark"> *</span>}</span>
      <input id={id} type={type} required={required} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}
