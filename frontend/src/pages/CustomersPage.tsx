import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Eye,
  Phone,
  Building2,
  MapPin,
  Wrench,
  Laptop,
  CreditCard,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Select, Textarea, FormField } from '../components/ui/Input';
import { Modal, ConfirmDialog } from '../components/ui/Modal';
import { StatusBadge, Badge } from '../components/ui/Badge';
import { TableSkeleton, EmptyState, Pagination } from '../components/ui/Feedback';
import { INDIAN_STATES, type Customer } from '../types';
import { formatCurrency, formatDate, getApiErrorMessage, getCategoryLabel } from '../utils/format';

const EMPTY_FORM = {
  name: '',
  mobile: '',
  whatsappNumber: '',
  alternateNumber: '',
  email: '',
  gstNumber: '',
  companyName: '',
  address: '',
  city: '',
  state: 'Karnataka',
  pincode: '',
  notes: '',
};

export function CustomersPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Customer 360 detail modal
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [detailCustomer, setDetailCustomer] = useState<any>(null);
  const [detailTab, setDetailTab] = useState<'jobs' | 'devices' | 'payments'>('jobs');

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/customers', { params: { search, page, limit: 20 } });
      setCustomers(res.data.data);
      setPagination({
        total: res.data.pagination.total,
        totalPages: res.data.pagination.totalPages,
      });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    const t = setTimeout(fetchCustomers, 250);
    return () => clearTimeout(t);
  }, [fetchCustomers]);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      openCreateModal();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const openCreateModal = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEditModal = (c: Customer) => {
    setEditing(c);
    setForm({
      name: c.name || '',
      mobile: c.mobile || '',
      whatsappNumber: c.whatsappNumber || '',
      alternateNumber: c.alternateNumber || '',
      email: c.email || '',
      gstNumber: c.gstNumber || '',
      companyName: c.companyName || '',
      address: c.address || '',
      city: c.city || '',
      state: c.state || 'Karnataka',
      pincode: c.pincode || '',
      notes: c.notes || '',
    });
    setFormOpen(true);
  };

  const openDetailModal = async (id: number) => {
    try {
      const res = await api.get(`/customers/${id}`);
      setDetailCustomer(res.data.data);
      setDetailTab('jobs');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/customers/${editing.id}`, form);
        toast.success('Customer updated successfully');
      } else {
        await api.post('/customers', form);
        toast.success('Customer registered successfully');
      }
      setFormOpen(false);
      fetchCustomers();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/customers/${deleteTarget.id}`);
      toast.success('Customer deleted');
      setDeleteTarget(null);
      fetchCustomers();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Customer Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage client profiles, devices, service history, and outstanding balances
          </p>
        </div>
        {hasPermission('customers.write') && (
          <Button onClick={openCreateModal}>
            <Plus className="w-4 h-4" /> Add Customer
          </Button>
        )}
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 dark:border-slate-800">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by customer name, mobile number, code, company..."
              className="pl-9"
            />
          </div>
          <div className="text-xs text-slate-500">{pagination.total} customer(s)</div>
        </div>

        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : customers.length === 0 ? (
          <EmptyState
            title="No customers found"
            description="Register your first customer to start creating devices and repair job cards."
            action={
              hasPermission('customers.write') && (
                <Button size="sm" onClick={openCreateModal}>
                  <Plus className="w-4 h-4" /> Add Customer
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Company / Location</th>
                  <th className="px-4 py-3 text-center">Devices / Jobs</th>
                  <th className="px-4 py-3 text-right">Outstanding</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <button
                        onClick={() => openDetailModal(c.id)}
                        className="font-semibold text-blue-600 hover:underline dark:text-blue-400 text-left"
                      >
                        {c.name}
                      </button>
                      <div className="text-[11px] text-slate-500">{c.customerCode} · Reg {formatDate(c.registrationDate)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 font-medium">
                        <Phone className="w-3 h-3 text-slate-400" /> {c.mobile}
                      </div>
                      {c.email && <div className="text-[11px] text-slate-500">{c.email}</div>}
                    </td>
                    <td className="px-4 py-3">
                      {c.companyName && (
                        <div className="flex items-center gap-1 font-medium">
                          <Building2 className="w-3 h-3 text-slate-400" /> {c.companyName}
                        </div>
                      )}
                      <div className="flex items-center gap-1 text-[11px] text-slate-500">
                        <MapPin className="w-3 h-3" /> {[c.city, c.state].filter(Boolean).join(', ') || '-'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="inline-flex gap-1.5">
                        <Badge variant="outline">{c._count?.devices ?? 0} Devices</Badge>
                        <Badge variant="primary">{c._count?.jobCards ?? 0} Jobs</Badge>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      <span className={Number(c.outstandingBalance) > 0 ? 'text-red-600' : 'text-emerald-600'}>
                        {formatCurrency(c.outstandingBalance)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button size="xs" variant="ghost" onClick={() => openDetailModal(c.id)} title="View History">
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                        {hasPermission('customers.write') && (
                          <Button size="xs" variant="ghost" onClick={() => openEditModal(c)} title="Edit">
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                        {hasPermission('customers.delete') && (
                          <Button
                            size="xs"
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50"
                            onClick={() => setDeleteTarget(c)}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination
          page={page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          onPageChange={setPage}
        />
      </Card>

      {/* Add / Edit Customer Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Customer — ${editing.customerCode}` : 'Register New Customer'}
        size="lg"
      >
        <form id="customer-form" onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Customer Name" required>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Full name"
              required
            />
          </FormField>
          <FormField label="Mobile Number" required>
            <Input
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              placeholder="10-digit mobile number"
              required
            />
          </FormField>
          <FormField label="WhatsApp Number" hint="Defaults to Mobile if blank">
            <Input
              value={form.whatsappNumber}
              onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
              placeholder="91XXXXXXXXXX"
            />
          </FormField>
          <FormField label="Alternate Number">
            <Input
              value={form.alternateNumber}
              onChange={(e) => setForm({ ...form, alternateNumber: e.target.value })}
            />
          </FormField>
          <FormField label="Email Address">
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="customer@example.com"
            />
          </FormField>
          <FormField label="Company Name">
            <Input
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              placeholder="Optional business name"
            />
          </FormField>
          <FormField label="GST Number (GSTIN)">
            <Input
              value={form.gstNumber}
              onChange={(e) => setForm({ ...form, gstNumber: e.target.value.toUpperCase() })}
              placeholder="e.g. 29AABCT1234F1Z5"
            />
          </FormField>
          <FormField label="City">
            <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </FormField>
          <FormField label="State" hint="Used for CGST+SGST vs IGST calculation">
            <Select value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })}>
              <option value="">Select state</option>
              {INDIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Pincode">
            <Input value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} />
          </FormField>
          <FormField label="Address" className="sm:col-span-2">
            <Textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Street, building, landmark"
            />
          </FormField>
          <FormField label="Customer Notes" className="sm:col-span-2">
            <Textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="AMC notes, communication preferences..."
            />
          </FormField>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? 'Update Customer' : 'Save Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Customer 360 History Modal */}
      <Modal
        open={Boolean(detailCustomer)}
        onClose={() => setDetailCustomer(null)}
        title={detailCustomer ? `${detailCustomer.name} (${detailCustomer.customerCode})` : ''}
        subtitle={
          detailCustomer
            ? `${detailCustomer.mobile} ${detailCustomer.companyName ? `· ${detailCustomer.companyName}` : ''}`
            : ''
        }
        size="xl"
        footer={
          detailCustomer && (
            <div className="flex w-full items-center justify-between">
              <Button
                size="sm"
                onClick={() => {
                  setDetailCustomer(null);
                  navigate(`/jobs?new=1&customerId=${detailCustomer.id}`);
                }}
              >
                <Wrench className="w-4 h-4" /> New Service Job for Customer
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDetailCustomer(null)}>
                Close
              </Button>
            </div>
          )
        }
      >
        {detailCustomer && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Total Billed</div>
                <div className="text-base font-bold">{formatCurrency(detailCustomer.financials?.totalBilled)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Total Paid</div>
                <div className="text-base font-bold text-emerald-600">
                  {formatCurrency(detailCustomer.financials?.totalPaid)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">Outstanding Balance</div>
                <div className="text-base font-bold text-red-600">
                  {formatCurrency(detailCustomer.financials?.outstandingBalance)}
                </div>
              </div>
            </div>

            <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
              {[
                { key: 'jobs', label: `Service Jobs (${detailCustomer.jobCards?.length || 0})`, icon: Wrench },
                { key: 'devices', label: `Devices (${detailCustomer.devices?.length || 0})`, icon: Laptop },
                { key: 'payments', label: `Payments (${detailCustomer.payments?.length || 0})`, icon: CreditCard },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.key}
                    onClick={() => setDetailTab(t.key as typeof detailTab)}
                    className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${
                      detailTab === t.key
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {t.label}
                  </button>
                );
              })}
            </div>

            {detailTab === 'jobs' && (
              <div className="space-y-2">
                {(detailCustomer.jobCards || []).length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No service job cards recorded.</p>
                ) : (
                  detailCustomer.jobCards.map((j: any) => (
                    <div
                      key={j.id}
                      onClick={() => {
                        setDetailCustomer(null);
                        navigate(`/jobs/${j.id}`);
                      }}
                      className="flex items-center justify-between rounded-xl border border-slate-200 p-3 hover:border-blue-400 cursor-pointer dark:border-slate-800"
                    >
                      <div>
                        <div className="text-xs font-bold text-blue-600">{j.jobNumber}</div>
                        <div className="text-xs text-slate-700 dark:text-slate-200">
                          {j.device?.brand} {j.device?.modelNumber} — {j.reportedProblem}
                        </div>
                        <div className="text-[11px] text-slate-500">{formatDate(j.registrationDate)}</div>
                      </div>
                      <div className="text-right space-y-1">
                        <StatusBadge status={j.status} />
                        <div className="text-xs font-semibold">{formatCurrency(j.totalAmount)}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'devices' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(detailCustomer.devices || []).map((d: any) => (
                  <div key={d.id} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {d.brand} {d.modelNumber}
                    </div>
                    <div className="text-[11px] text-blue-600">{getCategoryLabel(d.category)}</div>
                    <div className="text-[11px] text-slate-500 mt-1">Serial: {d.serialNumber || 'N/A'}</div>
                    {d.warrantyStatus && <div className="text-[11px] text-slate-500">Warranty: {d.warrantyStatus}</div>}
                  </div>
                ))}
              </div>
            )}

            {detailTab === 'payments' && (
              <div className="space-y-2">
                {(detailCustomer.payments || []).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                    <div>
                      <div className="font-semibold">{p.receiptNumber} · Job {p.jobCard?.jobNumber}</div>
                      <div className="text-[11px] text-slate-500">
                        {formatDate(p.paymentDate)} · {String(p.paymentMode).replace(/_/g, ' ')} · {p.paymentType}
                      </div>
                    </div>
                    <div className={`font-bold ${p.paymentType === 'REFUND' ? 'text-red-600' : 'text-emerald-600'}`}>
                      {p.paymentType === 'REFUND' ? '-' : '+'}
                      {formatCurrency(p.amount)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Customer"
        message={`Are you sure you want to permanently delete "${deleteTarget?.name}" (${deleteTarget?.customerCode})?`}
        confirmText="Delete Customer"
      />
    </div>
  );
}
