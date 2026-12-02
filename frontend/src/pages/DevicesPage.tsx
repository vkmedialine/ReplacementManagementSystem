import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Search, Edit2, Trash2, Laptop } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Select, Textarea, FormField } from '../components/ui/Input';
import { DeviceCategorySelect } from '../components/ui/DeviceCategorySelect';
import { Modal, ConfirmDialog } from '../components/ui/Modal';
import { Badge } from '../components/ui/Badge';
import { TableSkeleton, EmptyState, Pagination } from '../components/ui/Feedback';
import {
  DEVICE_CATEGORIES,
  type Customer,
  type Device,
  type DeviceCategory,
  type DeviceCategoryOption,
} from '../types';
import { getApiErrorMessage, getCategoryLabel } from '../utils/format';

const EMPTY_DEVICE = {
  customerId: '',
  category: 'LAPTOP' as DeviceCategory,
  brand: '',
  modelNumber: '',
  serialNumber: '',
  productDescription: '',
  accessoriesReceived: '',
  physicalCondition: '',
  warrantyStatus: 'Out of Warranty',
  purchaseDate: '',
};

export function DevicesPage() {
  const { hasPermission } = useAuth();
  const [devices, setDevices] = useState<Device[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [categories, setCategories] = useState<DeviceCategoryOption[]>(DEVICE_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Device | null>(null);
  const [form, setForm] = useState(EMPTY_DEVICE);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Device | null>(null);

  const fetchDevices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/devices', {
        params: { search, category: categoryFilter, page, limit: 20 },
      });
      setDevices(res.data.data);
      setPagination({
        total: res.data.pagination.total,
        totalPages: res.data.pagination.totalPages,
      });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, page]);

  useEffect(() => {
    const t = setTimeout(fetchDevices, 250);
    return () => clearTimeout(t);
  }, [fetchDevices]);

  useEffect(() => {
    api.get('/customers', { params: { limit: 100 } }).then((r) => setCustomers(r.data.data)).catch(() => {});
    api.get('/devices/categories').then((r) => {
      if (Array.isArray(r.data?.data) && r.data.data.length > 0) {
        setCategories(r.data.data);
      }
    }).catch(() => {});
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_DEVICE);
    setFormOpen(true);
  };

  const openEdit = (d: Device) => {
    setEditing(d);
    setForm({
      customerId: String(d.customerId),
      category: d.category,
      brand: d.brand,
      modelNumber: d.modelNumber,
      serialNumber: d.serialNumber || '',
      productDescription: d.productDescription || '',
      accessoriesReceived: d.accessoriesReceived || '',
      physicalCondition: d.physicalCondition || '',
      warrantyStatus: d.warrantyStatus || '',
      purchaseDate: d.purchaseDate ? d.purchaseDate.slice(0, 10) : '',
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, customerId: Number(form.customerId), purchaseDate: form.purchaseDate || null };
      if (editing) {
        await api.put(`/devices/${editing.id}`, payload);
        toast.success('Device updated');
      } else {
        await api.post('/devices', payload);
        toast.success('Device registered');
      }
      setFormOpen(false);
      fetchDevices();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/devices/${deleteTarget.id}`);
      toast.success('Device deleted');
      setDeleteTarget(null);
      fetchDevices();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Device Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track customer hardware across {categories.length} IT & electronics categories
          </p>
        </div>
        {hasPermission('devices.write') && (
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4" /> Add Device
          </Button>
        )}
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4 dark:border-slate-800">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search brand, model, serial number, or customer..."
              className="pl-9"
            />
          </div>
          <Select
            className="w-52"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All {categories.length} Device Categories</option>
            {categories.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>

        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : devices.length === 0 ? (
          <EmptyState
            icon={<Laptop className="w-6 h-6" />}
            title="No devices registered"
            description="Add hardware assets linked to your customers."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Device & Model</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Serial Number</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Warranty</th>
                  <th className="px-4 py-3 text-center">Jobs</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {devices.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {d.brand} {d.modelNumber}
                      </div>
                      {d.productDescription && (
                        <div className="text-[11px] text-slate-500 truncate max-w-xs">{d.productDescription}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="primary">{getCategoryLabel(d.category, categories)}</Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">{d.serialNumber || 'N/A'}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{d.customer?.name}</div>
                      <div className="text-[11px] text-slate-500">{d.customer?.mobile}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{d.warrantyStatus || '-'}</td>
                    <td className="px-4 py-3 text-center">
                      <Badge variant="outline">{d._count?.jobCards ?? 0}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        {hasPermission('devices.write') && (
                          <Button size="xs" variant="ghost" onClick={() => openEdit(d)}>
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                        {hasPermission('devices.delete') && (
                          <Button
                            size="xs"
                            variant="ghost"
                            className="text-red-600"
                            onClick={() => setDeleteTarget(d)}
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
        <Pagination page={page} totalPages={pagination.totalPages} total={pagination.total} onPageChange={setPage} />
      </Card>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Device' : 'Register New Device'}
        size="lg"
      >
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Customer" required>
            <Select
              value={form.customerId}
              onChange={(e) => setForm({ ...form, customerId: e.target.value })}
              required
            >
              <option value="">Select customer...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.mobile})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Device Category" required>
            <DeviceCategorySelect
              value={form.category}
              onChange={(categoryCode) => setForm({ ...form, category: categoryCode })}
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
              value={form.brand}
              onChange={(e) => setForm({ ...form, brand: e.target.value })}
              placeholder="Dell, HP, Apple, Cisco, Hikvision..."
              required
            />
          </FormField>
          <FormField label="Model Number" required>
            <Input
              value={form.modelNumber}
              onChange={(e) => setForm({ ...form, modelNumber: e.target.value })}
              placeholder="Latitude 7430, M404dn..."
              required
            />
          </FormField>
          <FormField label="Serial Number">
            <Input
              value={form.serialNumber}
              onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
            />
          </FormField>
          <FormField label="Warranty Status">
            <Select
              value={form.warrantyStatus}
              onChange={(e) => setForm({ ...form, warrantyStatus: e.target.value })}
            >
              <option value="In Warranty">In Warranty</option>
              <option value="Out of Warranty">Out of Warranty</option>
              <option value="AMC">AMC / Annual Contract</option>
              <option value="Expired">Expired</option>
            </Select>
          </FormField>
          <FormField label="Purchase Date">
            <Input
              type="date"
              value={form.purchaseDate}
              onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
            />
          </FormField>
          <FormField label="Physical Condition">
            <Input
              value={form.physicalCondition}
              onChange={(e) => setForm({ ...form, physicalCondition: e.target.value })}
              placeholder="Scratches, dents, clean..."
            />
          </FormField>
          <FormField label="Accessories Received" className="sm:col-span-2">
            <Input
              value={form.accessoriesReceived}
              onChange={(e) => setForm({ ...form, accessoriesReceived: e.target.value })}
              placeholder="Power adapter, bag, cables, battery..."
            />
          </FormField>
          <FormField label="Product Description / Specs" className="sm:col-span-2">
            <Textarea
              rows={2}
              value={form.productDescription}
              onChange={(e) => setForm({ ...form, productDescription: e.target.value })}
              placeholder="CPU, RAM, Storage, configuration details..."
            />
          </FormField>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? 'Update Device' : 'Register Device'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Device"
        message={`Delete ${deleteTarget?.brand} ${deleteTarget?.modelNumber}? Devices with active job cards cannot be deleted.`}
        confirmText="Delete"
      />
    </div>
  );
}
