import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import dayjs from 'dayjs';
import { formatCurrency, formatDate, formatDateTime, getCategoryLabel } from './format';
import type { CompanySettings } from '../types';

export function exportReportToExcel(
  title: string,
  columns: { key: string; label: string }[],
  rows: Record<string, unknown>[]
) {
  const formattedRows = rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const col of columns) {
      out[col.label] = row[col.key] ?? '';
    }
    return out;
  });

  const ws = XLSX.utils.json_to_sheet(formattedRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  const fileName = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${dayjs().format('YYYY-MM-DD')}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

export function exportReportToPdf(
  title: string,
  companyName: string,
  dateRangeText: string,
  columns: { key: string; label: string; isCurrency?: boolean }[],
  rows: Record<string, unknown>[],
  summary?: Record<string, unknown>
) {
  const doc = new jsPDF({ orientation: columns.length > 7 ? 'landscape' : 'portrait' });
  doc.setFontSize(16);
  doc.text(companyName || 'Service Center Management System', 14, 16);
  doc.setFontSize(12);
  doc.setTextColor(37, 99, 235);
  doc.text(title, 14, 24);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`Period: ${dateRangeText}  |  Generated: ${dayjs().format('DD-MM-YYYY hh:mm A')}`, 14, 30);

  autoTable(doc, {
    startY: 35,
    head: [columns.map((c) => c.label)],
    body: rows.map((r) =>
      columns.map((c) =>
        c.isCurrency ? `Rs. ${Number(r[c.key] ?? 0).toFixed(2)}` : String(r[c.key] ?? '-')
      )
    ),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [37, 99, 235], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  if (summary) {
    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 45;
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    const summaryText = Object.entries(summary)
      .map(([k, v]) => `${k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}: ${v}`)
      .join('   |   ');
    doc.text(summaryText, 14, finalY + 9);
  }

  const fileName = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${dayjs().format('YYYY-MM-DD')}.pdf`;
  doc.save(fileName);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function downloadJobCardPdf(job: any, company: CompanySettings | null, format: 'A4' | 'THERMAL_80' | 'THERMAL_58') {
  const isThermal = format !== 'A4';
  const widthMm = format === 'THERMAL_58' ? 58 : format === 'THERMAL_80' ? 80 : 210;
  const doc = new jsPDF({
    unit: 'mm',
    format: isThermal ? [widthMm, 210] : 'a4',
  });

  if (isThermal) {
    const pad = 4;
    let y = 7;
    doc.setFontSize(format === 'THERMAL_58' ? 9 : 11);
    doc.setFont('helvetica', 'bold');
    doc.text(company?.companyName || 'Service Center', widthMm / 2, y, { align: 'center' });
    y += 4.5;
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`${company?.mobile || ''} | ${company?.city || ''}`, widthMm / 2, y, { align: 'center' });
    y += 4;
    doc.line(pad, y, widthMm - pad, y);
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.text(`JOB CARD: ${job.jobNumber}`, widthMm / 2, y, { align: 'center' });
    y += 4;
    doc.setFont('helvetica', 'normal');
    const lines = [
      `Date: ${formatDateTime(job.registrationDate)}`,
      `Customer: ${job.customer?.name || '-'}`,
      `Mobile: ${job.customer?.mobile || '-'}`,
      `Device: ${job.device?.brand} ${job.device?.modelNumber}`,
      `Category: ${getCategoryLabel(job.device?.category || '')}`,
      `Serial: ${job.device?.serialNumber || 'N/A'}`,
      `Problem: ${job.reportedProblem || '-'}`,
      `Accessories: ${job.accessoriesReceived || 'None'}`,
      `Condition: ${job.physicalCondition || 'Normal'}`,
      `Est. Charges: Rs. ${Number(job.totalAmount || job.estimatedCharges || 0).toFixed(2)}`,
      `Advance Paid: Rs. ${Number(job.paidAmount || 0).toFixed(2)}`,
      `Pending: Rs. ${Number(job.pendingAmount || 0).toFixed(2)}`,
    ];
    for (const line of lines) {
      const wrapped = doc.splitTextToSize(line, widthMm - pad * 2);
      doc.text(wrapped, pad, y);
      y += wrapped.length * 3.5 + 1;
    }
    y += 3;
    doc.line(pad, y, widthMm - pad, y);
    y += 4;
    doc.setFontSize(7);
    doc.text('Customer Sign: ________________', pad, y);
    y += 6;
    doc.text('Thank you! Keep this slip for delivery.', widthMm / 2, y, { align: 'center' });
    doc.save(`${job.jobNumber}-${format.toLowerCase()}.pdf`);
    return;
  }

  // A4 Job Card PDF
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.setFont('helvetica', 'bold');
  doc.text(company?.companyName || 'Service Center Management System', 14, 12);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${company?.address || ''}, ${company?.city || ''} - ${company?.pincode || ''} | Ph: ${company?.mobile || ''} | ${company?.email || ''}`,
    14,
    18
  );
  if (company?.gstin) {
    doc.text(`GSTIN: ${company.gstin}`, 14, 24);
  }
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('SERVICE JOB CARD', 196, 13, { align: 'right' });
  doc.setFontSize(11);
  doc.text(job.jobNumber, 196, 20, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  autoTable(doc, {
    startY: 34,
    theme: 'grid',
    head: [['Customer Details', 'Job & Device Details']],
    body: [
      [
        `Name: ${job.customer?.name || '-'}\nMobile: ${job.customer?.mobile || '-'}\nCompany: ${job.customer?.companyName || '-'}\nAddress: ${job.customer?.address || '-'}, ${job.customer?.city || ''}`,
        `Job Date: ${formatDateTime(job.registrationDate)}\nCategory: ${getCategoryLabel(job.device?.category || '')}\nDevice: ${job.device?.brand || ''} ${job.device?.modelNumber || ''}\nSerial No: ${job.device?.serialNumber || 'N/A'}\nExpected Delivery: ${formatDate(job.expectedDeliveryDate)}`,
      ],
    ],
    styles: { fontSize: 9, cellPadding: 3.5 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42] },
  });

  const y1 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 80;
  autoTable(doc, {
    startY: y1 + 4,
    theme: 'grid',
    head: [['Service Intake & Problem Details', '']],
    body: [
      ['Reported Problem', job.reportedProblem || '-'],
      ['Physical Condition', job.physicalCondition || 'Good / Normal'],
      ['Accessories Received', job.accessoriesReceived || 'None'],
      ['Initial Inspection', job.initialInspection || 'Pending Bench Check'],
      ['Estimated / Total Charges', `Rs. ${Number(job.totalAmount || job.estimatedCharges || 0).toFixed(2)}  (Advance Paid: Rs. ${Number(job.paidAmount || 0).toFixed(2)} | Balance: Rs. ${Number(job.pendingAmount || 0).toFixed(2)})`],
    ],
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 52 } },
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [37, 99, 235], textColor: 255 },
  });

  const y2 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 145;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('Terms & Conditions:', 14, y2 + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const terms = doc.splitTextToSize(company?.termsAndConditions || '', 182);
  doc.text(terms, 14, y2 + 13);

  const sigY = Math.max(y2 + 42, 250);
  doc.line(14, sigY, 75, sigY);
  doc.line(135, sigY, 196, sigY);
  doc.setFontSize(9);
  doc.text('Customer Signature', 44, sigY + 5, { align: 'center' });
  doc.text('Authorized Signature', 165, sigY + 5, { align: 'center' });

  doc.save(`${job.jobNumber}-A4.pdf`);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function downloadReceiptPdf(receipt: any, format: 'A4' | 'THERMAL_80' | 'THERMAL_58') {
  const company = receipt.company;
  const isThermal = format !== 'A4';
  const widthMm = format === 'THERMAL_58' ? 58 : format === 'THERMAL_80' ? 80 : 210;
  const doc = new jsPDF({
    unit: 'mm',
    format: isThermal ? [widthMm, 200] : 'a4',
  });

  if (isThermal) {
    const pad = 4;
    let y = 7;
    doc.setFontSize(format === 'THERMAL_58' ? 9 : 11);
    doc.setFont('helvetica', 'bold');
    doc.text(company?.companyName || 'Service Center', widthMm / 2, y, { align: 'center' });
    y += 4.5;
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`PAYMENT RECEIPT`, widthMm / 2, y, { align: 'center' });
    y += 3.5;
    doc.line(pad, y, widthMm - pad, y);
    y += 4;
    const lines = [
      `Receipt No: ${receipt.receiptNumber}`,
      `Date: ${formatDateTime(receipt.receiptDate)}`,
      `Job Card: ${receipt.jobCard?.jobNumber}`,
      `Customer: ${receipt.customer?.name}`,
      `Device: ${receipt.jobCard?.device?.brand} ${receipt.jobCard?.device?.modelNumber}`,
      `Total Charges: Rs. ${Number(receipt.totalServiceCharges).toFixed(2)}`,
      `Prev Balance: Rs. ${Number(receipt.previousBalance).toFixed(2)}`,
      `PAID NOW: Rs. ${Number(receipt.currentPayment).toFixed(2)}`,
      `Remaining: Rs. ${Number(receipt.remainingBalance).toFixed(2)}`,
      `Mode: ${String(receipt.paymentMode).replace(/_/g, ' ')}`,
      `Words: ${receipt.amountInWords}`,
    ];
    for (const l of lines) {
      const w = doc.splitTextToSize(l, widthMm - pad * 2);
      doc.text(w, pad, y);
      y += w.length * 3.5 + 1;
    }
    y += 4;
    doc.text('Thank you for your business!', widthMm / 2, y, { align: 'center' });
    doc.save(`${receipt.receiptNumber}-${format.toLowerCase()}.pdf`);
    return;
  }

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(company?.companyName || 'Service Center', 14, 12);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`${company?.address || ''}, ${company?.city || ''} | Ph: ${company?.mobile || ''}`, 14, 18);
  if (company?.gstin) doc.text(`GSTIN: ${company.gstin}`, 14, 24);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('PAYMENT RECEIPT', 196, 13, { align: 'right' });
  doc.setFontSize(10);
  doc.text(receipt.receiptNumber, 196, 20, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  autoTable(doc, {
    startY: 35,
    theme: 'grid',
    body: [
      ['Receipt Date', formatDateTime(receipt.receiptDate), 'Job Card No', receipt.jobCard?.jobNumber || '-'],
      ['Customer Name', receipt.customer?.name || '-', 'Mobile', receipt.customer?.mobile || '-'],
      ['Device', `${receipt.jobCard?.device?.brand || ''} ${receipt.jobCard?.device?.modelNumber || ''}`, 'Payment Mode', String(receipt.paymentMode).replace(/_/g, ' ')],
    ],
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: { 0: { fontStyle: 'bold' }, 2: { fontStyle: 'bold' } },
  });

  const y1 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 75;
  const rows: string[][] = [
    ['Total Service Charges (Incl. Tax)', formatCurrency(receipt.totalServiceCharges, 'Rs. ')],
  ];
  if (Number(receipt.cgstAmount) > 0) {
    rows.push(['CGST Included', formatCurrency(receipt.cgstAmount, 'Rs. ')]);
    rows.push(['SGST Included', formatCurrency(receipt.sgstAmount, 'Rs. ')]);
  }
  if (Number(receipt.igstAmount) > 0) {
    rows.push(['IGST Included', formatCurrency(receipt.igstAmount, 'Rs. ')]);
  }
  rows.push(
    ['Advance Paid (Cumulative)', formatCurrency(receipt.advancePaid, 'Rs. ')],
    ['Previous Balance', formatCurrency(receipt.previousBalance, 'Rs. ')],
    ['Current Payment Received', formatCurrency(receipt.currentPayment, 'Rs. ')],
    ['Remaining Balance', formatCurrency(receipt.remainingBalance, 'Rs. ')]
  );

  autoTable(doc, {
    startY: y1 + 6,
    theme: 'striped',
    head: [['Description', 'Amount']],
    body: rows,
    headStyles: { fillColor: [37, 99, 235] },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
  });

  const y2 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 150;
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`Amount in Words: ${receipt.amountInWords}`, 14, y2 + 10);

  doc.setFont('helvetica', 'normal');
  doc.text('Authorized Signature', 196, y2 + 34, { align: 'right' });
  doc.line(145, y2 + 29, 196, y2 + 29);
  doc.setFontSize(8.5);
  doc.setTextColor(100);
  doc.text(`Thank you for choosing ${company?.companyName || 'our Service Center'}!`, 105, y2 + 46, { align: 'center' });

  doc.save(`${receipt.receiptNumber}-A4.pdf`);
}
