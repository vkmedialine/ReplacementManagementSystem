import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { FileDown, FileSpreadsheet, Printer, Search, BarChart3 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { Card, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { TableSkeleton, EmptyState } from '../components/ui/Feedback';
import { formatCurrency, getApiErrorMessage } from '../utils/format';
import { exportReportToExcel, exportReportToPdf } from '../utils/export';

const REPORT_TYPES = [
  { id: 'daily-jobs', label: 'Daily Job Report', group: 'Jobs' },
  { id: 'monthly-jobs', label: 'Monthly Job Report', group: 'Jobs' },
  { id: 'pending-jobs', label: 'Pending Job Report', group: 'Jobs' },
  { id: 'completed-jobs', label: 'Completed Job Report', group: 'Jobs' },
  { id: 'delivered-jobs', label: 'Delivered Job Report', group: 'Jobs' },
  { id: 'cancelled-jobs', label: 'Cancelled Job Report', group: 'Jobs' },
  { id: 'customers', label: 'Customer Report', group: 'Operations' },
  { id: 'technician-performance', label: 'Technician Performance', group: 'Operations' },
  { id: 'device-categories', label: 'Device Category Report', group: 'Operations' },
  { id: 'spare-parts', label: 'Spare Parts Usage Report', group: 'Operations' },
  { id: 'daily-collections', label: 'Daily Collection Report', group: 'Financial' },
  { id: 'monthly-revenue', label: 'Monthly Revenue Report', group: 'Financial' },
  { id: 'outstanding-payments', label: 'Outstanding Payment Report', group: 'Financial' },
  { id: 'gst', label: 'GST Tax Report', group: 'Financial' },
];

export function ReportsPage() {
  const { company } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [reportType, setReportType] = useState(searchParams.get('type') || 'monthly-jobs');
  const [fromDate, setFromDate] = useState(dayjs().startOf('month').format('YYYY-MM-DD'));
  const [toDate, setToDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [report, setReport] = useState<any>(null);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/reports/${reportType}`, {
        params: { fromDate, toDate, search },
      });
      setReport(res.data.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [reportType, fromDate, toDate, search]);

  useEffect(() => {
    const t = setTimeout(fetchReport, 250);
    return () => clearTimeout(t);
  }, [fetchReport]);

  const handleSwitchType = (id: string) => {
    setReportType(id);
    setSearchParams({ type: id }, { replace: true });
    if (id === 'daily-jobs' || id === 'daily-collections') {
      const today = dayjs().format('YYYY-MM-DD');
      setFromDate(today);
      setToDate(today);
    } else if (id === 'monthly-jobs' || id === 'monthly-revenue') {
      setFromDate(dayjs().startOf('month').format('YYYY-MM-DD'));
      setToDate(dayjs().format('YYYY-MM-DD'));
    }
  };

  const columns: { key: string; label: string; isCurrency?: boolean }[] = report?.columns || [];
  const rows: Record<string, unknown>[] = report?.rows || [];
  const summary: Record<string, unknown> = report?.summary || {};

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Reports & Analytics</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            14 operational, GST, and financial reports with date filtering, PDF, Excel, and print exports
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={rows.length === 0}
            onClick={() =>
              exportReportToPdf(
                report?.title || 'Report',
                company?.companyName || 'Service Center',
                `${fromDate} to ${toDate}`,
                columns,
                rows,
                summary
              )
            }
          >
            <FileDown className="w-4 h-4 text-red-600" /> Export PDF
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={rows.length === 0}
            onClick={() => exportReportToExcel(report?.title || 'Report', columns, rows)}
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Export Excel
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="w-4 h-4" /> Print Report
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Report Navigation */}
        <Card className="no-print lg:col-span-3 p-3 h-fit">
          {['Jobs', 'Financial', 'Operations'].map((grp) => (
            <div key={grp} className="mb-3 last:mb-0">
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {grp} Reports
              </div>
              <div className="space-y-0.5">
                {REPORT_TYPES.filter((r) => r.group === grp).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => handleSwitchType(r.id)}
                    className={`w-full text-left rounded-lg px-3 py-2 text-xs font-medium transition ${
                      reportType === r.id
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-600/15 dark:text-blue-400'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </Card>

        {/* Right Report Table & Filters */}
        <div className="lg:col-span-9 space-y-4 print-only-container">
          {/* Filters */}
          <Card className="no-print p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">From Date</label>
                <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40" />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">To Date</label>
                <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40" />
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Filter Results</label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search within report..."
                    className="pl-9"
                  />
                </div>
              </div>
            </div>
          </Card>

          {/* Summary Strip */}
          {Object.keys(summary).length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {Object.entries(summary).map(([key, val]) => {
                const isMoney = !key.toLowerCase().includes('record') && !key.toLowerCase().includes('quantity');
                return (
                  <Card key={key} className="p-3.5">
                    <div className="text-[11px] text-slate-500 capitalize">
                      {key.replace(/([A-Z])/g, ' $1')}
                    </div>
                    <div className="text-base font-bold mt-0.5 text-slate-900 dark:text-white">
                      {isMoney ? formatCurrency(Number(val)) : String(val)}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Report Table */}
          <Card>
            <CardHeader
              title={report?.title || 'Report'}
              subtitle={`${company?.companyName || ''} · Period: ${fromDate} to ${toDate}`}
            />
            {loading ? (
              <TableSkeleton rows={6} cols={6} />
            ) : rows.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="w-6 h-6" />}
                title="No records match this date range"
                description="Try expanding the date range or clearing the search filter."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-800/50">
                    <tr>
                      {columns.map((c) => (
                        <th key={c.key} className={`px-4 py-3 ${c.isCurrency ? 'text-right' : ''}`}>
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        {columns.map((c) => (
                          <td
                            key={c.key}
                            className={`px-4 py-2.5 ${c.isCurrency ? 'text-right font-medium' : ''}`}
                          >
                            {c.isCurrency ? formatCurrency(Number(row[c.key] ?? 0)) : String(row[c.key] ?? '-')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
