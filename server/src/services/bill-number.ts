import { BillCounter } from "../models/BillCounter.js";

type BillNumber = {
  billNumber: string;
  financialYear: string;
  sequenceNumber: number;
};

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === 11000;
}

export async function allocateBillNumber(
  clientId: string,
  invoiceDate: string,
  prefix: string,
  startingSequence: number,
): Promise<BillNumber> {
  const financialYear = financialYearFor(invoiceDate);
  const filter = { clientId, financialYear };
  const update = {
    $inc: { lastSequence: 1 },
    $setOnInsert: { prefix, startingSequence },
  };
  let counter: InstanceType<typeof BillCounter> | null;

  try {
    counter = await BillCounter.findOneAndUpdate(filter, update, {
      new: true,
      upsert: true,
      runValidators: true,
    });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    counter = await BillCounter.findOneAndUpdate(
      filter,
      { $inc: { lastSequence: 1 } },
      { new: true, runValidators: true },
    );
    if (!counter) throw error;
  }

  if (!counter) throw new Error("Invoice number counter could not be allocated.");
  const sequenceNumber = counter.startingSequence + counter.lastSequence - 1;
  return {
    billNumber: `${counter.prefix}/${financialYear}/${String(sequenceNumber).padStart(4, "0")}`,
    financialYear,
    sequenceNumber,
  };
}

export function financialYearFor(invoiceDate: string): string {
  const date = new Date(`${invoiceDate}T00:00:00.000Z`);
  const startYear = date.getUTCMonth() >= 3 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  return `${startYear}-${String(startYear + 1).slice(-2)}`;
}
