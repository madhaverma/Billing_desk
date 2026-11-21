import { useCallback, useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, FilePlus2, FileText, ReceiptText, WalletCards } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { EmptyState, ErrorNotice, formatCurrency, formatDate, LoadingState, PageHeader, SectionHeading } from "../components/ui";

type DashboardData = {
  totalBills: number;
  billsThisMonth: number;
  totalAmount: string;
  recentBills: Array<{
    id: string;
    billNumber: string;
    buyerName: string;
    billDate: string;
    grandTotal: string;
    currentVersion: number;
  }>;
  recentActivity: Array<{
    _id: string;
    action: string;
    entityType: string;
    timestamp: string;
  }>;
};

const activityLabels: Record<string, string> = {
  "client.bill.draft_saved": "Bill draft saved",
  "client.bill.generated": "Bill generated",
  "client.bill.edited": "Bill updated",
  "client.bill.pdf_downloaded": "Bill PDF downloaded",
  "client.bill.print_initiated": "Bill print opened",
  "client.buyer.created": "Buyer added",
  "client.buyer.updated": "Buyer details updated",
  "client.profile.updated": "Company profile updated",
  "client.onboarding.completed": "Company setup completed",
};

export function ClientDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await api<DashboardData>("/client/dashboard"));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "The dashboard could not be loaded.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  if (!data && !error) return <LoadingState label="Loading your billing overview" />;

  return (
    <div className="page-stack">
      <PageHeader
        title="Billing overview"
        description="A working view of the bills saved to your company workspace."
        action={<Link className="button button--primary" to="/app/bills/new"><FilePlus2 size={17} />Create a bill</Link>}
      />
      {error && <ErrorNotice message={error} onRetry={() => void load()} />}
      {data && (
        <>
          <div className="stat-grid stat-grid--three">
            <section className="stat-panel">
              <div className="stat-panel__top"><span>Bills recorded</span><span className="stat-panel__icon"><ReceiptText size={18} /></span></div>
              <strong className="stat-panel__value">{data.totalBills.toLocaleString("en-IN")}</strong>
              <span className="stat-panel__note">Issued bills in this workspace</span>
            </section>
            <section className="stat-panel stat-panel--accent">
              <div className="stat-panel__top"><span>Created this month</span><span className="stat-panel__icon"><ArrowUpRight size={18} /></span></div>
              <strong className="stat-panel__value">{data.billsThisMonth.toLocaleString("en-IN")}</strong>
              <span className="stat-panel__note">Based on bill record dates</span>
            </section>
            <section className="stat-panel">
              <div className="stat-panel__top"><span>Recorded bill value</span><span className="stat-panel__icon"><WalletCards size={18} /></span></div>
              <strong className="stat-panel__value stat-panel__value--currency">{formatCurrency(data.totalAmount)}</strong>
              <span className="stat-panel__note">Total of issued bill versions in this workspace</span>
            </section>
          </div>

          <div className="dashboard-grid">
            <section className="surface-panel dashboard-main-panel">
              <SectionHeading title="Recent bills" action={<Link className="text-link" to="/app/bills">All bills <ArrowUpRight size={15} /></Link>} />
              {data.recentBills.length === 0 ? (
                <EmptyState
                  title="Your bill list starts here"
                  description="Create a bill after your company profile and buyer details are ready."
                  action={<Link className="button button--secondary" to="/app/bills/new"><FilePlus2 size={16} />Create your first bill</Link>}
                />
              ) : (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead><tr><th>Bill number</th><th>Buyer</th><th>Bill date</th><th>Amount</th><th /></tr></thead>
                    <tbody>
                      {data.recentBills.map((bill) => (
                        <tr key={bill.id}>
                          <td data-label="Bill number"><Link className="table-link" to={`/app/bills/${bill.id}`}>{bill.billNumber}</Link>
                            {bill.currentVersion > 1 && <span className="table-secondary">Version {bill.currentVersion}</span>}
                          </td>
                          <td data-label="Buyer"><span className="table-primary">{bill.buyerName}</span></td>
                          <td data-label="Bill date">{formatDate(bill.billDate)}</td>
                          <td data-label="Amount" className="numeric-cell">{formatCurrency(bill.grandTotal)}</td>
                          <td className="table-action"><Link className="icon-link" to={`/app/bills/${bill.id}`} aria-label={`View bill ${bill.billNumber}`}><ArrowUpRight size={17} /></Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <section className="surface-panel activity-panel">
              <SectionHeading title="Recent activity" action={<Link className="text-link" to="/app/activity">Activity log <ArrowUpRight size={15} /></Link>} />
              {data.recentActivity.length === 0 ? (
                <div className="activity-empty">
                  <span><FileText size={18} /></span>
                  <p>Changes to bills, buyers, and company details will appear here.</p>
                </div>
              ) : (
                <ul className="activity-list">
                  {data.recentActivity.map((item, index) => (
                    <li key={item._id}>
                      <span className={`activity-marker${index === 0 ? " activity-marker--current" : ""}`} />
                      <span className="activity-list__content">
                        <strong>{activityLabels[item.action] ?? "Workspace updated"}</strong>
                        <small>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.timestamp))}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="activity-panel__footer">
                <span>Workspace history</span>
                <ArrowDownRight aria-hidden="true" size={16} />
              </div>
            </section>
          </div>
          <p className="data-footnote">Only bills and activity belonging to your signed-in company are shown.</p>
        </>
      )}
    </div>
  );
}
