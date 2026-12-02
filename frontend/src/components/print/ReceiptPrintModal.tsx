import { useEffect, useState } from 'react';
import { Printer, Download, X, MessageCircle, Loader2, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../services/api';
import { Button } from '../ui/Button';
import { formatCurrency, formatDateTime, getApiErrorMessage } from '../../utils/format';
import { downloadReceiptPdf } from '../../utils/export';
import { handleWhatsappDispatchResult, type WhatsappDeliveryMode } from '../../utils/whatsapp';

type PrintFormat = 'A4' | 'THERMAL_80' | 'THERMAL_58';

export function ReceiptPrintModal({
  receiptId,
  onClose,
}: {
  receiptId: number | null;
  onClose: () => void;
}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [receipt, setReceipt] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [format, setFormat] = useState<PrintFormat>('A4');

  useEffect(() => {
    if (!receiptId) {
      setReceipt(null);
      return;
    }
    setLoading(true);
    api
      .get(`/receipts/${receiptId}`)
      .then((res) => {
        setReceipt(res.data.data);
        if (res.data.data?.company?.defaultReceiptFormat) {
          setFormat(res.data.data.company.defaultReceiptFormat);
        }
      })
      .catch((err) => toast.error(getApiErrorMessage(err, 'Failed to load receipt')))
      .finally(() => setLoading(false));
  }, [receiptId]);

  if (!receiptId) return null;

  const handleShareWhatsapp = async (preferredMode: WhatsappDeliveryMode) => {
    if (!receipt) return;
    const phone = receipt.customer?.whatsappNumber || receipt.customer?.mobile;
    const msg = `Dear ${receipt.customer?.name},\nPayment Receipt: ${receipt.receiptNumber}\nJob Card: ${receipt.jobCard?.jobNumber}\nAmount Paid: ${formatCurrency(receipt.currentPayment)}\nRemaining Balance: ${formatCurrency(receipt.remainingBalance)}\nPayment Mode: ${String(receipt.paymentMode).replace(/_/g, ' ')}\nThank you for choosing ${receipt.company?.companyName || 'our Service Center'}!`;

    try {
      const res = await api.post('/whatsapp/send', {
        recipientPhone: phone,
        messageBody: msg,
        customerId: receipt.customerId,
        jobCardId: receipt.jobCardId,
        templateCode: 'PAYMENT_RECEIPT',
        preferredMode,
      });
      handleWhatsappDispatchResult(res.data.data, preferredMode);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const company = receipt?.company;
  const isThermal = format !== 'A4';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-5 py-3 text-white">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold">
            Payment Receipt {receipt ? `— ${receipt.receiptNumber}` : ''}
          </h3>
          <div className="flex rounded-lg bg-slate-800 p-0.5 text-xs">
            {(['A4', 'THERMAL_80', 'THERMAL_58'] as PrintFormat[]).map((f) => (
              <button
                key={f}
                onClick={() => setFormat(f)}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  format === f ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {f === 'A4' ? 'A4 Receipt' : f === 'THERMAL_80' ? '80mm Thermal' : '58mm Thermal'}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="whatsapp"
            onClick={() => handleShareWhatsapp('WHATSAPP_WEB')}
            disabled={!receipt}
          >
            <MessageCircle className="w-4 h-4" /> WhatsApp Web
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleShareWhatsapp('WHATSAPP_APP')}
            disabled={!receipt}
          >
            <Smartphone className="w-4 h-4 text-emerald-500" /> WhatsApp App
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => receipt && downloadReceiptPdf(receipt, format)}
            disabled={!receipt}
          >
            <Download className="w-4 h-4" /> PDF
          </Button>
          <Button size="sm" onClick={() => window.print()} disabled={!receipt}>
            <Printer className="w-4 h-4" /> Print
          </Button>
          <button
            onClick={onClose}
            className="ml-1 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex justify-center p-4 sm:p-8 print:p-0">
        {loading || !receipt ? (
          <div className="flex items-center justify-center p-16 text-white">
            <Loader2 className="w-6 h-6 animate-spin mr-2" /> Loading receipt...
          </div>
        ) : (
          <div
            className={`print-only-container bg-white text-slate-900 shadow-2xl print:shadow-none ${
              format === 'A4'
                ? 'print-a4 w-full max-w-[210mm] rounded-lg p-8'
                : format === 'THERMAL_80'
                  ? 'print-thermal-80 w-[80mm] p-3 font-mono text-[11px]'
                  : 'print-thermal-58 w-[58mm] p-2 font-mono text-[10px]'
            }`}
          >
            {isThermal ? (
              <div className="space-y-2 leading-snug">
                <div className="text-center border-b border-dashed border-slate-400 pb-2">
                  <div className="font-bold text-sm uppercase">{company?.companyName}</div>
                  <div className="text-[10px]">{company?.address}, {company?.city}</div>
                  <div className="text-[10px]">Ph: {company?.mobile}</div>
                  {company?.gstin && <div className="text-[10px]">GSTIN: {company.gstin}</div>}
                </div>
                <div className="text-center font-bold border-b border-dashed border-slate-400 pb-1.5">
                  PAYMENT RECEIPT
                  <div className="text-xs">{receipt.receiptNumber}</div>
                </div>
                <div className="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-2">
                  <div><strong>Date:</strong> {formatDateTime(receipt.receiptDate)}</div>
                  <div><strong>Job No:</strong> {receipt.jobCard?.jobNumber}</div>
                  <div><strong>Customer:</strong> {receipt.customer?.name}</div>
                  <div><strong>Mobile:</strong> {receipt.customer?.mobile}</div>
                  <div><strong>Device:</strong> {receipt.jobCard?.device?.brand} {receipt.jobCard?.device?.modelNumber}</div>
                  <div><strong>Mode:</strong> {String(receipt.paymentMode).replace(/_/g, ' ')}</div>
                </div>
                <div className="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-2">
                  <div className="flex justify-between"><span>Total Charges:</span><span>{formatCurrency(receipt.totalServiceCharges)}</span></div>
                  {Number(receipt.cgstAmount) > 0 && (
                    <>
                      <div className="flex justify-between"><span>CGST:</span><span>{formatCurrency(receipt.cgstAmount)}</span></div>
                      <div className="flex justify-between"><span>SGST:</span><span>{formatCurrency(receipt.sgstAmount)}</span></div>
                    </>
                  )}
                  {Number(receipt.igstAmount) > 0 && (
                    <div className="flex justify-between"><span>IGST:</span><span>{formatCurrency(receipt.igstAmount)}</span></div>
                  )}
                  <div className="flex justify-between"><span>Previous Balance:</span><span>{formatCurrency(receipt.previousBalance)}</span></div>
                  <div className="flex justify-between font-bold text-xs pt-1"><span>PAID NOW:</span><span>{formatCurrency(receipt.currentPayment)}</span></div>
                  <div className="flex justify-between font-bold"><span>Remaining Due:</span><span>{formatCurrency(receipt.remainingBalance)}</span></div>
                </div>
                <div className="text-[9px] italic">{receipt.amountInWords}</div>
                <div className="text-center text-[10px] pt-3 border-t border-dashed border-slate-400">
                  Thank you for choosing {company?.companyName}!
                </div>
              </div>
            ) : (
              <div className="space-y-5 text-xs">
                <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
                  <div className="flex items-center gap-3">
                    {company?.logoUrl && (
                      <img src={company.logoUrl} alt="Logo" className="h-14 w-14 object-contain" />
                    )}
                    <div>
                      <h1 className="text-xl font-bold text-slate-900">{company?.companyName}</h1>
                      <p className="text-slate-600">
                        {company?.address}, {company?.city}, {company?.state} - {company?.pincode}
                      </p>
                      <p className="text-slate-600">
                        Ph: {company?.mobile} | {company?.email}
                        {company?.gstin ? ` | GSTIN: ${company.gstin}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="inline-block rounded bg-emerald-600 px-3 py-1 text-xs font-bold text-white uppercase">
                      Payment Receipt
                    </div>
                    <div className="mt-1.5 text-lg font-bold text-slate-900">{receipt.receiptNumber}</div>
                    <div className="text-slate-500">{formatDateTime(receipt.receiptDate)}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 p-4 bg-slate-50">
                  <div className="space-y-1">
                    <div><span className="text-slate-500">Received From:</span> <strong>{receipt.customer?.name}</strong></div>
                    <div><span className="text-slate-500">Mobile:</span> {receipt.customer?.mobile}</div>
                    {receipt.customer?.gstNumber && (
                      <div><span className="text-slate-500">Customer GSTIN:</span> {receipt.customer.gstNumber}</div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <div><span className="text-slate-500">Job Card No:</span> <strong>{receipt.jobCard?.jobNumber}</strong></div>
                    <div><span className="text-slate-500">Device:</span> {receipt.jobCard?.device?.brand} {receipt.jobCard?.device?.modelNumber}</div>
                    <div><span className="text-slate-500">Payment Mode:</span> <strong>{String(receipt.paymentMode).replace(/_/g, ' ')}</strong></div>
                    {receipt.payment?.transactionRef && (
                      <div><span className="text-slate-500">Transaction Ref:</span> {receipt.payment.transactionRef}</div>
                    )}
                  </div>
                </div>

                <table className="w-full border-collapse border border-slate-200">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="p-2.5 text-left">Service / Payment Description</th>
                      <th className="p-2.5 text-right w-40">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-200">
                      <td className="p-2.5">
                        <div className="font-semibold">IT Service & Repair Charges ({receipt.jobCard?.jobNumber})</div>
                        <div className="text-slate-500 text-[11px]">{receipt.jobCard?.reportedProblem}</div>
                      </td>
                      <td className="p-2.5 text-right font-medium">{formatCurrency(receipt.totalServiceCharges)}</td>
                    </tr>
                    {Number(receipt.cgstAmount) > 0 && (
                      <tr className="border-b border-slate-200 bg-slate-50/70">
                        <td className="p-2 text-slate-600">GST Breakdown Included (CGST + SGST)</td>
                        <td className="p-2 text-right text-slate-600">
                          {formatCurrency(receipt.cgstAmount)} + {formatCurrency(receipt.sgstAmount)}
                        </td>
                      </tr>
                    )}
                    {Number(receipt.igstAmount) > 0 && (
                      <tr className="border-b border-slate-200 bg-slate-50/70">
                        <td className="p-2 text-slate-600">GST Breakdown Included (IGST Inter-State)</td>
                        <td className="p-2 text-right text-slate-600">{formatCurrency(receipt.igstAmount)}</td>
                      </tr>
                    )}
                    <tr className="border-b border-slate-200">
                      <td className="p-2.5 text-slate-600">Advance Paid (Cumulative)</td>
                      <td className="p-2.5 text-right">{formatCurrency(receipt.advancePaid)}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="p-2.5 text-slate-600">Previous Balance Before This Payment</td>
                      <td className="p-2.5 text-right">{formatCurrency(receipt.previousBalance)}</td>
                    </tr>
                    <tr className="border-b border-slate-200 bg-emerald-50">
                      <td className="p-3 font-bold text-emerald-900 text-sm">Current Payment Received</td>
                      <td className="p-3 text-right font-bold text-emerald-900 text-sm">
                        {formatCurrency(receipt.currentPayment)}
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-semibold text-slate-800">Remaining Balance</td>
                      <td className="p-2.5 text-right font-bold text-orange-600">
                        {formatCurrency(receipt.remainingBalance)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <span className="text-slate-500">Amount in Words: </span>
                  <strong className="text-slate-900">{receipt.amountInWords}</strong>
                </div>

                <div className="flex items-end justify-between pt-10">
                  <div className="text-slate-500">
                    Received By: <strong className="text-slate-800">{receipt.payment?.receivedBy?.fullName || 'Staff'}</strong>
                    <div className="text-[11px] mt-1">Computer generated receipt. Thank you for your business!</div>
                  </div>
                  <div className="text-center w-52">
                    <div className="border-t border-slate-400 pt-2 font-semibold text-slate-800">
                      Authorized Signatory
                    </div>
                    <div className="text-[10px] text-slate-500">{company?.companyName}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
