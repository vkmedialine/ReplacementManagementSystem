import { useState } from 'react';
import { Printer, Download, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { formatCurrency, formatDate, formatDateTime, getCategoryLabel } from '../../utils/format';
import { downloadJobCardPdf } from '../../utils/export';
import type { CompanySettings } from '../../types';

type PrintFormat = 'A4' | 'THERMAL_80' | 'THERMAL_58';

export function JobCardPrintModal({
  open,
  onClose,
  job,
  company,
}: {
  open: boolean;
  onClose: () => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  job: any;
  company: CompanySettings | null;
}) {
  const [format, setFormat] = useState<PrintFormat>(company?.defaultPrinterFormat || 'A4');

  if (!open || !job) return null;

  const isThermal = format !== 'A4';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      {/* Toolbar (hidden on print) */}
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-5 py-3 text-white">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold">Job Card Print Preview — {job.jobNumber}</h3>
          <div className="flex rounded-lg bg-slate-800 p-0.5 text-xs">
            {(['A4', 'THERMAL_80', 'THERMAL_58'] as PrintFormat[]).map((f) => (
              <button
                key={f}
                onClick={() => setFormat(f)}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  format === f ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {f === 'A4' ? 'A4 Sheet' : f === 'THERMAL_80' ? '80mm Thermal' : '58mm Thermal'}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => downloadJobCardPdf(job, company, format)}>
            <Download className="w-4 h-4" /> Download PDF
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="w-4 h-4" /> Print Now
          </Button>
          <button
            onClick={onClose}
            className="ml-1 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Printable Preview Paper */}
      <div className="flex-1 flex justify-center p-4 sm:p-8 print:p-0">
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
            /* Thermal 80mm / 58mm Slip Layout */
            <div className="space-y-2 leading-snug">
              <div className="text-center border-b border-dashed border-slate-400 pb-2">
                {company?.logoUrl && (
                  <img src={company.logoUrl} alt="Logo" className="h-8 mx-auto mb-1 object-contain" />
                )}
                <div className="font-bold text-sm uppercase">{company?.companyName || 'Service Center'}</div>
                <div className="text-[10px]">{company?.address}, {company?.city}</div>
                <div className="text-[10px]">Ph: {company?.mobile}</div>
                {company?.gstin && <div className="text-[10px]">GSTIN: {company.gstin}</div>}
              </div>

              <div className="text-center font-bold border-b border-dashed border-slate-400 pb-1.5">
                SERVICE JOB CARD
                <div className="text-xs tracking-wider">{job.jobNumber}</div>
              </div>

              <div className="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-2">
                <div><strong>Date:</strong> {formatDateTime(job.registrationDate)}</div>
                <div><strong>Customer:</strong> {job.customer?.name}</div>
                <div><strong>Mobile:</strong> {job.customer?.mobile}</div>
                <div><strong>Category:</strong> {getCategoryLabel(job.device?.category || '')}</div>
                <div><strong>Device:</strong> {job.device?.brand} {job.device?.modelNumber}</div>
                <div><strong>Serial:</strong> {job.device?.serialNumber || 'N/A'}</div>
                <div><strong>Accessories:</strong> {job.accessoriesReceived || 'None'}</div>
                <div><strong>Condition:</strong> {job.physicalCondition || 'Normal'}</div>
                <div><strong>Problem:</strong> {job.reportedProblem}</div>
                <div><strong>Exp. Delivery:</strong> {formatDate(job.expectedDeliveryDate)}</div>
              </div>

              <div className="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-2">
                <div className="flex justify-between">
                  <span>Est./Total:</span>
                  <strong>{formatCurrency(job.totalAmount || job.estimatedCharges)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Advance Paid:</span>
                  <span>{formatCurrency(job.paidAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Balance Due:</span>
                  <strong>{formatCurrency(job.pendingAmount)}</strong>
                </div>
              </div>

              <div className="text-[9px] text-slate-700 whitespace-pre-line">
                {company?.termsAndConditions}
              </div>

              <div className="pt-6 flex justify-between text-[9px]">
                <span className="border-t border-slate-500 pt-1">Customer Sign</span>
                <span className="border-t border-slate-500 pt-1">Authorized Sign</span>
              </div>
              <div className="text-center text-[9px] pt-2">
                Track online: /track-job ({job.jobNumber})
              </div>
            </div>
          ) : (
            /* Professional A4 Job Card Layout */
            <div className="space-y-5 text-xs">
              <div className="flex items-start justify-between border-b-2 border-blue-600 pb-4">
                <div className="flex items-center gap-3">
                  {company?.logoUrl && (
                    <img src={company.logoUrl} alt="Company Logo" className="h-14 w-14 object-contain" />
                  )}
                  <div>
                    <h1 className="text-xl font-bold text-slate-900">
                      {company?.companyName || 'Service Center'}
                    </h1>
                    <p className="text-slate-600">
                      {company?.address}, {company?.city}, {company?.state} - {company?.pincode}
                    </p>
                    <p className="text-slate-600">
                      Ph: {company?.mobile} | Email: {company?.email}
                      {company?.gstin ? ` | GSTIN: ${company.gstin}` : ''}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <div className="inline-block rounded bg-blue-600 px-3 py-1 text-xs font-bold text-white uppercase tracking-wider">
                    Service Job Card
                  </div>
                  <div className="mt-1.5 text-lg font-bold text-slate-900">{job.jobNumber}</div>
                  <div className="text-slate-500">Date: {formatDateTime(job.registrationDate)}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-lg border border-slate-200 p-3.5 space-y-1">
                  <h4 className="font-bold text-slate-800 uppercase text-[11px] border-b border-slate-100 pb-1 mb-1.5">
                    Customer Details
                  </h4>
                  <div><span className="text-slate-500">Name:</span> <strong>{job.customer?.name}</strong></div>
                  <div><span className="text-slate-500">Customer ID:</span> {job.customer?.customerCode}</div>
                  <div><span className="text-slate-500">Mobile:</span> {job.customer?.mobile}</div>
                  {job.customer?.companyName && (
                    <div><span className="text-slate-500">Company:</span> {job.customer.companyName}</div>
                  )}
                  {job.customer?.address && (
                    <div>
                      <span className="text-slate-500">Address:</span> {job.customer.address}, {job.customer.city}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200 p-3.5 space-y-1">
                  <h4 className="font-bold text-slate-800 uppercase text-[11px] border-b border-slate-100 pb-1 mb-1.5">
                    Device Information
                  </h4>
                  <div><span className="text-slate-500">Category:</span> <strong>{getCategoryLabel(job.device?.category || '')}</strong></div>
                  <div><span className="text-slate-500">Brand & Model:</span> {job.device?.brand} {job.device?.modelNumber}</div>
                  <div><span className="text-slate-500">Serial Number:</span> {job.device?.serialNumber || 'N/A'}</div>
                  <div><span className="text-slate-500">Technician:</span> {job.technician?.name || 'To be assigned'}</div>
                  <div><span className="text-slate-500">Expected Delivery:</span> {formatDate(job.expectedDeliveryDate)}</div>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-200 text-xs">
                <tbody>
                  <tr className="border-b border-slate-200">
                    <td className="w-44 bg-slate-50 p-2.5 font-semibold text-slate-700 border-r border-slate-200">
                      Reported Problem
                    </td>
                    <td className="p-2.5">{job.reportedProblem}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="bg-slate-50 p-2.5 font-semibold text-slate-700 border-r border-slate-200">
                      Physical Condition
                    </td>
                    <td className="p-2.5">{job.physicalCondition || 'Good / Normal wear'}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="bg-slate-50 p-2.5 font-semibold text-slate-700 border-r border-slate-200">
                      Accessories Received
                    </td>
                    <td className="p-2.5">{job.accessoriesReceived || 'None'}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td className="bg-slate-50 p-2.5 font-semibold text-slate-700 border-r border-slate-200">
                      Initial Inspection
                    </td>
                    <td className="p-2.5">{job.initialInspection || 'Pending detailed inspection'}</td>
                  </tr>
                  {job.customerRemarks && (
                    <tr>
                      <td className="bg-slate-50 p-2.5 font-semibold text-slate-700 border-r border-slate-200">
                        Customer Remarks
                      </td>
                      <td className="p-2.5">{job.customerRemarks}</td>
                    </tr>
                  )}
                </tbody>
              </table>

              <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                <div>
                  <div className="text-[11px] text-slate-500">Estimated / Total Charges</div>
                  <div className="text-base font-bold text-slate-900">
                    {formatCurrency(job.totalAmount || job.estimatedCharges)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Advance / Paid</div>
                  <div className="text-base font-bold text-emerald-700">
                    {formatCurrency(job.paidAmount)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Balance Pending</div>
                  <div className="text-base font-bold text-orange-600">
                    {formatCurrency(job.pendingAmount)}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-3">
                <h4 className="font-bold text-slate-800 mb-1">Terms & Conditions</h4>
                <p className="text-[11px] text-slate-600 whitespace-pre-line leading-relaxed">
                  {company?.termsAndConditions}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-16 pt-12">
                <div className="text-center">
                  <div className="border-t border-slate-400 pt-2 font-semibold text-slate-800">
                    Customer Signature
                  </div>
                  <div className="text-[10px] text-slate-500">I agree to the above terms & device condition</div>
                </div>
                <div className="text-center">
                  <div className="border-t border-slate-400 pt-2 font-semibold text-slate-800">
                    Authorized Signature
                  </div>
                  <div className="text-[10px] text-slate-500">{company?.companyName}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
