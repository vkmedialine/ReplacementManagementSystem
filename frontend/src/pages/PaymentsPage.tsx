import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, Printer, RotateCcw, IndianRupee, AlertCircle, CreditCard } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Select, FormField } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Badge } from '../components/ui/Badge';
import { TableSkeleton, EmptyState, Pagination } from '../components/ui/Feedback';
import { ReceiptPrintModal } from '../components/print/ReceiptPrintModal';
import { PAYMENT_MODES } from '../types';
import { formatCurrency, formatDateTime, getApiErrorMessage } from '../utils/format';

export function PaymentsPage() {
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [payments, setPayments] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [jobs, setJobs] = useState<any[]>([]);
  const [summary, setSummary] = useState({ todayCollection: 0, totalOutstanding: 0, todayByMode: {} as Record<string, number> });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });

  const [payOpen, setPayOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [printReceiptId, setPrintReceiptId] = useState<number | null>(null);

  const [payForm, setPayForm] = useState({
    jobCardId: '',
    amount: '',
    paymentType: 'PARTIAL',
    paymentMode: 'UPI',
    transactionRef: '',
    remarks: '',
  });

  const [refundForm, setRefundForm] = useState({
    jobCardId: '',
    amount: '',
    paymentMode: 'CASH',
    transactionRef: '',
    remarks: '',
  });

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/payments', {
        params: { search, paymentMode: modeFilter, page, limit: 20 },
      });
      setPayments(res.data.data);
      setSummary(res.data.summary);
      setPagination({
        total: res.data.pagination.total,
        totalPages: res.data.pagination.totalPages,
      });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, modeFilter, page]);

  useEffect(() => {
    const t = setTimeout(fetchPayments, 250);
    return () => clearTimeout(t);
  }, [fetchPayments]);

  useEffect(() => {
    api.get('/jobs', { params: { limit: 100 } }).then((r) => setJobs(r.data.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setPayOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleReceivePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post('/payments', {
        jobCardId: Number(payForm.jobCardId),
        amount: Number(payForm.amount),
        paymentType: payForm.paymentType,
        paymentMode: payForm.paymentMode,
        transactionRef: payForm.transactionRef || null,
        remarks: payForm.remarks || null,
      });
      const rec = res.data.data.receipt;
      toast.success(`Payment received! Receipt ${rec.receiptNumber} generated.`);
      setPayOpen(false);
      setPayForm({ jobCardId: '', amount: '', paymentType: 'PARTIAL', paymentMode: 'UPI', transactionRef: '', remarks: '' });
      fetchPayments();
      api.get('/jobs', { params: { limit: 100 } }).then((r) => setJobs(r.data.data)).catch(() => {});
      setPrintReceiptId(rec.id);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post('/payments/refund', {
        jobCardId: Number(refundForm.jobCardId),
        amount: Number(refundForm.amount),
        paymentMode: refundForm.paymentMode,
        transactionRef: refundForm.transactionRef || null,
        remarks: refundForm.remarks,
      });
      toast.success(`Refund ${res.data.data.payment.receiptNumber} recorded`);
      setRefundOpen(false);
      setRefundForm({ jobCardId: '', amount: '', paymentMode: 'CASH', transactionRef: '', remarks: '' });
      fetchPayments();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const selectedJob = jobs.find((j) => String(j.id) === payForm.jobCardId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Payments & Receipts</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Receive advance, partial, or final payments, process refunds, and print A4/thermal receipts
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasPermission('payments.refund') && (
            <Button size="sm" variant="outline" onClick={() => setRefundOpen(true)}>
              <RotateCcw className="w-4 h-4" /> Record Refund
            </Button>
          )}
          {hasPermission('payments.write') && (
            <Button size="sm" variant="success" onClick={() => setPayOpen(true)}>
              <Plus className="w-4 h-4" /> Receive Payment
            </Button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Today's Net Collection</div>
            <div className="text-xl font-bold text-emerald-600 mt-1">{formatCurrency(summary.todayCollection)}</div>
          </div>
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center dark:bg-emerald-950/50">
            <IndianRupee className="w-5 h-5" />
          </div>
        </Card>
        <Card className="p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">Total Outstanding Payments</div>
            <div className="text-xl font-bold text-orange-600 mt-1">{formatCurrency(summary.totalOutstanding)}</div>
          </div>
          <div className="h-10 w-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center dark:bg-orange-950/50">
            <AlertCircle className="w-5 h-5" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 mb-1.5">Today by Payment Mode</div>
          <div className="flex flex-wrap gap-1.5">
            {Object.keys(summary.todayByMode || {}).length === 0 ? (
              <span className="text-xs text-slate-400">No payments today yet</span>
            ) : (
              Object.entries(summary.todayByMode).map(([mode, amt]) => (
                <Badge key={mode} variant="primary">
                  {mode.replace(/_/g, ' ')}: {formatCurrency(amt)}
                </Badge>
              ))
            )}
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4 dark:border-slate-800">
          <div className="relative flex-1 min-w-[230px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search receipt no, job no, customer, reference..."
              className="pl-9"
            />
          </div>
          <Select
            className="w-44"
            value={modeFilter}
            onChange={(e) => {
              setModeFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Payment Modes</option>
            {PAYMENT_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </div>

        {loading ? (
          <TableSkeleton rows={6} cols={7} />
        ) : payments.length === 0 ? (
          <EmptyState icon={<CreditCard className="w-6 h-6" />} title="No payments recorded" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-800/50">
                <tr>
                  <th className="px-4 py-3">Receipt No</th>
                  <th className="px-4 py-3">Date & Time</th>
                  <th className="px-4 py-3">Job & Customer</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Mode / Ref</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{p.receiptNumber}</td>
                    <td className="px-4 py-3 text-slate-500">{formatDateTime(p.paymentDate)}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-blue-600 dark:text-blue-400">{p.jobCard?.jobNumber}</div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        {p.customer?.name} ({p.customer?.mobile})
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={p.paymentType === 'REFUND' ? 'danger' : p.paymentType === 'FINAL' ? 'success' : 'primary'}>
                        {p.paymentType}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{String(p.paymentMode).replace(/_/g, ' ')}</div>
                      {p.transactionRef && <div className="text-[10px] font-mono text-slate-500">{p.transactionRef}</div>}
                    </td>
                    <td className="px-4 py-3 text-right font-bold">
                      <span className={p.paymentType === 'REFUND' ? 'text-red-600' : 'text-emerald-600'}>
                        {p.paymentType === 'REFUND' ? '-' : '+'}
                        {formatCurrency(p.amount)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="xs" variant="outline" onClick={() => setPrintReceiptId(p.receipt?.id || p.id)}>
                        <Printer className="w-3.5 h-3.5" /> Print / PDF
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} totalPages={pagination.totalPages} total={pagination.total} onPageChange={setPage} />
      </Card>

      {/* Receive Payment Modal */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Receive Payment" size="md">
        <form onSubmit={handleReceivePayment} className="space-y-4">
          <FormField label="Select Service Job Card" required>
            <Select
              value={payForm.jobCardId}
              onChange={(e) => {
                const j = jobs.find((x) => String(x.id) === e.target.value);
                setPayForm({
                  ...payForm,
                  jobCardId: e.target.value,
                  amount: j && Number(j.pendingAmount) > 0 ? String(j.pendingAmount) : '',
                });
              }}
              required
            >
              <option value="">Choose job card...</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.jobNumber} — {j.customer?.name} (Pending: ₹{Number(j.pendingAmount).toFixed(2)})
                </option>
              ))}
            </Select>
          </FormField>

          {selectedJob && (
            <div className="rounded-xl bg-slate-50 p-3 text-xs flex justify-between dark:bg-slate-800">
              <span>Total: <strong>{formatCurrency(selectedJob.totalAmount)}</strong></span>
              <span>Paid: <strong className="text-emerald-600">{formatCurrency(selectedJob.paidAmount)}</strong></span>
              <span>Balance: <strong className="text-orange-600">{formatCurrency(selectedJob.pendingAmount)}</strong></span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Payment Amount (₹)" required>
              <Input
                type="number"
                min="1"
                step="0.01"
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                required
              />
            </FormField>
            <FormField label="Payment Type">
              <Select
                value={payForm.paymentType}
                onChange={(e) => setPayForm({ ...payForm, paymentType: e.target.value })}
              >
                <option value="ADVANCE">Advance Payment</option>
                <option value="PARTIAL">Partial Payment</option>
                <option value="FINAL">Final Payment</option>
              </Select>
            </FormField>
            <FormField label="Payment Mode">
              <Select
                value={payForm.paymentMode}
                onChange={(e) => setPayForm({ ...payForm, paymentMode: e.target.value })}
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Transaction Ref">
              <Input
                value={payForm.transactionRef}
                onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })}
                placeholder="UPI / UTR / Card last 4"
              />
            </FormField>
          </div>
          <FormField label="Remarks">
            <Input
              value={payForm.remarks}
              onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })}
              placeholder="Optional payment note"
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button type="submit" variant="success" loading={saving}>Record & Generate Receipt</Button>
          </div>
        </form>
      </Modal>

      {/* Refund Modal */}
      <Modal open={refundOpen} onClose={() => setRefundOpen(false)} title="Record Customer Refund" size="md">
        <form onSubmit={handleRefund} className="space-y-4">
          <FormField label="Select Job Card" required>
            <Select
              value={refundForm.jobCardId}
              onChange={(e) => setRefundForm({ ...refundForm, jobCardId: e.target.value })}
              required
            >
              <option value="">Choose job card with paid balance...</option>
              {jobs
                .filter((j) => Number(j.paidAmount) > 0)
                .map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.jobNumber} — {j.customer?.name} (Paid: ₹{Number(j.paidAmount).toFixed(2)})
                  </option>
                ))}
            </Select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Refund Amount (₹)" required>
              <Input
                type="number"
                min="1"
                step="0.01"
                value={refundForm.amount}
                onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })}
                required
              />
            </FormField>
            <FormField label="Refund Mode">
              <Select
                value={refundForm.paymentMode}
                onChange={(e) => setRefundForm({ ...refundForm, paymentMode: e.target.value })}
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <FormField label="Refund Reason" required>
            <Input
              value={refundForm.remarks}
              onChange={(e) => setRefundForm({ ...refundForm, remarks: e.target.value })}
              placeholder="e.g. Repair cancelled by customer"
              required
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setRefundOpen(false)}>Cancel</Button>
            <Button type="submit" variant="danger" loading={saving}>Confirm Refund</Button>
          </div>
        </form>
      </Modal>

      <ReceiptPrintModal receiptId={printReceiptId} onClose={() => setPrintReceiptId(null)} />
    </div>
  );
}
