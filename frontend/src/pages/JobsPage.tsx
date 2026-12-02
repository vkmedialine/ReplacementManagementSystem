import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Eye,
  Wrench,
  Calendar,
  UserCheck,
  Filter,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Select, Textarea, FormField } from '../components/ui/Input';
import { DeviceCategorySelect } from '../components/ui/DeviceCategorySelect';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, Badge } from '../components/ui/Badge';
import { TableSkeleton, EmptyState, Pagination } from '../components/ui/Feedback';
import {
  DEVICE_CATEGORIES,
  JOB_STATUSES,
  PAYMENT_MODES,
  type Customer,
  type Device,
  type DeviceCategory,
  type DeviceCategoryOption,
  type Technician,
} from '../types';
import { formatCurrency, formatDate, getApiErrorMessage, getCategoryLabel } from '../utils/format';
import { handleWhatsappDispatchResult } from '../utils/whatsapp';

export function JobsPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [techFilter, setTechFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerDevices, setCustomerDevices] = useState<Device[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [categories, setCategories] = useState<DeviceCategoryOption[]>(DEVICE_CATEGORIES);

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deviceMode, setDeviceMode] = useState<'existing' | 'new'>('existing');

  const [form, setForm] = useState({
    customerId: '',
    deviceId: '',
    newCategory: 'LAPTOP' as DeviceCategory,
    newBrand: '',
    newModel: '',
    newSerial: '',
    newWarranty: 'Out of Warranty',
    technicianId: '',
    priority: 'NORMAL',
    reportedProblem: '',
    physicalCondition: '',
    accessoriesReceived: '',
    initialInspection: '',
    devicePassword: '',
    expectedDeliveryDate: '',
    estimatedCharges: '0',
    labourCharges: '0',
    advancePayment: '0',
    advancePaymentMode: 'CASH',
    advanceTransactionRef: '',
    customerRemarks: '',
    internalNotes: '',
    sendWhatsapp: true,
  });

  const fetchJobs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/jobs', {
        params: {
          search,
          status: statusFilter,
          technicianId: techFilter || undefined,
          page,
          limit: 20,
        },
      });
      setJobs(res.data.data);
      setPagination({
        total: res.data.pagination.total,
        totalPages: res.data.pagination.totalPages,
      });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, techFilter, page]);

  useEffect(() => {
    const t = setTimeout(fetchJobs, 250);
    return () => clearTimeout(t);
  }, [fetchJobs]);

  useEffect(() => {
    Promise.all([
      api.get('/customers', { params: { limit: 100 } }),
      api.get('/technicians'),
      api.get('/devices/categories'),
    ])
      .then(([cRes, tRes, catRes]) => {
        setCustomers(cRes.data.data);
        setTechnicians(tRes.data.data.filter((t: Technician) => t.isActive));
        if (Array.isArray(catRes.data?.data) && catRes.data.data.length > 0) {
          setCategories(catRes.data.data);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      const preCust = searchParams.get('customerId') || '';
      setForm((f) => ({ ...f, customerId: preCust }));
      setCreateOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Fetch devices belonging to selected customer
  useEffect(() => {
    if (!form.customerId) {
      setCustomerDevices([]);
      return;
    }
    api
      .get('/devices', { params: { customerId: form.customerId, limit: 50 } })
      .then((res) => {
        const list = res.data.data as Device[];
        setCustomerDevices(list);
        if (list.length === 0) {
          setDeviceMode('new');
        } else {
          setDeviceMode('existing');
          setForm((f) => ({ ...f, deviceId: String(list[0].id) }));
        }
      })
      .catch(() => {});
  }, [form.customerId]);

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        customerId: Number(form.customerId),
        technicianId: form.technicianId ? Number(form.technicianId) : null,
        priority: form.priority,
        reportedProblem: form.reportedProblem,
        physicalCondition: form.physicalCondition || null,
        accessoriesReceived: form.accessoriesReceived || null,
        initialInspection: form.initialInspection || null,
        devicePassword: form.devicePassword || null,
        expectedDeliveryDate: form.expectedDeliveryDate || null,
        estimatedCharges: Number(form.estimatedCharges || 0),
        labourCharges: Number(form.labourCharges || 0),
        advancePayment: Number(form.advancePayment || 0),
        advancePaymentMode: form.advancePaymentMode,
        advanceTransactionRef: form.advanceTransactionRef || null,
        customerRemarks: form.customerRemarks || null,
        internalNotes: form.internalNotes || null,
        sendWhatsapp: form.sendWhatsapp,
      };

      if (deviceMode === 'existing' && form.deviceId) {
        payload.deviceId = Number(form.deviceId);
      } else {
        payload.newDevice = {
          category: form.newCategory,
          brand: form.newBrand,
          modelNumber: form.newModel,
          serialNumber: form.newSerial || null,
          warrantyStatus: form.newWarranty || null,
        };
      }

      const res = await api.post('/jobs', payload);
      const created = res.data.data;
      toast.success(`Job Card ${created.jobNumber} registered successfully!`);
      handleWhatsappDispatchResult(res.data.whatsapp);
      setCreateOpen(false);
      navigate(`/jobs/${created.id}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Service Job Cards</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            End-to-end repair workflow tracking, technician assignment, parts, billing & printing
          </p>
        </div>
        {hasPermission('jobs.write') && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" /> Create New Job Card
          </Button>
        )}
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
              placeholder="Search Job No, Customer, Mobile, Device, Serial..."
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <Select
              className="w-48"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Job Statuses</option>
              {JOB_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
            <Select
              className="w-44"
              value={techFilter}
              onChange={(e) => {
                setTechFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Technicians</option>
              {technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={7} cols={7} />
        ) : jobs.length === 0 ? (
          <EmptyState
            icon={<Wrench className="w-6 h-6" />}
            title="No service job cards found"
            description="Create a new service job card or clear your active filters."
            action={
              hasPermission('jobs.write') && (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="w-4 h-4" /> New Service Job
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Job Card No</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Device & Problem</th>
                  <th className="px-4 py-3">Technician</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Billing</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {jobs.map((j) => (
                  <tr
                    key={j.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition cursor-pointer"
                    onClick={() => navigate(`/jobs/${j.id}`)}
                  >
                    <td className="px-4 py-3">
                      <Link
                        to={`/jobs/${j.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-bold text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {j.jobNumber}
                      </Link>
                      <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                        <Calendar className="w-3 h-3" /> {formatDate(j.registrationDate)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{j.customer?.name}</div>
                      <div className="text-[11px] text-slate-500">{j.customer?.mobile}</div>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {j.device?.brand} {j.device?.modelNumber}{' '}
                        <span className="text-[10px] text-slate-500">({getCategoryLabel(j.device?.category, categories)})</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{j.reportedProblem}</div>
                    </td>
                    <td className="px-4 py-3">
                      {j.technician ? (
                        <div className="flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                          <UserCheck className="w-3.5 h-3.5 text-blue-500" /> {j.technician.name}
                        </div>
                      ) : (
                        <Badge variant="warning">Unassigned</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={j.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(j.totalAmount)}
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          Number(j.pendingAmount) > 0 ? 'text-orange-600' : 'text-emerald-600'
                        }`}
                      >
                        {Number(j.pendingAmount) > 0 ? `Due ${formatCurrency(j.pendingAmount)}` : 'Paid'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <Button size="xs" variant="outline" onClick={() => navigate(`/jobs/${j.id}`)}>
                        <Eye className="w-3.5 h-3.5" /> Open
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

      {/* Create New Job Card Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Register New Service Job Card"
        subtitle="Unique Job Card Number (e.g. SC-2026-00001) will be generated automatically"
        size="xl"
      >
        <form onSubmit={handleCreateJob} className="space-y-5">
          {/* Customer & Device Section */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Select Customer" required>
              <Select
                value={form.customerId}
                onChange={(e) => setForm({ ...form, customerId: e.target.value, deviceId: '' })}
                required
              >
                <option value="">Choose customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.mobile} ({c.customerCode})
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Assign Technician">
              <Select
                value={form.technicianId}
                onChange={(e) => setForm({ ...form, technicianId: e.target.value })}
              >
                <option value="">Assign later</option>
                {technicians.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.specialization || t.employeeCode})
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          {/* Device Selection or Inline Registration */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/30 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">Device Details</span>
              <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setDeviceMode('existing')}
                  disabled={customerDevices.length === 0}
                  className={`rounded px-2.5 py-1 font-medium ${
                    deviceMode === 'existing' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'
                  } disabled:opacity-40`}
                >
                  Existing Device ({customerDevices.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDeviceMode('new')}
                  className={`rounded px-2.5 py-1 font-medium ${
                    deviceMode === 'new' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  + Register New Device
                </button>
              </div>
            </div>

            {deviceMode === 'existing' && customerDevices.length > 0 ? (
              <Select
                value={form.deviceId}
                onChange={(e) => setForm({ ...form, deviceId: e.target.value })}
                required
              >
                <option value="">Select customer device...</option>
                {customerDevices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.brand} {d.modelNumber} — {getCategoryLabel(d.category, categories)} (S/N: {d.serialNumber || 'N/A'})
                  </option>
                ))}
              </Select>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <FormField label="Category" required>
                  <DeviceCategorySelect
                    value={form.newCategory}
                    onChange={(categoryCode) => setForm({ ...form, newCategory: categoryCode })}
                    categories={categories}
                    onCategoryAdded={(created) =>
                      setCategories((prev) =>
                        prev.some((c) => c.value === created.value) ? prev : [...prev, created]
                      )
                    }
                    allowCreate={hasPermission('devices.write')}
                    required
                  />
                </FormField>
                <FormField label="Brand" required>
                  <Input
                    value={form.newBrand}
                    onChange={(e) => setForm({ ...form, newBrand: e.target.value })}
                    placeholder="Dell / HP / Apple"
                    required
                  />
                </FormField>
                <FormField label="Model Number" required>
                  <Input
                    value={form.newModel}
                    onChange={(e) => setForm({ ...form, newModel: e.target.value })}
                    placeholder="Latitude 5420"
                    required
                  />
                </FormField>
                <FormField label="Serial Number">
                  <Input
                    value={form.newSerial}
                    onChange={(e) => setForm({ ...form, newSerial: e.target.value })}
                    placeholder="Optional S/N"
                  />
                </FormField>
              </div>
            )}
          </div>

          {/* Problem & Intake */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Reported Problem" required className="sm:col-span-2">
              <Textarea
                rows={2}
                value={form.reportedProblem}
                onChange={(e) => setForm({ ...form, reportedProblem: e.target.value })}
                placeholder="Describe fault symptoms reported by customer..."
                required
              />
            </FormField>
            <FormField label="Physical Condition">
              <Input
                value={form.physicalCondition}
                onChange={(e) => setForm({ ...form, physicalCondition: e.target.value })}
                placeholder="Good, minor scratches, broken hinge..."
              />
            </FormField>
            <FormField label="Accessories Received">
              <Input
                value={form.accessoriesReceived}
                onChange={(e) => setForm({ ...form, accessoriesReceived: e.target.value })}
                placeholder="Charger, bag, power cable, mouse..."
              />
            </FormField>
            <FormField label="Initial Inspection">
              <Input
                value={form.initialInspection}
                onChange={(e) => setForm({ ...form, initialInspection: e.target.value })}
                placeholder="Quick front-desk check findings"
              />
            </FormField>
            <FormField
              label="Device Password / PIN (Encrypted)"
              hint="Stored with AES-256 encryption; restricted to authorized roles"
            >
              <Input
                type="password"
                value={form.devicePassword}
                onChange={(e) => setForm({ ...form, devicePassword: e.target.value })}
                placeholder="Optional OS / BIOS password"
              />
            </FormField>
            <FormField label="Expected Delivery Date">
              <Input
                type="date"
                value={form.expectedDeliveryDate}
                onChange={(e) => setForm({ ...form, expectedDeliveryDate: e.target.value })}
              />
            </FormField>
            <FormField label="Priority">
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="LOW">Low</option>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </Select>
            </FormField>
          </div>

          {/* Charges & Advance */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <FormField label="Estimated Charges (₹)">
              <Input
                type="number"
                min="0"
                step="0.01"
                value={form.estimatedCharges}
                onChange={(e) => setForm({ ...form, estimatedCharges: e.target.value })}
              />
            </FormField>
            <FormField label="Advance Payment (₹)">
              <Input
                type="number"
                min="0"
                step="0.01"
                value={form.advancePayment}
                onChange={(e) => setForm({ ...form, advancePayment: e.target.value })}
              />
            </FormField>
            <FormField label="Advance Mode">
              <Select
                value={form.advancePaymentMode}
                onChange={(e) => setForm({ ...form, advancePaymentMode: e.target.value })}
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Txn Reference">
              <Input
                value={form.advanceTransactionRef}
                onChange={(e) => setForm({ ...form, advanceTransactionRef: e.target.value })}
                placeholder="UPI / UTR ref"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Customer Remarks">
              <Textarea
                rows={2}
                value={form.customerRemarks}
                onChange={(e) => setForm({ ...form, customerRemarks: e.target.value })}
              />
            </FormField>
            <FormField label="Internal Technician Notes (Private)">
              <Textarea
                rows={2}
                value={form.internalNotes}
                onChange={(e) => setForm({ ...form, internalNotes: e.target.value })}
              />
            </FormField>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.sendWhatsapp}
                onChange={(e) => setForm({ ...form, sendWhatsapp: e.target.checked })}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Trigger WhatsApp "Job Received" notification
            </label>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Register Job Card
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
