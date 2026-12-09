import { useCallback, useEffect, useState, type ChangeEvent, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { ArrowRight, Building2, Check, Plus, Trash2, Upload } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { api } from "../lib/api";
import type { Address, BankDetails, ClientProfile, Contact, GstRegistration, InvoicePreferences } from "../types";
import { ErrorNotice, LoadingState, PageHeader, SectionHeading } from "../components/ui";

type OnboardingDraft = {
  legalName: string;
  tradeName: string;
  companyEmail: string;
  gstin: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  address: Address;
  bankDetails: BankDetails;
};

const blankAddress = (isDefault = false): Address => ({
  label: "Registered office",
  type: "registered",
  line1: "",
  line2: "",
  area: "",
  city: "",
  state: "",
  stateCode: "",
  pin: "",
  country: "India",
  isDefault,
});

export function OnboardingPage() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<OnboardingDraft>({
    legalName: "",
    tradeName: "",
    companyEmail: user?.email ?? "",
    gstin: "",
    contactName: user?.name ?? "",
    contactPhone: "",
    contactEmail: user?.email ?? "",
    address: blankAddress(true),
    bankDetails: { bankName: "", branch: "", accountNumber: "", ifsc: "" },
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void api<{ profile: ClientProfile }>("/client/profile")
      .then(({ profile }) => {
        if (!active) return;
        const contact = profile.contacts.find((item) => item.isDefault) ?? profile.contacts[0];
        const address = profile.addresses.find((item) => item.isDefault) ?? profile.addresses[0];
        const registration = profile.gstRegistrations.find((item) => item.isDefault && item.isActive)
          ?? profile.gstRegistrations.find((item) => item.isActive);
        setDraft((current) => ({
          legalName: profile.legalName,
          tradeName: profile.tradeName,
          companyEmail: profile.companyEmail || current.companyEmail,
          gstin: registration?.gstin ?? "",
          contactName: contact?.name || current.contactName,
          contactPhone: contact?.phone || "",
          contactEmail: contact?.email || current.contactEmail,
          address: { ...blankAddress(true), ...address },
          bankDetails: profile.bankDetails ?? { bankName: "", branch: "", accountNumber: "", ifsc: "" },
        }));
      })
      .catch((requestError) => {
        if (active) setError(requestError instanceof Error ? requestError.message : "Company details could not be loaded.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function completeSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/client/profile", {
        method: "PATCH",
        body: JSON.stringify({
          legalName: draft.legalName,
          tradeName: draft.tradeName,
          companyEmail: draft.companyEmail,
          ...(draft.gstin.trim() ? {
            gstRegistrations: [{
              gstin: draft.gstin.trim().toUpperCase(),
              state: draft.address.state,
              stateCode: draft.address.stateCode || draft.gstin.trim().slice(0, 2),
              addressId: null,
              registrationType: "",
              isActive: true,
              isDefault: true,
            }],
          } : {}),
          contacts: [{
            name: draft.contactName,
            phone: draft.contactPhone,
            email: draft.contactEmail,
            designation: "",
            contactType: "primary",
            isDefault: true,
          }],
          addresses: [{ ...draft.address, isDefault: true }],
          bankDetails: draft.bankDetails,
        }),
      });
      await api("/client/profile/onboarding/complete", { method: "POST", body: JSON.stringify({}) });
      await refreshUser();
      navigate("/app", { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Company setup could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="onboarding-screen"><LoadingState label="Loading company setup" /></div>;

  return (
    <main className="onboarding-screen">
      <header className="onboarding-topbar">
        <Link className="brand-lockup brand-lockup--light" to="/">
          <span className="brand-mark brand-mark--light" aria-hidden="true"><span /><span /><span /></span>
          <span className="brand-name">Billing desk</span>
        </Link>
        <span className="onboarding-step"><span>1</span> Company setup</span>
        <span className="onboarding-user">{user?.name}</span>
      </header>
      <section className="onboarding-card">
        <div className="onboarding-card__intro">
          <span className="onboarding-icon"><Building2 size={20} /></span>
          <p className="eyebrow">First, your company</p>
          <h1>Set up the details shown on your bills.</h1>
          <p>Your company name, contact, registered address, and bank details are required before you can create a bill.</p>
        </div>
        {error && <ErrorNotice message={error} />}
        <form className="form-grid" onSubmit={(event) => void completeSetup(event)}>
          <Field label="Legal company name" required value={draft.legalName} onChange={(value) => setDraft({ ...draft, legalName: value })} className="form-grid__wide" />
          <Field label="Trading name" value={draft.tradeName} onChange={(value) => setDraft({ ...draft, tradeName: value })} />
          <Field label="Company email" type="email" required value={draft.companyEmail} onChange={(value) => setDraft({ ...draft, companyEmail: value })} />
          <label className="field" htmlFor="onboarding-gstin">
            <span>GSTIN (optional)</span>
            <input
              id="onboarding-gstin"
              type="text"
              autoCapitalize="characters"
              maxLength={15}
              pattern="[A-Za-z0-9]{15}"
              title="Enter a 15-character alphanumeric GSTIN."
              value={draft.gstin}
              onChange={(event) => setDraft({ ...draft, gstin: event.target.value.toUpperCase() })}
            />
            <small>Enter your 15-character GST identification number if your company is registered.</small>
          </label>
          <div className="form-section-label form-grid__wide"><span>Default contact</span></div>
          <Field label="Contact name" required value={draft.contactName} onChange={(value) => setDraft({ ...draft, contactName: value })} />
          <Field label="Contact phone" type="tel" value={draft.contactPhone} onChange={(value) => setDraft({ ...draft, contactPhone: value })} />
          <Field label="Contact email" type="email" value={draft.contactEmail} onChange={(value) => setDraft({ ...draft, contactEmail: value })} className="form-grid__wide" />
          <div className="form-section-label form-grid__wide"><span>Registered address</span></div>
          <Field label="Address line 1" required value={draft.address.line1} onChange={(value) => setDraft({ ...draft, address: { ...draft.address, line1: value } })} className="form-grid__wide" />
          <Field label="Address line 2" value={draft.address.line2} onChange={(value) => setDraft({ ...draft, address: { ...draft.address, line2: value } })} className="form-grid__wide" />
          <Field label="Area" value={draft.address.area} onChange={(value) => setDraft({ ...draft, address: { ...draft.address, area: value } })} />
          <Field label="City" required value={draft.address.city} onChange={(value) => setDraft({ ...draft, address: { ...draft.address, city: value } })} />
          <Field label="State" required value={draft.address.state} onChange={(value) => setDraft({ ...draft, address: { ...draft.address, state: value } })} />
          <Field label="State code" value={draft.address.stateCode} onChange={(value) => setDraft({ ...draft, address: { ...draft.address, stateCode: value } })} maxLength={4} />
          <Field label="PIN code" value={draft.address.pin} onChange={(value) => setDraft({ ...draft, address: { ...draft.address, pin: value } })} maxLength={12} />
          <Field label="Country" value={draft.address.country} onChange={(value) => setDraft({ ...draft, address: { ...draft.address, country: value } })} />
          <div className="form-section-label form-grid__wide"><span>Bank details</span></div>
          <Field label="Bank name" required value={draft.bankDetails.bankName} onChange={(value) => setDraft({ ...draft, bankDetails: { ...draft.bankDetails, bankName: value } })} />
          <Field label="Branch" required value={draft.bankDetails.branch} onChange={(value) => setDraft({ ...draft, bankDetails: { ...draft.bankDetails, branch: value } })} />
          <Field label="Account number" required value={draft.bankDetails.accountNumber} onChange={(value) => setDraft({ ...draft, bankDetails: { ...draft.bankDetails, accountNumber: value } })} />
          <Field
            label="IFSC"
            required
            value={draft.bankDetails.ifsc}
            onChange={(value) => setDraft((current) => ({
              ...current,
              bankDetails: { ...current.bankDetails, ifsc: value.toUpperCase() },
            }))}
            maxLength={20}
          />
          <div className="form-actions form-grid__wide">
            <button className="button button--primary" type="submit" disabled={busy}>
              {busy ? "Saving company details…" : "Save and open workspace"}<ArrowRight size={17} />
            </button>
          </div>
        </form>
      </section>
      <p className="onboarding-footer">Company details can be changed later in settings.</p>
    </main>
  );
}

type ProfileDraft = {
  legalName: string;
  tradeName: string;
  businessDescription: string;
  companyEmail: string;
  website: string;
  contacts: Contact[];
  addresses: Address[];
  gstRegistrations: GstRegistration[];
  invoicePreferences: InvoicePreferences;
  bankDetails: BankDetails;
};

const blankPreferences: InvoicePreferences = {
  billPrefix: "INV",
  startingSequence: 1,
  defaultPaymentTerms: "",
  termsAndConditions: "",
  showLogo: true,
  showSignature: true,
  showCompanyStamp: true,
  defaultAddressId: null,
  defaultGstRegistrationId: null,
};

const emptyContact = (): Contact => ({
  name: "",
  designation: "",
  phone: "",
  email: "",
  contactType: "primary",
  isDefault: false,
});

const emptyRegistration = (): GstRegistration => ({
  gstin: "",
  state: "",
  stateCode: "",
  addressId: null,
  registrationType: "",
  isActive: true,
  isDefault: false,
});

export function SettingsPage() {
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { profile: result } = await api<{ profile: ClientProfile }>("/client/profile");
      setProfile(result);
      setDraft({
        legalName: result.legalName,
        tradeName: result.tradeName,
        businessDescription: result.businessDescription,
        companyEmail: result.companyEmail,
        website: result.website,
        contacts: result.contacts.map((contact) => ({ ...contact })),
        addresses: result.addresses.map((address) => ({ ...address })),
        gstRegistrations: result.gstRegistrations.map((registration) => ({ ...registration })),
        invoicePreferences: { ...blankPreferences, ...result.invoicePreferences },
        bankDetails: result.bankDetails ?? { bankName: "", branch: "", accountNumber: "", ifsc: "" },
      });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Company settings could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const defaultAddressId = draft.addresses.find((address) => address.isDefault)?._id ?? null;
      const defaultGstRegistrationId = draft.gstRegistrations.find((item) => item.isDefault && item.isActive)?._id ?? null;
      const payload = {
        legalName: draft.legalName,
        tradeName: draft.tradeName,
        businessDescription: draft.businessDescription,
        companyEmail: draft.companyEmail,
        website: draft.website,
        contacts: draft.contacts,
        addresses: draft.addresses,
        gstRegistrations: draft.gstRegistrations,
        invoicePreferences: { ...draft.invoicePreferences, defaultAddressId, defaultGstRegistrationId },
        bankDetails: draft.bankDetails,
      };
      await api("/client/profile", { method: "PATCH", body: JSON.stringify(payload) });
      setNotice("Company settings saved.");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Company settings could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !profile) return;
    if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 512 * 1024) {
      setError("Choose a PNG or JPEG logo up to 512 KB.");
      return;
    }
    setError("");
    setNotice("");
    try {
      const imageDataUrl = await fileToDataUrl(file);
      await api("/client/profile/logo", { method: "PUT", body: JSON.stringify({ imageDataUrl }) });
      setNotice("Company logo updated.");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Company logo could not be saved.");
    }
  }

  async function removeLogo() {
    setError("");
    setNotice("");
    try {
      await api("/client/profile/logo", { method: "DELETE" });
      setNotice("Company logo removed.");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Company logo could not be removed.");
    }
  }

  if (loading) return <LoadingState label="Loading company settings" />;
  if (!draft || !profile) return <div className="page-stack"><PageHeader title="Company settings" /><ErrorNotice message={error || "Company settings are unavailable."} onRetry={() => void load()} /></div>;

  return (
    <div className="page-stack">
      <PageHeader title="Company settings" description="Keep the company details and bill preferences used for new records." />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {notice && <div className="notice notice--success" role="status">{notice}</div>}
      <form className="page-stack" onSubmit={(event) => void saveProfile(event)}>
        <section className="surface-panel form-panel">
          <SectionHeading title="Company details" />
          <div className="form-grid">
            <Field label="Legal company name" required value={draft.legalName} onChange={(value) => setDraft({ ...draft, legalName: value })} />
            <Field label="Trading name" value={draft.tradeName} onChange={(value) => setDraft({ ...draft, tradeName: value })} />
            <Field label="Company email" type="email" value={draft.companyEmail} onChange={(value) => setDraft({ ...draft, companyEmail: value })} />
            <Field label="Website" type="url" value={draft.website} onChange={(value) => setDraft({ ...draft, website: value })} />
            <Field label="Business description" value={draft.businessDescription} onChange={(value) => setDraft({ ...draft, businessDescription: value })} className="form-grid__wide" />
          </div>
          <div className="logo-settings">
            <div className="logo-preview">
              {profile.logoDataUrl ? <img src={profile.logoDataUrl} alt="Current company logo" /> : <span aria-hidden="true"><Building2 size={22} /></span>}
            </div>
            <div className="logo-settings__copy"><strong>Company logo</strong><span>PNG or JPEG, up to 512 KB. It can appear on new bill PDFs.</span></div>
            <label className="button button--secondary file-button"><Upload size={16} />Upload logo<input type="file" accept="image/png,image/jpeg" onChange={(event) => void uploadLogo(event)} /></label>
            {profile.logoDataUrl && <button className="button button--text" type="button" onClick={() => void removeLogo()}>Remove</button>}
          </div>
        </section>

        <section className="surface-panel form-panel">
          <SectionHeading title="Contacts" action={<button className="button button--small button--secondary" type="button" onClick={() => setDraft({ ...draft, contacts: [...draft.contacts, emptyContact()] })}><Plus size={15} />Add contact</button>} />
          {draft.contacts.length === 0 && <p className="subtle-copy">Add at least one contact for your company.</p>}
          <div className="repeat-list">
            {draft.contacts.map((contact, index) => (
              <fieldset className="repeat-row" key={contact._id ?? `contact-${index}`}>
                <legend>{contact.isDefault ? "Default contact" : `Contact ${index + 1}`}</legend>
                <div className="form-grid">
                  <Field label={`Contact ${index + 1} name`} required value={contact.name} onChange={(value) => updateContact(draft, setDraft, index, "name", value)} />
                  <Field label={`Contact ${index + 1} designation`} value={contact.designation} onChange={(value) => updateContact(draft, setDraft, index, "designation", value)} />
                  <Field label={`Contact ${index + 1} email`} type="email" value={contact.email} onChange={(value) => updateContact(draft, setDraft, index, "email", value)} />
                  <Field label={`Contact ${index + 1} phone`} type="tel" value={contact.phone} onChange={(value) => updateContact(draft, setDraft, index, "phone", value)} />
                  <label className="checkbox-field">
                    <input type="radio" name="default-contact" checked={contact.isDefault} onChange={() => setDraft({ ...draft, contacts: draft.contacts.map((item, row) => ({ ...item, isDefault: row === index })) })} />
                    <span>Use as default contact</span>
                  </label>
                  <button className="button button--text button--danger-text" type="button" onClick={() => setDraft({ ...draft, contacts: draft.contacts.filter((_, row) => row !== index) })}><Trash2 size={15} />Remove</button>
                </div>
              </fieldset>
            ))}
          </div>
        </section>

        <section className="surface-panel form-panel">
          <SectionHeading title="Company addresses" action={<button className="button button--small button--secondary" type="button" onClick={() => setDraft({ ...draft, addresses: [...draft.addresses, blankAddress()] })}><Plus size={15} />Add address</button>} />
          {draft.addresses.length === 0 && <p className="subtle-copy">Add a company address before creating bills.</p>}
          <div className="repeat-list">
            {draft.addresses.map((address, index) => (
              <fieldset className="repeat-row" key={address._id ?? `address-${index}`}>
                <legend>{address.label || `Address ${index + 1}`}</legend>
                <div className="form-grid">
                  <Field label={`Address ${index + 1} label`} required value={address.label} onChange={(value) => updateAddress(draft, setDraft, index, "label", value)} />
                  <SelectField label={`Address ${index + 1} type`} value={address.type} options={["registered", "factory", "warehouse", "billing", "dispatch", "other"]} onChange={(value) => updateAddress(draft, setDraft, index, "type", value as Address["type"])} />
                  <Field label={`Address ${index + 1} line 1`} required value={address.line1} onChange={(value) => updateAddress(draft, setDraft, index, "line1", value)} className="form-grid__wide" />
                  <Field label={`Address ${index + 1} line 2`} value={address.line2} onChange={(value) => updateAddress(draft, setDraft, index, "line2", value)} className="form-grid__wide" />
                  <Field label={`Address ${index + 1} area`} value={address.area} onChange={(value) => updateAddress(draft, setDraft, index, "area", value)} />
                  <Field label={`Address ${index + 1} city`} required value={address.city} onChange={(value) => updateAddress(draft, setDraft, index, "city", value)} />
                  <Field label={`Address ${index + 1} state`} required value={address.state} onChange={(value) => updateAddress(draft, setDraft, index, "state", value)} />
                  <Field label={`Address ${index + 1} state code`} value={address.stateCode} onChange={(value) => updateAddress(draft, setDraft, index, "stateCode", value)} maxLength={4} />
                  <Field label={`Address ${index + 1} PIN`} value={address.pin} onChange={(value) => updateAddress(draft, setDraft, index, "pin", value)} maxLength={12} />
                  <Field label={`Address ${index + 1} country`} value={address.country} onChange={(value) => updateAddress(draft, setDraft, index, "country", value)} />
                  <label className="checkbox-field">
                    <input type="radio" name="default-address" checked={address.isDefault} onChange={() => setDraft({ ...draft, addresses: draft.addresses.map((item, row) => ({ ...item, isDefault: row === index })) })} />
                    <span>Use for new bills</span>
                  </label>
                  <button className="button button--text button--danger-text" type="button" onClick={() => setDraft({ ...draft, addresses: draft.addresses.filter((_, row) => row !== index) })}><Trash2 size={15} />Remove</button>
                </div>
              </fieldset>
            ))}
          </div>
        </section>

        <section className="surface-panel form-panel">
          <SectionHeading title="GST registrations" action={<button className="button button--small button--secondary" type="button" onClick={() => setDraft({ ...draft, gstRegistrations: [...draft.gstRegistrations, emptyRegistration()] })}><Plus size={15} />Add registration</button>} />
          {draft.gstRegistrations.length === 0 && <p className="subtle-copy">GST registrations are optional. Add one if it should appear on new bills.</p>}
          <div className="repeat-list">
            {draft.gstRegistrations.map((registration, index) => (
              <fieldset className="repeat-row" key={registration._id ?? `registration-${index}`}>
                <legend>{registration.gstin || `Registration ${index + 1}`}</legend>
                <div className="form-grid">
                  <Field label={`GSTIN ${index + 1}`} required value={registration.gstin} onChange={(value) => updateRegistration(draft, setDraft, index, "gstin", value.toUpperCase())} maxLength={15} />
                  <Field label={`Registration state ${index + 1}`} required value={registration.state} onChange={(value) => updateRegistration(draft, setDraft, index, "state", value)} />
                  <Field label={`GST state code ${index + 1}`} required value={registration.stateCode} onChange={(value) => updateRegistration(draft, setDraft, index, "stateCode", value)} maxLength={4} />
                  <SelectField label={`Registration address ${index + 1}`} value={registration.addressId ?? ""} options={draft.addresses.map((address) => ({ value: address._id ?? "", label: address.label || "New address" }))} onChange={(value) => updateRegistration(draft, setDraft, index, "addressId", value || null)} />
                  <Field label={`Registration type ${index + 1}`} value={registration.registrationType} onChange={(value) => updateRegistration(draft, setDraft, index, "registrationType", value)} />
                  <label className="checkbox-field">
                    <input type="checkbox" checked={registration.isActive} onChange={(event) => updateRegistration(draft, setDraft, index, "isActive", event.target.checked)} />
                    <span>Active registration</span>
                  </label>
                  <label className="checkbox-field">
                    <input type="radio" name="default-gstin" checked={registration.isDefault} onChange={() => setDraft({ ...draft, gstRegistrations: draft.gstRegistrations.map((item, row) => ({ ...item, isDefault: row === index })) })} />
                    <span>Use for new bills</span>
                  </label>
                  <button className="button button--text button--danger-text" type="button" onClick={() => setDraft({ ...draft, gstRegistrations: draft.gstRegistrations.filter((_, row) => row !== index) })}><Trash2 size={15} />Remove</button>
                </div>
              </fieldset>
            ))}
          </div>
        </section>

        <section className="surface-panel form-panel">
          <SectionHeading title="Bank details" />
          <div className="form-grid">
            <Field label="Bank name" required value={draft.bankDetails.bankName} onChange={(value) => setDraft({ ...draft, bankDetails: { ...draft.bankDetails, bankName: value } })} />
            <Field label="Branch" required value={draft.bankDetails.branch} onChange={(value) => setDraft({ ...draft, bankDetails: { ...draft.bankDetails, branch: value } })} />
            <Field label="Account number" required value={draft.bankDetails.accountNumber} onChange={(value) => setDraft({ ...draft, bankDetails: { ...draft.bankDetails, accountNumber: value } })} />
            <Field
              label="IFSC"
              required
              value={draft.bankDetails.ifsc}
              onChange={(value) => setDraft((current) => ({
                ...current,
                bankDetails: { ...current.bankDetails, ifsc: value.toUpperCase() },
              }))}
              maxLength={20}
            />
          </div>
        </section>

        <section className="surface-panel form-panel">
          <SectionHeading title="Bill preferences" />
          <div className="form-grid">
            <Field label="Default payment terms" value={draft.invoicePreferences.defaultPaymentTerms} onChange={(value) => setDraft({ ...draft, invoicePreferences: { ...draft.invoicePreferences, defaultPaymentTerms: value } })} className="form-grid__wide" />
            <label className="field form-grid__wide">
              <span>Terms and conditions</span>
              <textarea rows={5} maxLength={4000} value={draft.invoicePreferences.termsAndConditions} onChange={(event) => setDraft({ ...draft, invoicePreferences: { ...draft.invoicePreferences, termsAndConditions: event.target.value } })} />
              <small>Included in new bill snapshots. Existing bills keep their saved version.</small>
            </label>
            <div className="checkbox-group form-grid__wide">
              <Checkbox label="Show company logo on bills" checked={draft.invoicePreferences.showLogo} onChange={(checked) => setDraft({ ...draft, invoicePreferences: { ...draft.invoicePreferences, showLogo: checked } })} />
              <Checkbox label="Show authorized signature area" checked={draft.invoicePreferences.showSignature} onChange={(checked) => setDraft({ ...draft, invoicePreferences: { ...draft.invoicePreferences, showSignature: checked } })} />
              <Checkbox label="Show company stamp area" checked={draft.invoicePreferences.showCompanyStamp} onChange={(checked) => setDraft({ ...draft, invoicePreferences: { ...draft.invoicePreferences, showCompanyStamp: checked } })} />
            </div>
          </div>
        </section>
        <div className="sticky-form-actions">
          <span>Changes apply to new bills. Saved bill versions remain unchanged.</span>
          <button className="button button--primary" type="submit" disabled={busy}>{busy ? "Saving settings…" : "Save company settings"}<Check size={17} /></button>
        </div>
      </form>
      <section className="surface-panel form-panel">
        <SectionHeading title="Account security" />
        <p className="subtle-copy">Update the password you use to sign in to this Client workspace.</p>
        <Link className="button button--secondary" to="/change-password"><ArrowRight size={16} />Change password</Link>
      </section>
    </div>
  );
}

export function ActivityPage() {
  const [entries, setEntries] = useState<Array<{ _id: string; actorRole: string; action: string; entityType: string; timestamp: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api<{ entries: typeof entries }>("/audit?limit=100");
      setEntries(result.entries);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Activity could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  return (
    <div className="page-stack">
      <PageHeader title="Activity" description="A record of bill, buyer, and company changes in this workspace." />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {loading ? <LoadingState label="Loading activity" /> : entries.length === 0 ? (
        <section className="surface-panel"><p className="empty-copy">There is no recorded activity yet.</p></section>
      ) : (
        <section className="surface-panel activity-history">
          <ol className="history-list">
            {entries.map((entry) => (
              <li key={entry._id}>
                <span className="history-list__dot" />
                <span className="history-list__event">
                  <strong>{activityName(entry.action)}</strong>
                  <small>{entry.entityType} · {entry.actorRole}</small>
                </span>
                <time dateTime={entry.timestamp}>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(entry.timestamp))}</time>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function activityName(action: string): string {
  const names: Record<string, string> = {
    "client.bill.draft_saved": "Bill draft saved",
    "client.bill.generated": "Bill generated",
    "client.bill.edited": "Bill version updated",
    "client.bill.pdf_downloaded": "Bill PDF downloaded",
    "client.bill.print_initiated": "Bill print opened",
    "client.buyer.created": "Buyer added",
    "client.buyer.updated": "Buyer details updated",
    "client.buyer.deleted": "Buyer removed",
    "client.profile.updated": "Company profile updated",
    "client.addresses.updated": "Company addresses updated",
    "client.contacts.updated": "Company contacts updated",
    "client.gst-registrations.updated": "GST registrations updated",
    "client.logo.updated": "Company logo updated",
    "client.logo.deleted": "Company logo removed",
    "client.onboarding.completed": "Company setup completed",
  };
  return names[action] ?? "Workspace updated";
}

function updateContact(
  _draft: ProfileDraft,
  setDraft: Dispatch<SetStateAction<ProfileDraft | null>>,
  index: number,
  key: keyof Contact,
  value: string,
) {
  setDraft((current) => current
    ? { ...current, contacts: current.contacts.map((contact, row) => row === index ? { ...contact, [key]: value } : contact) }
    : current);
}

function updateAddress<K extends keyof Address>(
  _draft: ProfileDraft,
  setDraft: Dispatch<SetStateAction<ProfileDraft | null>>,
  index: number,
  key: K,
  value: Address[K],
) {
  setDraft((current) => current
    ? { ...current, addresses: current.addresses.map((address, row) => row === index ? { ...address, [key]: value } : address) }
    : current);
}

function updateRegistration<K extends keyof GstRegistration>(
  _draft: ProfileDraft,
  setDraft: Dispatch<SetStateAction<ProfileDraft | null>>,
  index: number,
  key: K,
  value: GstRegistration[K],
) {
  setDraft((current) => current
    ? { ...current, gstRegistrations: current.gstRegistrations.map((registration, row) => row === index ? { ...registration, [key]: value } : registration) }
    : current);
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  maxLength,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  maxLength?: number;
  className?: string;
}) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <label className={`field ${className}`} htmlFor={id}>
      <span>{label}{required && <span className="required-mark"> *</span>}</span>
      <input id={id} type={type} required={required} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[] | Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => {
          const item = typeof option === "string" ? { value: option, label: option } : option;
          return <option key={item.value} value={item.value}>{item.label}</option>;
        })}
      </select>
    </label>
  );
}

function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="checkbox-field">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("The selected logo could not be read."));
    });
    reader.addEventListener("error", () => reject(new Error("The selected logo could not be read.")));
    reader.readAsDataURL(file);
  });
}
