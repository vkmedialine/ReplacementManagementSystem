import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Wrench, CheckCircle2, Clock, Phone, ShieldCheck, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { Button } from '../components/ui/Button';
import { Input, FormField } from '../components/ui/Input';
import { StatusBadge, Badge } from '../components/ui/Badge';
import { formatCurrency, formatDate, formatDateTime, getApiErrorMessage, getStatusLabel } from '../utils/format';

const MILESTONES = [
  'RECEIVED',
  'UNDER_INSPECTION',
  'IN_PROGRESS',
  'TESTING',
  'READY_FOR_DELIVERY',
  'DELIVERED',
];

export function TrackJobPage() {
  const [searchParams] = useSearchParams();
  const [jobNumber, setJobNumber] = useState(searchParams.get('job') || '');
  const [mobile, setMobile] = useState('');
  const [loading, setLoading] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [companyInfo, setCompanyInfo] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    api.get('/public/company-info').then((r) => setCompanyInfo(r.data.data)).catch(() => {});
  }, []);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    try {
      const res = await api.post('/public/track-job', { jobNumber, mobile });
      setResult(res.data.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Job card not found'));
    } finally {
      setLoading(false);
    }
  };

  const currentIdx = result ? MILESTONES.indexOf(result.currentStatus) : -1;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-blue-50/40 dark:from-slate-950 dark:to-slate-900">
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {companyInfo?.companyName || 'IT Service Center'}
              </div>
              <div className="text-[11px] text-slate-500">Live Repair Job Tracking Portal</div>
            </div>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Staff Login
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Track Your Device Repair Status
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Enter your Job Card Number and Registered Mobile Number for real-time repair progress
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <form onSubmit={handleTrack} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <FormField label="Job Card Number" required>
              <Input
                value={jobNumber}
                onChange={(e) => setJobNumber(e.target.value.toUpperCase())}
                placeholder="SC-2026-00001"
                required
              />
            </FormField>
            <FormField label="Registered Mobile Number" required>
              <Input
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="10-digit mobile number"
                required
              />
            </FormField>
            <Button type="submit" loading={loading} className="h-9 w-full">
              <Search className="w-4 h-4" /> Track Status
            </Button>
          </form>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            Protected with mobile verification & rate limiting. Internal notes and credentials are never shared.
          </div>
        </div>

        {result && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-md space-y-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500">Job Card Number</div>
                <div className="text-xl font-bold text-blue-600">{result.jobNumber}</div>
                <div className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-1">
                  {result.deviceName} <span className="text-xs text-slate-500">({result.deviceCategory})</span>
                </div>
              </div>
              <div className="text-right space-y-1">
                <StatusBadge status={result.currentStatus} className="text-xs px-3 py-1" />
                <div className="text-[11px] text-slate-500">
                  Registered: {formatDate(result.registrationDate)}
                </div>
                {result.expectedDeliveryDate && (
                  <div className="text-[11px] text-slate-500">
                    Expected Delivery: <strong>{formatDate(result.expectedDeliveryDate)}</strong>
                  </div>
                )}
              </div>
            </div>

            {/* Visual Progress Milestones */}
            {result.currentStatus !== 'CANCELLED' && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {MILESTONES.map((step, idx) => {
                  const done = currentIdx >= idx || result.currentStatus === 'DELIVERED';
                  return (
                    <div
                      key={step}
                      className={`rounded-xl border p-2.5 text-center text-[10px] font-semibold ${
                        done
                          ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                          : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-800/30'
                      }`}
                    >
                      <CheckCircle2 className={`w-4 h-4 mx-auto mb-1 ${done ? 'text-blue-600' : 'text-slate-300'}`} />
                      {getStatusLabel(step)}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Payment Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
              <div>
                <div className="text-[11px] text-slate-500">Payment Status</div>
                <Badge
                  className="mt-1"
                  variant={
                    result.payment?.status === 'PAID'
                      ? 'success'
                      : result.payment?.status === 'PARTIAL'
                        ? 'warning'
                        : 'danger'
                  }
                >
                  {result.payment?.status}
                </Badge>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Total Amount</div>
                <div className="text-sm font-bold mt-1">{formatCurrency(result.payment?.totalAmount)}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Paid</div>
                <div className="text-sm font-bold text-emerald-600 mt-1">
                  {formatCurrency(result.payment?.paidAmount)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Balance Due</div>
                <div className="text-sm font-bold text-orange-600 mt-1">
                  {formatCurrency(result.payment?.pendingAmount)}
                </div>
              </div>
            </div>

            {result.repairSummary && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
                <div className="font-bold text-emerald-900 dark:text-emerald-300 mb-1">Repair Completion Summary</div>
                <p className="text-emerald-800 dark:text-emerald-200">{result.repairSummary}</p>
              </div>
            )}

            {/* Customer-visible Technician Updates */}
            {result.technicianUpdates?.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase text-slate-500">Technician Diagnostic Updates</h3>
                {result.technicianUpdates.map((u: any, i: number) => (
                  <div key={i} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                    <div className="flex justify-between">
                      <strong>{u.title}</strong>
                      <span className="text-[11px] text-slate-400">{formatDateTime(u.timestamp)}</span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">{u.findings}</p>
                    {u.recommendation && (
                      <p className="mt-1 text-slate-500">Next step: {u.recommendation}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Status Timeline */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase text-slate-500">Status History</h3>
              <div className="border-l-2 border-blue-200 pl-4 space-y-3 dark:border-blue-900">
                {(result.updates || []).map((u: any, idx: number) => (
                  <div key={idx} className="relative">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-blue-600" />
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={u.status} />
                      <span className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {formatDateTime(u.timestamp)}
                      </span>
                    </div>
                    {u.remarks && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{u.remarks}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {companyInfo && (
          <div className="text-center text-xs text-slate-500 pt-4">
            Need help? Call{' '}
            <strong className="text-slate-700 dark:text-slate-300 inline-flex items-center gap-1">
              <Phone className="w-3 h-3" /> {companyInfo.mobile}
            </strong>{' '}
            · {companyInfo.address}, {companyInfo.city}
          </div>
        )}
      </main>
    </div>
  );
}
