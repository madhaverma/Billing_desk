import mongoose from "mongoose";
import { AuditLog } from "../models/AuditLog.js";
import { Bill } from "../models/Bill.js";
import type { BillSnapshot } from "./bill-snapshot.js";

type DashboardTotals = {
  totalBills: number;
  billsThisMonth: number;
  totalAmount: mongoose.Types.Decimal128;
};

export async function getClientDashboard(clientId: string): Promise<Record<string, unknown>> {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [summaries, recentBills, recentActivity] = await Promise.all([
    Bill.aggregate<DashboardTotals>([
      { $match: { clientId: new mongoose.Types.ObjectId(clientId), status: "issued" } },
      {
        $group: {
          _id: null,
          totalBills: { $sum: 1 },
          billsThisMonth: { $sum: { $cond: [{ $gte: ["$createdAt", monthStart] }, 1, 0] } },
          totalAmount: { $sum: { $toDecimal: "$currentSnapshot.totals.grandTotal" } },
        },
      },
    ]),
    Bill.find({ clientId, status: "issued" }).sort({ createdAt: -1 }).limit(5).lean(),
    AuditLog.find({ clientId })
      .sort({ timestamp: -1 })
      .limit(5)
      .select("action entityType entityId timestamp")
      .lean(),
  ]);
  const summary = summaries[0];

  return {
    totalBills: summary?.totalBills ?? 0,
    billsThisMonth: summary?.billsThisMonth ?? 0,
    totalAmount: summary?.totalAmount.toString() ?? "0.00",
    recentBills: recentBills.map((bill) => {
      const snapshot = bill.currentSnapshot as BillSnapshot;
      return {
        id: bill._id.toString(),
        billNumber: bill.billNumber,
        buyerName: String(snapshot.buyer.name ?? ""),
        billDate: snapshot.invoice.date,
        grandTotal: snapshot.totals.grandTotal,
        currentVersion: bill.currentVersion,
      };
    }),
    recentActivity,
  };
}
