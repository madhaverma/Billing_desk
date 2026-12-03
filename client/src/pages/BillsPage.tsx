import { useCallback, useEffect, useState } from "react";
import { Download, FilePlus2, Printer, Search, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { api, apiUrl } from "../lib/api";
import { EmptyState, ErrorNotice, formatCurrency, formatDate, LoadingState, PageHeader } from "../components/ui";

type BillRow = {
  id: string;
  billNumber: string;
  buyerName: string;
  billDate: string;
  taxableValue: string;
  taxAmount: string;
  grandTotal: string;
  lastUpdatedAt: string;
  currentVersion: number;
  status: "issued" | "void";
};

type Pagination = { page: number; limit: number; total: number; pages: number };

export function BillsPage() {
  const [bills, setBills] = useState<BillRow[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: 25, total: 0, pages: 0 });
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deletingBillId, setDeletingBillId] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page), limit: "25", status });
    if (search) params.set("q", search);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    try {
      const result = await api<{ bills: BillRow[]; pagination: Pagination }>(`/client/bills?${params}`);
      setBills(result.bills);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Bills could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [page, status, search, from, to]);

  useEffect(() => { void load(); }, [load]);

  async function deleteBill(bill: BillRow) {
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

  return (
    <div className="page-stack">
      <PageHeader
        title="Bills"
        description="Search, review, and print the bill versions saved to this workspace."
        action={<Link className="button button--primary" to="/app/bills/new"><FilePlus2 size={17} />Create a bill</Link>}
      />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {notice && <div className="notice notice--success" role="status">{notice}</div>}
      <section className="surface-panel">
        <div className="filter-toolbar bill-filter-toolbar">
          <label className="search-field">
            <Search aria-hidden="true" size={18} />
            <span className="sr-only">Search bills by number or buyer</span>
            <input type="search" placeholder="Search bill number or buyer" value={query} onChange={(event) => { setPage(1); setQuery(event.target.value); }} />
          </label>
          <label className="date-filter"><span>From</span><input aria-label="Bills from date" type="date" value={from} onChange={(event) => { setPage(1); setFrom(event.target.value); }} /></label>
          <label className="date-filter"><span>To</span><input aria-label="Bills to date" type="date" value={to} onChange={(event) => { setPage(1); setTo(event.target.value); }} /></label>
          <label className="select-filter">
            <span className="sr-only">Bill status</span>
            <select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
              <option value="all">All statuses</option>
              <option value="issued">Issued</option>
              <option value="void">Void</option>
            </select>
          </label>
        </div>
        {loading ? <LoadingState label="Loading bills" /> : bills.length === 0 ? (
          <EmptyState
            title={search || from || to || status !== "all" ? "No bills match these filters" : "No bills yet"}
            description={search || from || to || status !== "all" ? "Adjust the search or date range and try again." : "Create the first bill for your company workspace."}
            action={search || from || to || status !== "all"
              ? <button className="button button--secondary" type="button" onClick={() => { setQuery(""); setFrom(""); setTo(""); setStatus("all"); }}>Clear filters</button>
              : <Link className="button button--secondary" to="/app/bills/new"><FilePlus2 size={16} />Create your first bill</Link>}
          />
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table bill-table">
                <thead><tr><th>Bill number</th><th>Buyer</th><th>Bill date</th><th>Taxable value</th><th>Tax</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {bills.map((bill) => (
                    <tr key={bill.id}>
                      <td data-label="Bill number"><Link className="table-link" to={`/app/bills/${bill.id}`}>{bill.billNumber}</Link>
                        {bill.currentVersion > 1 && <span className="table-secondary">Version {bill.currentVersion}</span>}
                      </td>
                      <td data-label="Buyer"><span className="table-primary">{bill.buyerName}</span></td>
                      <td data-label="Bill date">{formatDate(bill.billDate)}</td>
                      <td data-label="Taxable value" className="numeric-cell">{formatCurrency(bill.taxableValue)}</td>
                      <td data-label="Tax" className="numeric-cell">{formatCurrency(bill.taxAmount)}</td>
                      <td data-label="Total" className="numeric-cell numeric-cell--strong">{formatCurrency(bill.grandTotal)}</td>
                      <td data-label="Status"><span className={`status-pill status-pill--${bill.status === "issued" ? "success" : "neutral"}`}><span />{bill.status === "issued" ? "Issued" : "Void"}</span></td>
                      <td className="row-actions">
                        <Link className="icon-link" to={`/app/bills/${bill.id}`} aria-label={`View ${bill.billNumber}`}><Search size={16} /></Link>
                        <a className="icon-link" href={apiUrl(`/client/bills/${bill.id}/pdf/download`)} aria-label={`Download PDF for ${bill.billNumber}`}><Download size={16} /></a>
                        <Link className="icon-link" to={`/app/bills/${bill.id}/print`} aria-label={`Print ${bill.billNumber}`}><Printer size={16} /></Link>
                        <button className="icon-link icon-link--danger" type="button" aria-label={`Delete ${bill.billNumber ?? "draft"}`} title="Delete bill" disabled={deletingBillId === bill.id} onClick={() => void deleteBill(bill)}><Trash2 size={16} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pagination.pages > 1 && (
              <div className="pagination-bar">
                <span>Showing {(page - 1) * pagination.limit + 1}–{Math.min(page * pagination.limit, pagination.total)} of {pagination.total}</span>
                <div>
                  <button className="button button--small button--secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
                  <span className="page-count">Page {page} of {pagination.pages}</span>
                  <button className="button button--small button--secondary" type="button" disabled={page >= pagination.pages} onClick={() => setPage((current) => current + 1)}>Next</button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
