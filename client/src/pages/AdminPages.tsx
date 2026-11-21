import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowDownRight, ArrowUpRight, Building2, CircleCheck, KeyRound, Plus, Search, ShieldAlert, Users } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { EmptyState, ErrorNotice, formatDate, initials, LoadingState, PageHeader, SectionHeading } from "../components/ui";

type AdminOverview = {
  totalClients: number;
  activeClients: number;
  frozenClients: number;
  incompleteProfiles: number;
  recentlyCreated: Array<{
    id: string;
    companyName: string;
    createdAt: string;
    account: { name: string; email: string } | null;
  }>;
};

type ClientRow = {
  id: string;
  legalName: string;
  tradeName: string;
  isFrozen: boolean;
  frozenAt: string | null;
  frozenReason: string;
  createdAt: string;
  account: {
    id: string;
    name: string;
    email: string;
    username: string | null;
    isActive: boolean;
    onboardingCompleted: boolean;
  } | null;
};

type Pagination = { page: number; limit: number; total: number; pages: number };

export function AdminOverviewPage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setOverview(await api<AdminOverview>("/admin/overview"));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "The overview could not be loaded.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  if (!overview && !error) return <LoadingState label="Loading the platform overview" />;

  return (
    <div className="page-stack">
      <PageHeader
        title="Platform overview"
        description="A current view of Client accounts and their setup status."
        action={<Link className="button button--primary" to="/admin/clients"><Plus size={17} />Create Client account</Link>}
      />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {overview && (
        <>
          <div className="stat-grid stat-grid--four">
            <Stat label="Client accounts" value={overview.totalClients} note="Across the platform" icon={<Building2 size={18} />} />
            <Stat label="Active accounts" value={overview.activeClients} note="Access available" icon={<CircleCheck size={18} />} />
            <Stat label="Frozen accounts" value={overview.frozenClients} note="Admin action required" icon={<ShieldAlert size={18} />} tone="warning" />
            <Stat label="Setup in progress" value={overview.incompleteProfiles} note="Onboarding not complete" icon={<Users size={18} />} />
          </div>
          <section className="surface-panel">
            <SectionHeading
              title="Recently added"
              action={<Link className="text-link" to="/admin/clients">View all accounts <ArrowUpRight size={15} /></Link>}
            />
            {overview.recentlyCreated.length === 0 ? (
              <EmptyState
                title="No Client accounts yet"
                description="Create an account to give a company access to its billing workspace."
                action={<Link className="button button--secondary" to="/admin/clients"><Plus size={16} />Create a Client</Link>}
              />
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Company</th><th>Client Name</th><th>Created</th><th /></tr></thead>
                  <tbody>
                    {overview.recentlyCreated.map((client) => (
                      <tr key={client.id}>
                        <td><span className="table-primary">{client.companyName || "Company name not set"}</span></td>
                        <td>
                          <span className="table-primary">{client.account?.name ?? "Account unavailable"}</span>
                          {client.account?.email && <span className="table-secondary">{client.account.email}</span>}
                        </td>
                        <td>{formatDate(client.createdAt)}</td>
                        <td className="table-action">
                          <Link className="icon-link" to={`/admin/clients/${client.id}`} aria-label={`Open ${client.companyName || "Client"} account`}>
                            <ArrowUpRight size={17} />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <p className="data-footnote">Account and setup counts are loaded from the current workspace records.</p>
        </>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  note,
  icon,
  tone,
}: {
  label: string;
  value: number;
  note: string;
  icon: React.ReactNode;
  tone?: "warning";
}) {
  return (
    <section className={`stat-panel${tone ? " stat-panel--warning" : ""}`}>
      <div className="stat-panel__top">
        <span>{label}</span>
        <span className="stat-panel__icon">{icon}</span>
      </div>
      <strong className="stat-panel__value">{value.toLocaleString("en-IN")}</strong>
      <span className="stat-panel__note">{note}</span>
    </section>
  );
}

export function AdminClientsPage() {
  const navigate = useNavigate();
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: 25, total: 0, pages: 0 });
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [onboarding, setOnboarding] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [draft, setDraft] = useState({ companyName: "", name: "", email: "", username: "", phone: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page), limit: "25", status, onboarding });
    if (query.trim()) params.set("q", query.trim());
    try {
      const result = await api<{ clients: ClientRow[]; pagination: Pagination }>(`/admin/clients?${params}`);
      setClients(result.clients);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Client accounts could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [page, status, onboarding, query]);

  useEffect(() => { void load(); }, [load]);

  async function createClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setSuccess("");
    setTemporaryPassword("");
    try {
      const body = {
        companyName: draft.companyName,
        name: draft.name,
        email: draft.email,
        username: draft.username || undefined,
        phone: draft.phone,
      };
      const result = await api<{
        client: { id: string };
        temporaryPassword?: string;
      }>("/admin/clients", { method: "POST", body: JSON.stringify(body) });
      setSuccess("Client account created.");
      setTemporaryPassword(result.temporaryPassword ?? "");
      setDraft({ companyName: "", name: "", email: "", username: "", phone: "" });
      setPage(1);
      await load();
      if (!result.temporaryPassword) navigate(`/admin/clients/${result.client.id}`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Client account could not be created.");
    } finally {
      setSubmitting(false);
    }
  }

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      setSuccess("Temporary password copied.");
    } catch {
      setError("Copy was blocked by the browser. Select the password and copy it manually.");
    }
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Client accounts"
        description="Create company access and keep account details up to date."
        action={
          <button className="button button--primary" type="button" onClick={() => setFormOpen((open) => !open)}>
            <Plus size={17} />{formOpen ? "Close form" : "Create Client"}
          </button>
        }
      />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {success && <div className="notice notice--success" role="status">{success}</div>}
      {temporaryPassword && (
        <section className="credential-reveal" aria-label="Temporary password">
          <div>
            <strong>Share this temporary password with the Client.</strong>
            <p>The Client must replace it at first sign-in. Store or share it using your normal secure process.</p>
          </div>
          <code>{temporaryPassword}</code>
          <button className="button button--secondary" type="button" onClick={() => void copyPassword()}>Copy password</button>
        </section>
      )}

      {formOpen && (
        <section className="surface-panel form-panel">
          <SectionHeading title="New Client account" />
          <form className="form-grid" onSubmit={(event) => void createClient(event)}>
            <Field label="Company name" required value={draft.companyName} onChange={(value) => setDraft({ ...draft, companyName: value })} />
            <Field label="Client Name" required value={draft.name} onChange={(value) => setDraft({ ...draft, name: value })} />
            <Field label="Email address" type="email" required value={draft.email} onChange={(value) => setDraft({ ...draft, email: value })} />
            <Field label="Username" hint="Optional. The email can also be used to sign in." value={draft.username} onChange={(value) => setDraft({ ...draft, username: value })} />
            <Field label="Phone" type="tel" value={draft.phone} onChange={(value) => setDraft({ ...draft, phone: value })} />
            <div className="form-actions form-grid__wide">
              <button className="button button--primary" type="submit" disabled={submitting}>
                {submitting ? "Creating account…" : "Create Client account"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="surface-panel">
        <div className="filter-toolbar">
          <label className="search-field">
            <Search aria-hidden="true" size={18} />
            <span className="sr-only">Search Client accounts</span>
            <input
              type="search"
              placeholder="Search company, contact, or email"
              value={query}
              onChange={(event) => { setPage(1); setQuery(event.target.value); }}
            />
          </label>
          <label className="select-filter">
            <span className="sr-only">Account status</span>
            <select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
              <option value="all">All account statuses</option>
              <option value="active">Active</option>
              <option value="frozen">Frozen</option>
            </select>
          </label>
          <label className="select-filter">
            <span className="sr-only">Setup status</span>
            <select value={onboarding} onChange={(event) => { setPage(1); setOnboarding(event.target.value); }}>
              <option value="all">All setup statuses</option>
              <option value="complete">Setup complete</option>
              <option value="incomplete">Setup in progress</option>
            </select>
          </label>
        </div>
        {loading ? <LoadingState label="Loading Client accounts" /> : clients.length === 0 ? (
          <EmptyState
            title={query || status !== "all" || onboarding !== "all" ? "No accounts match these filters" : "No Client accounts yet"}
            description={query || status !== "all" || onboarding !== "all" ? "Try a different search or clear one of the filters." : "Create a Client account to start a company workspace."}
            action={query || status !== "all" || onboarding !== "all"
              ? <button className="button button--secondary" type="button" onClick={() => { setQuery(""); setStatus("all"); setOnboarding("all"); }}>Clear filters</button>
              : undefined}
          />
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Company</th><th>Client Name</th><th>Access</th><th>Setup</th><th>Added</th><th /></tr></thead>
                <tbody>
                  {clients.map((client) => (
                    <tr key={client.id}>
                      <td><span className="table-primary">{client.tradeName || client.legalName || "Company name not set"}</span>
                        {client.legalName && client.tradeName && <span className="table-secondary">{client.legalName}</span>}
                      </td>
                      <td><span className="table-primary">{client.account?.name ?? "Account unavailable"}</span>
                        {client.account?.email && <span className="table-secondary">{client.account.email}</span>}
                      </td>
                      <td><StatusPill tone={client.isFrozen ? "warning" : "success"}>{client.isFrozen ? "Frozen" : "Active"}</StatusPill></td>
                      <td><StatusPill tone={client.account?.onboardingCompleted ? "success" : "neutral"}>{client.account?.onboardingCompleted ? "Complete" : "In progress"}</StatusPill></td>
                      <td>{formatDate(client.createdAt)}</td>
                      <td className="table-action"><Link className="button button--small button--secondary" to={`/admin/clients/${client.id}`}>Manage</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={pagination} onPage={setPage} />
          </>
        )}
      </section>
    </div>
  );
}

type ClientDetail = {
  id: string;
  legalName: string;
  tradeName: string;
  isFrozen: boolean;
  frozenAt: string | null;
  frozenReason: string;
  contacts: Array<{ name: string; phone: string; email: string; isDefault: boolean }>;
  createdAt: string;
  account: {
    _id: string;
    name: string;
    email: string;
    username?: string | null;
    isActive: boolean;
    onboardingCompleted: boolean;
  } | null;
};

export function AdminClientDetailPage() {
  const { clientId = "" } = useParams();
  const [client, setClient] = useState<ClientDetail | null>(null);
  const [draft, setDraft] = useState({ companyName: "", name: "", email: "", username: "", phone: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [freezeReason, setFreezeReason] = useState("");
  const [freezeForm, setFreezeForm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api<{ client: ClientDetail }>(`/admin/clients/${clientId}`);
      setClient(result.client);
      setDraft({
        companyName: result.client.tradeName || result.client.legalName,
        name: result.client.account?.name ?? "",
        email: result.client.account?.email ?? "",
        username: result.client.account?.username ?? "",
        phone: result.client.contacts.find((contact) => contact.isDefault)?.phone ?? "",
      });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Client account could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`/admin/clients/${clientId}`, {
        method: "PATCH",
        body: JSON.stringify({
          companyName: draft.companyName,
          name: draft.name,
          email: draft.email,
          username: draft.username || null,
          phone: draft.phone,
        }),
      });
      setNotice("Client account details saved.");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Changes could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    setBusy(true);
    setError("");
    setNotice("");
    setPassword("");
    try {
      const result = await api<{ temporaryPassword?: string; message: string }>(`/admin/clients/${clientId}/reset-password`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setPassword(result.temporaryPassword ?? "");
      setNotice(result.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "The password could not be reset.");
    } finally {
      setBusy(false);
    }
  }

  async function changeAccess(action: "freeze" | "unfreeze") {
    if (action === "freeze" && !window.confirm("Freeze this Client’s access? Existing sessions will no longer be able to use the workspace.")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`/admin/clients/${clientId}/${action}`, {
        method: "POST",
        body: JSON.stringify({ reason: freezeReason }),
      });
      setFreezeForm(false);
      setNotice(action === "freeze" ? "Client access frozen." : "Client access restored.");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "The access status could not be changed.");
    } finally {
      setBusy(false);
    }
  }

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(password);
      setNotice("Temporary password copied.");
    } catch {
      setError("Copy was blocked by the browser. Select the password and copy it manually.");
    }
  }

  if (loading) return <LoadingState label="Loading Client account" />;
  if (!client) return <div className="page-stack"><PageHeader title="Client account" /><ErrorNotice message={error || "This Client account could not be found."} onRetry={() => void load()} /></div>;

  return (
    <div className="page-stack">
      <PageHeader
        title={client.tradeName || client.legalName || "Client account"}
        description={`Account created ${formatDate(client.createdAt)} · ${client.account?.email ?? "Login account unavailable"}`}
        action={<Link className="button button--secondary" to="/admin/clients">Back to accounts</Link>}
      />
      {error && <ErrorNotice message={error} />}
      {notice && <div className="notice notice--success" role="status">{notice}</div>}
      {password && (
        <div className="credential-reveal">
          <div><strong>Temporary password</strong><p>The Client must replace it at first sign-in. Share it using your secure process.</p></div>
          <code>{password}</code>
          <button className="button button--secondary" type="button" onClick={() => void copyPassword()}>Copy password</button>
        </div>
      )}
      <div className="detail-layout">
        <section className="surface-panel">
          <SectionHeading title="Account details" />
          <form className="form-grid" onSubmit={(event) => void save(event)}>
            <Field label="Company name" required value={draft.companyName} onChange={(value) => setDraft({ ...draft, companyName: value })} />
            <Field label="Client Name" required value={draft.name} onChange={(value) => setDraft({ ...draft, name: value })} />
            <Field label="Email address" type="email" required value={draft.email} onChange={(value) => setDraft({ ...draft, email: value })} />
            <Field label="Username" value={draft.username} onChange={(value) => setDraft({ ...draft, username: value })} />
            <Field label="Phone" type="tel" value={draft.phone} onChange={(value) => setDraft({ ...draft, phone: value })} />
            <div className="form-actions form-grid__wide">
              <button className="button button--primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save account details"}</button>
            </div>
          </form>
        </section>
        <aside className="detail-aside">
          <section className="surface-panel access-panel">
            <SectionHeading title="Access status" />
            <StatusPill tone={client.isFrozen ? "warning" : "success"}>{client.isFrozen ? "Frozen" : "Active"}</StatusPill>
            {client.isFrozen && <p className="subtle-copy">{client.frozenReason || "No reason recorded."}</p>}
            <div className="access-divider" />
            <span className="subtle-label">Company setup</span>
            <StatusPill tone={client.account?.onboardingCompleted ? "success" : "neutral"}>
              {client.account?.onboardingCompleted ? "Complete" : "In progress"}
            </StatusPill>
            <button className="button button--secondary button--wide" type="button" disabled={busy} onClick={() => void resetPassword()}>
              <KeyRound size={16} />Reset password
            </button>
            {client.isFrozen ? (
              <button className="button button--primary button--wide" type="button" disabled={busy} onClick={() => void changeAccess("unfreeze")}>
                Restore access
              </button>
            ) : (
              <div className="freeze-action">
                {!freezeForm ? (
                  <button className="button button--danger-soft button--wide" type="button" disabled={busy} onClick={() => setFreezeForm(true)}>
                    <ShieldAlert size={16} />Freeze access
                  </button>
                ) : (
                  <div className="freeze-form">
                    <label className="field">
                      <span>Reason (optional)</span>
                      <textarea rows={3} maxLength={500} value={freezeReason} onChange={(event) => setFreezeReason(event.target.value)} />
                    </label>
                    <button className="button button--danger button--wide" type="button" disabled={busy} onClick={() => void changeAccess("freeze")}>
                      Confirm freeze
                    </button>
                    <button className="button button--text button--wide" type="button" onClick={() => setFreezeForm(false)}>Cancel</button>
                  </div>
                )}
              </div>
            )}
          </section>
          <section className="surface-panel contact-card">
            <span className="contact-card__avatar">{initials(client.account?.name ?? "")}</span>
            <div>
              <strong>{client.account?.name ?? "Client Name"}</strong>
              <span>{client.account?.email ?? "No email available"}</span>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  hint?: string;
}) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <label className="field" htmlFor={id}>
      <span>{label}{required && <span className="required-mark"> *</span>}</span>
      <input id={id} type={type} required={required} value={value} onChange={(event) => onChange(event.target.value)} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

function StatusPill({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: "success" | "warning" | "neutral";
}) {
  return <span className={`status-pill status-pill--${tone}`}><span />{children}</span>;
}

function PaginationBar({
  pagination,
  onPage,
}: {
  pagination: Pagination;
  onPage: (page: number) => void;
}) {
  if (pagination.pages <= 1) return null;
  const first = (pagination.page - 1) * pagination.limit + 1;
  const last = Math.min(pagination.page * pagination.limit, pagination.total);
  return (
    <div className="pagination-bar">
      <span>Showing {first}–{last} of {pagination.total}</span>
      <div>
        <button className="button button--small button--secondary" type="button" disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}>
          <ArrowDownRight className="rotate-45" size={14} />Previous
        </button>
        <button className="button button--small button--secondary" type="button" disabled={pagination.page >= pagination.pages} onClick={() => onPage(pagination.page + 1)}>
          Next<ArrowUpRight size={14} />
        </button>
      </div>
    </div>
  );
}
