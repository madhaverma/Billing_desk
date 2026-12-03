import PDFDocument from "pdfkit";
import { Decimal } from "decimal.js";
import type { BillSnapshot } from "./bill-snapshot.js";

const PAGE_MARGIN = 28;
const CONTENT_X = 36;
const CONTENT_WIDTH = 523;
const TABLE_COLUMNS = [
  { key: "serial", title: "Sr.", width: 24 },
  { key: "description", title: "DESCRIPTION OF GOODS / SERVICES", width: 180 },
  { key: "hsnSac", title: "HSN/SAC", width: 52 },
  { key: "quantity", title: "Qty", width: 48 },
  { key: "uom", title: "UOM", width: 42 },
  { key: "rate", title: "RATE (INR)", width: 88 },
  { key: "amount", title: "AMOUNT (INR)", width: 89 },
] as const;
const MIN_ITEM_TABLE_ROWS = 10;
const BLANK_ITEM_ROW_HEIGHT = 18;

function text(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function sumLegacyCharges(
  freight?: string,
  packaging?: string,
  insurance?: string,
): string {
  return new Decimal(freight ?? "0")
    .plus(packaging ?? "0")
    .plus(insurance ?? "0")
    .toDecimalPlaces(2)
    .toFixed(2);
}

function drawCell(
  document: PDFKit.PDFDocument,
  value: unknown,
  x: number,
  y: number,
  width: number,
  height: number,
  align: PDFKit.Mixins.TextOptions["align"] = "left",
  bold = false,
): void {
  document.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(7.5).fillColor("#111");
  document.text(text(value), x + 3, y + 3, {
    width: Math.max(1, width - 6),
    height: Math.max(1, height - 6),
    align,
    ellipsis: true,
  });
}

function drawTableHeader(document: PDFKit.PDFDocument, y: number): number {
  const height = 30;
  document.lineWidth(0.7).strokeColor("#222");
  document.rect(CONTENT_X, y, CONTENT_WIDTH, height).stroke();
  let x = CONTENT_X;
  for (const column of TABLE_COLUMNS) {
    drawCell(document, column.title, x, y, column.width, height, "center", true);
    if (x > CONTENT_X) document.moveTo(x, y).lineTo(x, y + height).stroke();
    x += column.width;
  }
  return y + height;
}

function drawTableRow(document: PDFKit.PDFDocument, values: readonly unknown[], y: number, height: number): number {
  document.lineWidth(0.6).strokeColor("#222");
  document.rect(CONTENT_X, y, CONTENT_WIDTH, height).stroke();
  let x = CONTENT_X;
  for (let columnIndex = 0; columnIndex < TABLE_COLUMNS.length; columnIndex += 1) {
    const column = TABLE_COLUMNS[columnIndex];
    const align = ["quantity", "rate", "amount"].includes(column.key)
      ? "right"
      : column.key === "serial" || column.key === "uom" ? "center" : "left";
    drawCell(document, values[columnIndex], x, y, column.width, height, align);
    if (columnIndex > 0) document.moveTo(x, y).lineTo(x, y + height).stroke();
    x += column.width;
  }
  return y + height;
}

function drawPageFrame(document: PDFKit.PDFDocument, pageNumber: number): void {
  const height = document.page.height - PAGE_MARGIN * 2;
  document.lineWidth(0.8).strokeColor("#222").rect(PAGE_MARGIN, PAGE_MARGIN, CONTENT_WIDTH + 16, height).stroke();
  document.font("Helvetica").fontSize(7).fillColor("#444");
  document.text(`Page ${pageNumber}`, CONTENT_X, document.page.height - PAGE_MARGIN - 12, {
    width: CONTENT_WIDTH,
    align: "right",
  });
}

function drawFirstPageHeader(document: PDFKit.PDFDocument, snapshot: BillSnapshot): number {
  const company = snapshot.company;
  let y = 34;
  document.font("Helvetica").fontSize(7.5).fillColor("#111");
  document.text(`GSTIN: ${company.gstin || "-"}   State Code: ${company.stateCode || "-"}`, CONTENT_X, y, { width: 210 });
  document.font("Helvetica-Bold").fontSize(12).text("TAX INVOICE", CONTENT_X + 210, y - 1, {
    width: 130,
    align: "center",
  });
  document.font("Helvetica").fontSize(7.5).text(`Phone: ${company.phone || "-"}`, CONTENT_X + 375, y, {
    width: 145,
    align: "right",
  });
  y += 15;

  if (company.showLogo && company.logoDataUrl) {
    const data = /^data:image\/(?:png|jpeg);base64,([A-Za-z\d+/]+={0,2})$/.exec(company.logoDataUrl);
    if (!data) throw new Error("Stored company logo is not a supported image.");
    document.image(Buffer.from(data[1], "base64"), CONTENT_X + 5, y, { fit: [54, 42] });
  }

  document.font("Helvetica-Bold").fontSize(18).text(
    company.tradeName || company.legalName,
    CONTENT_X + 64,
    y,
    { width: 400, align: "center", ellipsis: true },
  );
  y += 24;
  document.font("Helvetica-Bold").fontSize(8).text(company.businessDescription, CONTENT_X + 64, y, {
    width: 400,
    align: "center",
    ellipsis: true,
  });
  y += 13;
  const address = company.address;
  const companyAddress = [
    address.line1,
    address.line2,
    address.area,
    address.city,
    address.state,
    address.pin,
  ].filter(Boolean).join(", ");
  document.font("Helvetica").fontSize(7.5).text(companyAddress, CONTENT_X + 3, y, {
    width: CONTENT_WIDTH - 6,
    align: "center",
    ellipsis: true,
  });
  y += 13;
  document.text(company.email, CONTENT_X + 3, y, { width: CONTENT_WIDTH - 6, align: "center" });
  y += 14;
  document.moveTo(CONTENT_X, y).lineTo(CONTENT_X + CONTENT_WIDTH, y).stroke();

  const invoiceRowY = y + 4;
  const third = CONTENT_WIDTH / 3;
  document.rect(CONTENT_X, invoiceRowY, CONTENT_WIDTH, 32).stroke();
  document.moveTo(CONTENT_X + third, invoiceRowY).lineTo(CONTENT_X + third, invoiceRowY + 32).stroke();
  document.moveTo(CONTENT_X + third * 2, invoiceRowY).lineTo(CONTENT_X + third * 2, invoiceRowY + 32).stroke();
  drawCell(document, `Reverse Charge: ${snapshot.invoice.reverseCharge ? "Yes" : "No"}`, CONTENT_X, invoiceRowY, third, 32);
  drawCell(document, `Invoice No. : ${snapshot.invoice.billNumber}`, CONTENT_X + third, invoiceRowY, third, 32);
  drawCell(document, `Date: ${snapshot.invoice.date}`, CONTENT_X + third * 2, invoiceRowY, third, 32);

  const detailY = invoiceRowY + 32;
  const detailsHeight = 126;
  document.rect(CONTENT_X, detailY, CONTENT_WIDTH, detailsHeight).stroke();
  document.moveTo(CONTENT_X + CONTENT_WIDTH / 2, detailY)
    .lineTo(CONTENT_X + CONTENT_WIDTH / 2, detailY + detailsHeight).stroke();
  const buyer = snapshot.buyer;
  const leftLines = [
    `M/s ${text(buyer.name)}`,
    `Billing: ${text((buyer.billingAddress as Record<string, unknown>)?.line1)}, ${text((buyer.billingAddress as Record<string, unknown>)?.city)}`,
    `Shipping: ${text((buyer.shippingAddress as Record<string, unknown>)?.line1)}, ${text((buyer.shippingAddress as Record<string, unknown>)?.city)}`,
    `State Code: ${text(buyer.stateCode || (buyer.billingAddress as Record<string, unknown>)?.stateCode)}`,
    `GSTIN: ${text(buyer.gstin)}`,
  ];
  const other = snapshot.otherDetails;
  const rightLines = [
    `Purchase Order No.: ${other.purchaseOrderNumber}`,
    `PO Date: ${other.purchaseOrderDate}    Time of Supply: ${other.timeOfSupply}`,
    `Place of Supply: ${other.placeOfSupply}`,
    `G.R. No.: ${other.grNumber}    Date: ${other.grDate}`,
    `Vehicle No.: ${other.vehicleNumber}`,
    `Transport: ${other.transport}`,
  ];
  for (let index = 0; index < leftLines.length; index += 1) {
    document.font(index === 0 ? "Helvetica-Bold" : "Helvetica").fontSize(7.3);
    document.text(leftLines[index], CONTENT_X + 5, detailY + 6 + index * 22, {
      width: CONTENT_WIDTH / 2 - 10,
      height: 20,
      ellipsis: true,
    });
  }
  for (let index = 0; index < rightLines.length; index += 1) {
    document.font("Helvetica").fontSize(7.3);
    document.text(rightLines[index], CONTENT_X + CONTENT_WIDTH / 2 + 5, detailY + 6 + index * 19, {
      width: CONTENT_WIDTH / 2 - 10,
      height: 18,
      ellipsis: true,
    });
  }
  return detailY + detailsHeight;
}

function drawRepeatedHeader(document: PDFKit.PDFDocument, snapshot: BillSnapshot, pageNumber: number): number {
  drawPageFrame(document, pageNumber);
  document.font("Helvetica-Bold").fontSize(9).fillColor("#111");
  document.text(`${snapshot.company.tradeName || snapshot.company.legalName} - ${snapshot.invoice.billNumber} (continued)`, CONTENT_X, 36, {
    width: CONTENT_WIDTH,
    align: "center",
    ellipsis: true,
  });
  document.moveTo(CONTENT_X, 52).lineTo(CONTENT_X + CONTENT_WIDTH, 52).stroke();
  return drawTableHeader(document, 60);
}

function formatCurrency(value: string): string {
  return `Rs. ${value}`;
}

function drawReverseChargeDetails(document: PDFKit.PDFDocument, snapshot: BillSnapshot, y: number): number {
  const titleHeight = 16;
  const labelHeight = 16;
  const valueHeight = 18;
  const blockHeight = titleHeight + labelHeight + valueHeight;
  const columns: Array<[string, string]> = [
    ["Taxable amount", snapshot.totals.taxableValueAfterCharges],
    [`CGST @ ${snapshot.tax.cgstRate}%`, snapshot.totals.cgst],
    [`SGST @ ${snapshot.tax.sgstRate}%`, snapshot.totals.sgst],
    [`IGST @ ${snapshot.tax.igstRate}%`, snapshot.totals.igst],
    ["Total tax", snapshot.totals.totalTax],
  ];
  const columnWidth = CONTENT_WIDTH / columns.length;
  document.lineWidth(0.6).strokeColor("#222");
  document.rect(CONTENT_X, y, CONTENT_WIDTH, blockHeight).stroke();
  drawCell(document, "BILL AMOUNT SUBJECT TO REVERSE CHARGES", CONTENT_X, y, CONTENT_WIDTH, titleHeight, "left", true);
  document.moveTo(CONTENT_X, y + titleHeight)
    .lineTo(CONTENT_X + CONTENT_WIDTH, y + titleHeight).stroke();
  document.moveTo(CONTENT_X, y + titleHeight + labelHeight)
    .lineTo(CONTENT_X + CONTENT_WIDTH, y + titleHeight + labelHeight).stroke();

  columns.forEach(([label, value], index) => {
    const x = CONTENT_X + index * columnWidth;
    if (index > 0) document.moveTo(x, y + titleHeight).lineTo(x, y + blockHeight).stroke();
    drawCell(document, label, x, y + titleHeight, columnWidth, labelHeight, "center", true);
    drawCell(document, formatCurrency(value), x, y + titleHeight + labelHeight, columnWidth, valueHeight, "right");
  });
  return y + blockHeight;
}

export async function renderBillPdf(snapshot: BillSnapshot): Promise<Buffer> {
  const document = new PDFDocument({
    autoFirstPage: false,
    size: "A4",
    layout: "portrait",
    margins: { top: PAGE_MARGIN, right: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN },
    compress: true,
    info: { Title: `Bill ${snapshot.invoice.billNumber}` },
  });
  const chunks: Buffer[] = [];
  const output = new Promise<Buffer>((resolve, reject) => {
    document.on("data", (chunk: Buffer | Uint8Array) => chunks.push(Buffer.from(chunk)));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });

  let pageNumber = 1;
  let y: number;
  try {
    document.addPage();
    drawPageFrame(document, pageNumber);
    y = drawFirstPageHeader(document, snapshot);
    y = drawTableHeader(document, y);

    for (let index = 0; index < snapshot.lineItems.length; index += 1) {
      const item = snapshot.lineItems[index];
      document.font("Helvetica").fontSize(7.5);
      const descriptionHeight = document.heightOfString(item.description, {
        width: TABLE_COLUMNS[1].width - 8,
      });
      const rowHeight = Math.max(25, descriptionHeight + 8);
      if (y + rowHeight > document.page.height - 72) {
        pageNumber += 1;
        document.addPage();
        y = drawRepeatedHeader(document, snapshot, pageNumber);
      }

      const values = [
        String(index + 1),
        item.description,
        item.hsnSac,
        item.quantity,
        item.uom === "CUSTOM" ? item.customUnit : item.uom,
        item.rate,
        item.amount,
      ];
      y = drawTableRow(document, values, y, rowHeight);
    }

    const summaryWidth = 280;
    const totalsX = CONTENT_X + CONTENT_WIDTH - summaryWidth;
    const totals = snapshot.totals;
    const taxRows: Array<[string, string]> = snapshot.tax.mode === "intraState"
      ? [[`CGST @ ${snapshot.tax.cgstRate}%`, totals.cgst], [`SGST @ ${snapshot.tax.sgstRate}%`, totals.sgst]]
      : [[`IGST @ ${snapshot.tax.igstRate}%`, totals.igst]];
    const summaryRows: Array<[string, string]> = [
      ["Total Sale Value", totals.totalSaleValue],
      ["Discount", totals.discount],
      ["Taxable Value", totals.taxableValue],
      ["Packaging / Insurance Charges", totals.otherCharges ?? sumLegacyCharges(totals.freight, totals.packaging, totals.insurance)],
      ["Taxable Value after Charges", totals.taxableValueAfterCharges],
      ...taxRows,
      ["Round Off", totals.roundOff],
    ];
    const rowHeight = 18;
    const wordsWidth = CONTENT_WIDTH - summaryWidth - 12;
    document.font("Helvetica").fontSize(8);
    const amountWordsHeight = Math.max(12, document.heightOfString(totals.amountInWords, { width: wordsWidth }));
    const amountWordsBlockHeight = Math.max(28, 13 + amountWordsHeight + 6);
    const reverseChargeHeight = snapshot.invoice.reverseCharge ? 6 + 50 : 0;
    const summaryHeight = 7 + summaryRows.length * rowHeight + 24 + 8 + amountWordsBlockHeight + reverseChargeHeight;
    const terms = snapshot.termsAndConditions || "As agreed between the parties.";
    document.font("Helvetica").fontSize(7);
    const termsHeight = Math.max(12, document.heightOfString(terms, { width: CONTENT_WIDTH - 8 }));
    const footerHeight = 93 + termsHeight;
    const pageBottom = document.page.height - PAGE_MARGIN - 18;
    const availableForBlankRows = Math.max(0, Math.floor(
      (pageBottom - y - summaryHeight - footerHeight) / BLANK_ITEM_ROW_HEIGHT,
    ));
    const blankRowsToDraw = Math.min(
      Math.max(0, MIN_ITEM_TABLE_ROWS - snapshot.lineItems.length),
      availableForBlankRows,
    );
    for (let index = 0; index < blankRowsToDraw; index += 1) {
      y = drawTableRow(document, [], y, BLANK_ITEM_ROW_HEIGHT);
    }

    if (y + summaryHeight + footerHeight > pageBottom) {
      pageNumber += 1;
      document.addPage();
      y = drawRepeatedHeader(document, snapshot, pageNumber);
      document.font("Helvetica-Bold").fontSize(9).text("Bill totals", CONTENT_X, y + 4);
      y += 20;
    } else {
      y += 7;
    }

    for (const [label, value] of summaryRows) {
      document.rect(totalsX, y, summaryWidth, rowHeight).stroke();
      drawCell(document, label, totalsX, y, summaryWidth - 80, rowHeight);
      drawCell(document, formatCurrency(value), totalsX + summaryWidth - 80, y, 80, rowHeight, "right");
      document.moveTo(totalsX + summaryWidth - 80, y)
        .lineTo(totalsX + summaryWidth - 80, y + rowHeight).stroke();
      y += rowHeight;
    }

    document.rect(totalsX, y, summaryWidth, 24).fillAndStroke("#f1f1f1", "#222");
    drawCell(document, "GRAND TOTAL", totalsX, y, summaryWidth - 80, 24, "left", true);
    drawCell(document, formatCurrency(totals.grandTotal), totalsX + summaryWidth - 80, y, 80, 24, "right", true);
    y += 8;

    document.font("Helvetica-Bold").fontSize(8).text("Amount in words", CONTENT_X, y, { width: wordsWidth });
    document.font("Helvetica").fontSize(8).text(totals.amountInWords, CONTENT_X, y + 13, {
      width: wordsWidth,
      height: amountWordsHeight,
    });

    y += amountWordsBlockHeight;
    if (snapshot.invoice.reverseCharge) {
      y += 6;
      y = drawReverseChargeDetails(document, snapshot, y);
    }
    if (y + footerHeight > pageBottom) {
      pageNumber += 1;
      document.addPage();
      y = drawRepeatedHeader(document, snapshot, pageNumber) + 8;
    }
    document.moveTo(CONTENT_X, y).lineTo(CONTENT_X + CONTENT_WIDTH, y).stroke();
    document.font("Helvetica-Bold").fontSize(8).text("Terms & Conditions", CONTENT_X + 4, y + 5);
    document.font("Helvetica").fontSize(7).text(terms, CONTENT_X + 4, y + 18, {
      width: CONTENT_WIDTH - 8,
      height: termsHeight,
    });
    const declarationY = y + 22 + termsHeight;
    document.font("Helvetica").fontSize(6.5).text(
      `${snapshot.declaration}   E. & O.E.   Computer-generated document.`,
      CONTENT_X + 4,
      declarationY,
      { width: CONTENT_WIDTH - 8, height: 18 },
    );
    const signatureY = declarationY + 22;
    if (snapshot.company.showSignature) {
      const signatureX = CONTENT_X + CONTENT_WIDTH - 220;
      const signatureWidth = 165;
      const signatureHeight = 48;
      document.lineWidth(0.6).strokeColor("#555")
        .rect(signatureX, signatureY, signatureWidth, signatureHeight).stroke();
      document.font("Helvetica-Bold").fontSize(8).text(
        `For ${snapshot.company.tradeName || snapshot.company.legalName}`,
        signatureX + 5,
        signatureY + 4,
        { width: signatureWidth - 10, align: "center", ellipsis: true },
      );
      document.moveTo(signatureX + 12, signatureY + 29)
        .lineTo(signatureX + signatureWidth - 12, signatureY + 29).stroke();
      document.font("Helvetica").fontSize(7).text("Authorized Signatory", signatureX + 5, signatureY + 33, {
        width: signatureWidth - 10,
        align: "center",
      });
    }
    if (snapshot.company.showCompanyStamp) {
      const stampCenterX = CONTENT_X + CONTENT_WIDTH - 27;
      document.save();
      document.lineWidth(0.7).strokeColor("#555")
        .circle(stampCenterX, signatureY + 20, 20).stroke();
      document.restore();
      document.font("Helvetica").fontSize(5.5).text("COMPANY STAMP", stampCenterX - 22, signatureY + 17, {
        width: 44,
        align: "center",
      });
    }
    document.end();
  } catch (error) {
    document.destroy(error instanceof Error ? error : new Error("Bill PDF generation failed."));
  }

  return output;
}
