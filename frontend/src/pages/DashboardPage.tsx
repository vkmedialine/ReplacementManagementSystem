import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Users,
  Laptop,
  ClipboardList,
  Clock,
  Wrench,
  CheckCircle2,
  PackageCheck,
  IndianRupee,
  AlertCircle,
  TrendingUp,
  Plus,
  UserPlus,
  CreditCard,
  Printer,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { toast } from 'sonner';
import { api } from '../services/api';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/Badge';
import { ReceiptPrintModal } from '../components/print/ReceiptPrintModal';
import { formatCurrency, formatDate, getApiErrorMessage } from '../utils/format';

const PIE_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ef4444', '#ec4899', '#64748b'];

export function DashboardPage() {
  const navigate = useNavigate();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [printReceiptId, setPrintReceiptId] = useState<number | null>(null);

  useEffect(() => {
    api
      .get('/dashboard')
      .then((res) => setData(res.data.data))
      .catch((err) => toast.error(getApiErrorMessage(err, 'Failed to load dashboard')))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-80 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        </div>
      </div>
    );
  }

  const s = data?.summary || {};
  const charts = data?.charts || {};
  const recent = data?.recentActivities || {};

  const kpis = [
    { label: 'Total Customers', value: s.totalCustomers ?? 0, icon: Users, color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/50', to: '/customers' },
    { label: 'Total Devices', value: s.totalDevices ?? 0, icon: Laptop, color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/50', to: '/devices' },
    { label: 'Total Job Cards', value: s.totalJobCards ?? 0, icon: ClipboardList, color: 'text-slate-700 bg-slate-100 dark:bg-slate-800 dark:text-slate-200', to: '/jobs' },
    { label: 'Pending Jobs', value: s.pendingJobs ?? 0, icon: Clock, color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/50', to: '/jobs?status=RECEIVED' },
    { label: 'In Progress Jobs', value: s.inProgressJobs ?? 0, icon: Wrench, color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/50', to: '/jobs?status=IN_PROGRESS' },
    { label: 'Completed Jobs', value: s.completedJobs ?? 0, icon: CheckCircle2, color: 'text-teal-600 bg-teal-50 dark:bg-teal-950/50', to: '/jobs?status=READY_FOR_DELIVERY' },
    { label: 'Delivered Jobs', value: s.deliveredJobs ?? 0, icon: PackageCheck, color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50', to: '/jobs?status=DELIVERED' },
    { label: "Today's Collections", value: formatCurrency(s.todaysCollections), icon: IndianRupee, color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50', to: '/payments' },
    { label: 'Pending Payments', value: formatCurrency(s.pendingPayments), icon: AlertCircle, color: 'text-red-600 bg-red-50 dark:bg-red-950/50', to: '/reports?type=outstanding-payments' },
    { label: 'Monthly Revenue', value: formatCurrency(s.monthlyRevenue), icon: TrendingUp, color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/50', to: '/reports?type=monthly-revenue' },
  ];

  const latestPaymentId = recent.recentPayments?.[0]?.id ?? null;

  return (
    <div className="space-y-6">
      {/* Header + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Operations Dashboard</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time overview of repair jobs, revenue, technicians, and spare parts
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => navigate('/jobs?new=1')}>
            <Plus className="w-4 h-4" /> New Service Job
          </Button>
          <Button size="sm" variant="outline" onClick={() => navigate('/customers?new=1')}>
            <UserPlus className="w-4 h-4" /> Add Customer
          </Button>
          <Button size="sm" variant="success" onClick={() => navigate('/payments?new=1')}>
            <CreditCard className="w-4 h-4" /> Receive Payment
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              if (latestPaymentId) setPrintReceiptId(latestPaymentId);
              else navigate('/payments');
            }}
          >
            <Printer className="w-4 h-4" /> Print Receipt
          </Button>
        </div>
      </div>

      {/* Low Stock Alert Strip */}
      {s.lowStockCount > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>{s.lowStockCount} spare part(s)</strong> are at or below minimum stock level.
            </span>
          </div>
          <Link to="/inventory?lowStock=1" className="font-semibold underline hover:no-underline">
            Review Inventory
          </Link>
        </div>
      )}

      {/* 10 Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link key={kpi.label} to={kpi.to} className="group block">
              <Card className="p-4 transition hover:border-blue-300 hover:shadow-md dark:hover:border-blue-800">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      {kpi.label}
                    </div>
                    <div className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white truncate">
                      {kpi.value}
                    </div>
                  </div>
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${kpi.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Charts Row 1: Monthly Revenue & Monthly Job Registration */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Monthly Service Revenue" subtitle="Collections over the last 6 months (₹)" />
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.monthlyRevenue || []}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val: number) => formatCurrency(val)} />
                <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#2563eb" strokeWidth={2.5} fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Monthly Job Registration" subtitle="Registered vs Delivered job cards (6 months)" />
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.monthlyJobRegistration || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="jobs" name="Registered" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="delivered" name="Delivered" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2: Job Status Overview, Device Category Stats, Technician Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <CardHeader title="Job Status Overview" subtitle="Current pipeline distribution" />
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={charts.jobStatusOverview || []}
                  dataKey="count"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={82}
                  paddingAngle={2}
                >
                  {(charts.jobStatusOverview || []).map((_: unknown, idx: number) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Device Category Statistics" subtitle="Registered hardware breakdown" />
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(charts.deviceCategoryStats || []).slice(0, 7)} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis dataKey="label" type="category" width={105} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="count" name="Devices" fill="#6366f1" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Technician Performance" subtitle="Completed vs active jobs" />
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.technicianPerformance || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="completedJobs" name="Completed" fill="#10b981" radius={[5, 5, 0, 0]} />
                <Bar dataKey="activeJobs" name="Active" fill="#f59e0b" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* 4 Recent Activities Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader
            title="Recently Registered Jobs"
            action={
              <Link to="/jobs" className="text-xs font-medium text-blue-600 hover:underline">
                View all
              </Link>
            }
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(recent.recentJobs || []).map((job: any) => (
              <Link
                key={job.id}
                to={`/jobs/${job.id}`}
                className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">{job.jobNumber}</div>
                  <div className="text-xs text-slate-800 dark:text-slate-200 truncate">
                    {job.customer?.name} — {job.device?.brand} {job.device?.modelNumber}
                  </div>
                  <div className="text-[11px] text-slate-500">{formatDate(job.registrationDate)}</div>
                </div>
                <StatusBadge status={job.status} />
              </Link>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent Payments"
            action={
              <Link to="/payments" className="text-xs font-medium text-blue-600 hover:underline">
                View all
              </Link>
            }
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(recent.recentPayments || []).map((pay: any) => (
              <div key={pay.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {pay.receiptNumber} · {pay.customer?.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Job {pay.jobCard?.jobNumber} · {String(pay.paymentMode).replace(/_/g, ' ')} · {formatDate(pay.paymentDate)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-bold ${
                      pay.paymentType === 'REFUND' ? 'text-red-600' : 'text-emerald-600'
                    }`}
                  >
                    {pay.paymentType === 'REFUND' ? '-' : '+'}
                    {formatCurrency(pay.amount)}
                  </span>
                  <button
                    onClick={() => setPrintReceiptId(pay.id)}
                    title="Print Receipt"
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                  >
                    <Printer className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Recently Delivered Devices" />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(recent.recentDelivered || []).length === 0 ? (
              <div className="p-5 text-xs text-slate-500">No delivered devices yet.</div>
            ) : (
              (recent.recentDelivered || []).map((job: any) => (
                <Link
                  key={job.id}
                  to={`/jobs/${job.id}`}
                  className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {job.device?.brand} {job.device?.modelNumber}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {job.jobNumber} · {job.customer?.name} · Delivered {formatDate(job.deliveredAt)}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-emerald-600">{formatCurrency(job.totalAmount)}</span>
                </Link>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent Customer Activities"
            action={
              <Link to="/customers" className="text-xs font-medium text-blue-600 hover:underline">
                View directory
              </Link>
            }
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(recent.recentCustomers || []).map((cust: any) => (
              <div key={cust.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {cust.name}{' '}
                    <span className="font-normal text-slate-500">({cust.customerCode})</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {cust.mobile} {cust.companyName ? `· ${cust.companyName}` : ''}
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-500">
                  <div>{cust._count?.devices ?? 0} device(s)</div>
                  <div>{cust._count?.jobCards ?? 0} job(s)</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <ReceiptPrintModal receiptId={printReceiptId} onClose={() => setPrintReceiptId(null)} />
    </div>
  );
}
