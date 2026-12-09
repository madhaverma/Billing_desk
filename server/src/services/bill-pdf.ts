import PDFDocument from "pdfkit";
import { Decimal } from "decimal.js";
import type { BillSnapshot } from "./bill-snapshot.js";

const PAGE_MARGIN = 28;
const CONTENT_X = 35;
const CONTENT_WIDTH = 525;
const TABLE_COLUMNS = [
  { key: "serial", title: "Sr.\nNo.", width: 24 },
  { key: "description", title: "Name of Product / Service", width: 170 },
  { key: "hsnSac", title: "HSN / SAC", width: 48 },
  { key: "quantity", title: "Qty", width: 38 },
  { key: "rate", title: "Rate", width: 55 },
  { key: "taxable", title: "Taxable\nValue", width: 66 },
  { key: "igst", title: "IGST", width: 90 },
  { key: "total", title: "Total", width: 34 },
] as const;

function text(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function display(value: unknown): string {
  const result = text(value).trim();
  return result || "-";
}

function drawText(
  document: PDFKit.PDFDocument,
  value: unknown,
  x: number,
  y: number,
  width: number,
  height: number,
  options: {
    align?: "left" | "right" | "center";
    fontSize?: number;
  } = {},
  bold = false,
): void {
  document
    .font(bold ? "Helvetica-Bold" : "Helvetica")
    .fontSize(options.fontSize ?? 7.5)
    .fillColor("#111");
  document.text(text(value), x + 3, y + 3, {
    width: Math.max(1, width - 6),
    height: Math.max(1, height - 6),
    ellipsis: true,
    align: options.align,
  });
}

function drawFrame(document: PDFKit.PDFDocument, pageNumber: number): void {
  document
    .lineWidth(0.8)
    .strokeColor("#1f4d75")
    .rect(PAGE_MARGIN, PAGE_MARGIN, document.page.width - PAGE_MARGIN * 2, document.page.height - PAGE_MARGIN * 2)
    .stroke();
}

function drawCompanyHeader(document: PDFKit.PDFDocument, snapshot: BillSnapshot): number {
  let y = 34;
  const company = snapshot.company;
  const logoWidth = 70;

  if (company.showLogo && company.logoDataUrl) {
    const match = /^data:image\/(?:png|jpeg);base64,([A-Za-z\d+/]+={0,2})$/.exec(company.logoDataUrl);
    if (match) {
      document.image(Buffer.from(match[1], "base64"), CONTENT_X, y + 4, { fit: [62, 48], align: "center", valign: "center" });
    }
  } else {
    document.rect(CONTENT_X, y + 4, 62, 48).stroke();
    document.font("Helvetica-Bold").fontSize(6).fillColor("#1f4d75");
    document.text("LOGO\nPLACEHOLDER", CONTENT_X, y + 17, { width: 62, align: "center" });
  }

  document.font("Helvetica-Bold").fontSize(17).fillColor("#1f4d75");
  document.text(company.tradeName || company.legalName, CONTENT_X + 62, y + 5, {
    width: CONTENT_WIDTH - 124,
    align: "center",
    ellipsis: true,
  });

  const address = company.address;
  document.font("Helvetica").fontSize(7).fillColor("#111");
  const addressLine = [
    address.line1,
    address.line2,
    address.area,
    address.city,
    address.state,
    address.pin,
  ].filter(Boolean).join(", ");
  document.text(addressLine || "-", CONTENT_X + 62, y + 27, {
    width: CONTENT_WIDTH - 124,
    align: "center",
    ellipsis: true,
  });
  document.text(`Email: ${company.email || "-"}`, CONTENT_X + 62, y + 42, {
    width: CONTENT_WIDTH - 124,
    align: "center",
    ellipsis: true,
  });

  document.font("Helvetica-Bold").fontSize(7).fillColor("#111");
  document.text(`GSTIN: ${display(company.gstin)}`, CONTENT_X + 380, y + 5, { width: 145, align: "right" });
  document.font("Helvetica").text(`State Code: ${display(company.stateCode)}`, CONTENT_X + 380, y + 19, { width: 145, align: "right" });
  document.text(`Phone: ${display(company.phone)}`, CONTENT_X + 380, y + 33, { width: 145, align: "right" });

  y += 58;
  document.lineWidth(0.7).strokeColor("#1f4d75").moveTo(CONTENT_X, y).lineTo(CONTENT_X + CONTENT_WIDTH, y).stroke();
  document.rect(CONTENT_X, y + 5, CONTENT_WIDTH, 24).stroke();
  document.font("Helvetica-Bold").fontSize(7).fillColor("#111");
  document.text(`GSTIN: ${display(company.gstin)}`, CONTENT_X + 4, y + 12, { width: 145 });
  document.font("Helvetica-Bold").fontSize(14).fillColor("#1f4d75");
  document.text("TAX INVOICE", CONTENT_X + 145, y + 10, { width: 235, align: "center" });
  document.font("Helvetica-Bold").fontSize(7).fillColor("#111");
  document.text("ORIGINAL FOR RECIPIENT", CONTENT_X + 380, y + 12, { width: 141, align: "right" });
  return y + 29;
}

function buyerAddress(buyer: Record<string, unknown>): string {
  const address = buyer.billingAddress as Record<string, unknown> | undefined;
  if (!address) return "-";
  const line1 = [address.line1, address.line2].filter(Boolean).join(", ");
  const line2 = [address.area, address.city].filter(Boolean).join(", ");
  const line3 = [address.state, address.pin].filter(Boolean).join(" - ");
  return [line1, line2, line3].filter(Boolean).join("\n");
}

function drawCustomerDetails(document: PDFKit.PDFDocument, snapshot: BillSnapshot, y: number): number {
  const height = 112;
  const leftWidth = 290;
  const rightWidth = CONTENT_WIDTH - leftWidth;
  document.lineWidth(0.7).strokeColor("#1f4d75");
  document.rect(CONTENT_X, y, CONTENT_WIDTH, height).stroke();
  document.moveTo(CONTENT_X + leftWidth, y).lineTo(CONTENT_X + leftWidth, y + height).stroke();

  document.font("Helvetica-Bold").fontSize(8).fillColor("#1f4d75");
  document.text("CUSTOMER DETAILS", CONTENT_X + 5, y + 5, { width: leftWidth - 10, align: "center" });

  const buyer = snapshot.buyer;
  const buyerAddressText = buyerAddress(buyer);
  document.font("Helvetica").fontSize(7.5).fillColor("#111");
  const leftRows = [
    ["M/s:", display(buyer.name)],
    ["Address:", buyerAddressText],
    ["Phone:", display(buyer.phone)],
    ["GSTIN:", display(buyer.gstin)],
    ["Place of Supply:", display(snapshot.otherDetails.placeOfSupply)],
  ];
  let leftY = y + 24;
  for (const [label, value] of leftRows) {
    const rowHeight = label === "Address:" ? 30 : 14;
    document.font("Helvetica-Bold").text(label, CONTENT_X + 5, leftY, { width: 68 });
    document.font("Helvetica").text(value, CONTENT_X + 73, leftY, {
      width: leftWidth - 78,
      height: rowHeight - 2,
      ellipsis: true,
    });
    leftY += rowHeight;
  }

  document.font("Helvetica").fontSize(7.5).fillColor("#111");
  const rightRows = [
    ["Invoice No.", display(snapshot.invoice.billNumber)],
    ["Invoice Date", display(snapshot.invoice.date)],
    ["State Code", display(buyer.stateCode || (buyer.billingAddress as Record<string, unknown> | undefined)?.stateCode || snapshot.company.stateCode)],
    ["Transport", display(snapshot.otherDetails.transport)],
    ["Vehicle Number", display(snapshot.otherDetails.vehicleNumber)],
    ["PO Number", display(snapshot.otherDetails.purchaseOrderNumber)],
    ["PO Date", display(snapshot.otherDetails.purchaseOrderDate)],
  ];
  let rowY = y;
  for (let index = 0; index < rightRows.length; index += 1) {
    const [label, value] = rightRows[index];
    const rowHeight = 16;
    document.rect(CONTENT_X + leftWidth, rowY, rightWidth, rowHeight).stroke();
    document.font("Helvetica-Bold").text(label, CONTENT_X + leftWidth + 5, rowY + 4, { width: 82 });
    document.font("Helvetica").text(value, CONTENT_X + leftWidth + 88, rowY + 4, {
      width: rightWidth - 93,
      align: "right",
      ellipsis: true,
    });
    rowY += rowHeight;
  }
  return y + height;
}

function drawTableHeader(document: PDFKit.PDFDocument, y: number, taxMode: BillSnapshot["tax"]["mode"]): number {
  const height = 34;
  document.lineWidth(0.7).strokeColor("#1f4d75");
  document.rect(CONTENT_X, y, CONTENT_WIDTH, height).stroke();
  let x = CONTENT_X;
  TABLE_COLUMNS.forEach((column, index) => {
    if (index > 0) document.moveTo(x, y).lineTo(x, y + height).stroke();
    if (column.key === "igst") {
      document.font("Helvetica-Bold").fontSize(7).fillColor("#111");
      document.text(taxMode === "interState" ? "IGST" : "CGST / SGST", x + 3, y + 4, { width: column.width - 6, align: "center" });
      document.moveTo(x, y + 17).lineTo(x + column.width, y + 17).stroke();
      document.moveTo(x + column.width / 2, y + 17).lineTo(x + column.width / 2, y + height).stroke();
      document.fontSize(6.5).text("%", x + 3, y + 20, { width: column.width / 2 - 6, align: "center" });
      document.text("Amount", x + column.width / 2 + 3, y + 20, { width: column.width / 2 - 6, align: "center" });
    } else {
      drawText(document, column.title, x, y, column.width, height, { align: "center", fontSize: 7 }, true);
    }
    x += column.width;
  });
  return y + height;
}

function drawTableRow(document: PDFKit.PDFDocument, values: readonly unknown[], y: number, height: number, isTotal = false): number {
  document.lineWidth(0.6).strokeColor("#1f4d75");
  document.rect(CONTENT_X, y, CONTENT_WIDTH, height).stroke();
  let x = CONTENT_X;
  TABLE_COLUMNS.forEach((column, index) => {
    if (index > 0) document.moveTo(x, y).lineTo(x, y + height).stroke();
    if (column.key === "igst") {
      const igstValue = text(values[index]);
      const separator = igstValue.indexOf("|");
      const percent = separator >= 0 ? igstValue.slice(0, separator).trim() : "";
      const amount = separator >= 0 ? igstValue.slice(separator + 1).trim() : "";
      document.moveTo(x + column.width / 2, y).lineTo(x + column.width / 2, y + height).stroke();
      drawText(document, percent, x, y, column.width / 2, height, { align: "right", fontSize: 7.2 }, isTotal);
      drawText(document, amount, x + column.width / 2, y, column.width / 2, height, { align: "right", fontSize: 7.2 }, isTotal);
      x += column.width;
      return;
    }
    const align = column.key === "serial" || column.key === "hsnSac" || column.key === "quantity"
      ? "center"
      : column.key === "description"
        ? "left"
        : "right";
    drawText(document, values[index], x, y, column.width, height, { align, fontSize: 7.2 }, isTotal);
    x += column.width;
  });
  return y + height;
}

function drawRepeatedHeader(document: PDFKit.PDFDocument, snapshot: BillSnapshot, pageNumber: number): number {
  drawFrame(document, pageNumber);
  document.font("Helvetica-Bold").fontSize(9).fillColor("#111");
  document.text(
    `${snapshot.company.tradeName || snapshot.company.legalName} - ${snapshot.invoice.billNumber} (continued)`,
    CONTENT_X,
    36,
    { width: CONTENT_WIDTH, align: "center", ellipsis: true },
  );
  document.moveTo(CONTENT_X, 52).lineTo(CONTENT_X + CONTENT_WIDTH, 52).stroke();
  return drawTableHeader(document, 60, snapshot.tax.mode);
}

export async function renderBillPdf(snapshot: BillSnapshot): Promise<Buffer> {
  const document = new PDFDocument({
    autoFirstPage: false,
    size: "A4",
    layout: "portrait",
    margins: { top: PAGE_MARGIN, right: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN },
    compress: true,
    info: { Title: `Tax Invoice ${snapshot.invoice.billNumber}` },
  });
  const chunks: Buffer[] = [];
  const output = new Promise<Buffer>((resolve, reject) => {
    document.on("data", (chunk: Buffer | Uint8Array) => chunks.push(Buffer.from(chunk)));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });

  let pageNumber = 1;
  try {
    document.addPage();
    drawFrame(document, pageNumber);
    let y = drawCompanyHeader(document, snapshot);
    y = drawCustomerDetails(document, snapshot, y);
    y = drawTableHeader(document, y, snapshot.tax.mode);

    for (let index = 0; index < snapshot.lineItems.length; index += 1) {
      const item = snapshot.lineItems[index];
      const rowHeight = 38;
      if (y + rowHeight > document.page.height - PAGE_MARGIN - 178) {
        pageNumber += 1;
        document.addPage();
        y = drawRepeatedHeader(document, snapshot, pageNumber);
      }
      const lineAmount = new Decimal(item.amount || "0");
      const taxPercent = snapshot.tax.mode === "interState"
        ? new Decimal(snapshot.tax.igstRate)
        : new Decimal(snapshot.tax.cgstRate).plus(snapshot.tax.sgstRate);
      const taxAmount = lineAmount.mul(taxPercent).div(100).toDecimalPlaces(2).toFixed(2);
      const values = [
        String(index + 1),
        item.description,
        item.hsnSac || "-",
        `${item.quantity} ${item.uom === "CUSTOM" ? item.customUnit : item.uom}`,
        item.rate,
        item.amount,
        `${taxPercent.toFixed(2).replace(/\.?0+$/, "")}% | ${taxAmount}`,
        item.amount,
      ];
      y = drawTableRow(document, values, y, rowHeight);
    }

    const minimumRows = 6;
    for (let index = snapshot.lineItems.length; index < minimumRows; index += 1) {
      if (y + 38 > document.page.height - PAGE_MARGIN - 178) break;
      y = drawTableRow(document, ["", "", "", "", "", "", "", ""], y, 38);
    }

    y = drawTableRow(document, [
      "",
      "Total",
      "",
      "",
      "",
      snapshot.totals.taxableValueAfterCharges,
      snapshot.tax.mode === "interState" ? snapshot.tax.igstRate : `${snapshot.tax.cgstRate}/${snapshot.tax.sgstRate}`,
      snapshot.totals.grandTotal,
    ], y, 24, true);

    const footerTop = y + 8;
    const pageBottom = document.page.height - PAGE_MARGIN - 12;
    if (footerTop + 210 > pageBottom) {
      pageNumber += 1;
      document.addPage();
      y = drawRepeatedHeader(document, snapshot, pageNumber) + 8;
    } else {
      y = footerTop;
    }

    const leftWidth = 310;
    const rightWidth = CONTENT_WIDTH - leftWidth;
    const rightX = CONTENT_X + leftWidth;
    document.lineWidth(0.7).strokeColor("#1f4d75");

    document.rect(CONTENT_X, y, leftWidth, 38).stroke();
    document.font("Helvetica-Bold").fontSize(7).fillColor("#111");
    document.text("Total in words", CONTENT_X + 5, y + 5, { width: leftWidth - 10, align: "center" });
    document.font("Helvetica").fontSize(7.5).text(snapshot.totals.amountInWords, CONTENT_X + 5, y + 17, {
      width: leftWidth - 10,
      height: 17,
      align: "center",
      ellipsis: true,
    });

    const bankY = y + 38;
    document.rect(CONTENT_X, bankY, leftWidth, 58).stroke();
    document.font("Helvetica-Bold").fontSize(7).fillColor("#1f4d75");
    document.text("Bank Details", CONTENT_X + 5, bankY + 5, { width: leftWidth - 10, align: "center" });
    const bank = snapshot.company.bankDetails;
    document.font("Helvetica").fontSize(7).fillColor("#111");
    document.text(`Name: ${display(bank?.bankName)}`, CONTENT_X + 5, bankY + 18, { width: leftWidth - 10 });
    document.text(`Branch: ${display(bank?.branch)}`, CONTENT_X + 5, bankY + 29, { width: leftWidth - 10 });
    document.text(`Account Number: ${display(bank?.accountNumber)} | IFSC: ${display(bank?.ifsc)}`, CONTENT_X + 5, bankY + 40, {
      width: leftWidth - 10,
      ellipsis: true,
    });

    const termsY = bankY + 58;
    document.rect(CONTENT_X, termsY, leftWidth, 72).stroke();
    document.font("Helvetica-Bold").fontSize(7).text("Terms & Conditions", CONTENT_X + 5, termsY + 5, { width: leftWidth - 10 });
    const terms = snapshot.termsAndConditions
      ? snapshot.termsAndConditions.split(/\n/).map((line) => line.trim()).filter(Boolean).slice(0, 3)
      : [];
    document.font("Helvetica").fontSize(7).fillColor("#111");
    for (let index = 0; index < terms.length; index += 1) {
      document.text(`${index + 1}. ${terms[index]}`, CONTENT_X + 5, termsY + 18 + index * 12, {
        width: leftWidth - 10,
        height: 10,
        ellipsis: true,
      });
    }
    document.font("Helvetica").fontSize(6).fillColor("#444");
    document.text("Computer-generated invoice. Please verify all particulars before issuing.", CONTENT_X, termsY + 57, {
      width: leftWidth,
      align: "center",
    });

    const summaryRows: Array<[string, string]> = [
      ["Taxable Amount", snapshot.totals.taxableValueAfterCharges],
      ["Add : CGST", snapshot.tax.mode === "intraState" ? snapshot.totals.cgst : "0.00"],
      ["Add : SGST", snapshot.tax.mode === "intraState" ? snapshot.totals.sgst : "0.00"],
      ["Add : IGST", snapshot.tax.mode === "interState" ? snapshot.totals.igst : "0.00"],
      ["Total Tax", snapshot.totals.totalTax],
    ];
    let summaryY = y;
    for (const [label, value] of summaryRows) {
      document.rect(rightX, summaryY, rightWidth, 16).stroke();
      document.font("Helvetica-Bold").fontSize(7).fillColor("#111");
      document.text(label, rightX + 5, summaryY + 4, { width: rightWidth - 75 });
      document.font("Helvetica").text(value, rightX + rightWidth - 70, summaryY + 4, { width: 65, align: "right" });
      summaryY += 16;
    }
    document.rect(rightX, summaryY, rightWidth, 28).fillAndStroke("#eaf1f6", "#1f4d75");
    document.font("Helvetica-Bold").fontSize(8).fillColor("#111");
    document.text("Total Amount After Tax", rightX + 5, summaryY + 8, { width: rightWidth - 75 });
    document.text(`INR ${snapshot.totals.grandTotal}`, rightX + rightWidth - 70, summaryY + 8, { width: 65, align: "right" });
    summaryY += 28;

    const footerBottomY = y + 168;
    const signatureHeight = footerBottomY - summaryY;
    document.lineWidth(0.7).strokeColor("#1f4d75").rect(rightX, summaryY, rightWidth, signatureHeight).stroke();

    document.font("Helvetica").fontSize(6.5).fillColor("#444");
    document.text("(E & O.E.)", rightX, summaryY + 2, { width: rightWidth - 3, align: "right" });
    document.font("Helvetica").fontSize(7).fillColor("#111");
    document.text("Certified that particulars are true and correct.", rightX + 5, summaryY + 10, {
      width: rightWidth - 10,
      align: "center",
    });

    if (snapshot.company.showSignature) {
      const signatureHeaderY = summaryY + 23;
      document.font("Helvetica-Bold").fontSize(7).fillColor("#111");
      document.text(
        `For ${snapshot.company.tradeName || snapshot.company.legalName}`,
        rightX + 5,
        signatureHeaderY,
        { width: rightWidth - 10, align: "center", ellipsis: true },
      );
      document.moveTo(rightX + 20, footerBottomY - 16).lineTo(rightX + rightWidth - 20, footerBottomY - 16).stroke();
      document.font("Helvetica").fontSize(7).text("Authorised Signatory", rightX + 5, footerBottomY - 13, {
        width: rightWidth - 10,
        align: "center",
      });
    }

    document.end();
  } catch (error) {
    document.destroy(error instanceof Error ? error : new Error("Bill PDF generation failed."));
  }

  return output;
}
