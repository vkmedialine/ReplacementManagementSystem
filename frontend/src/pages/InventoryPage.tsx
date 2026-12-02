import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Edit2, History, Package } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Select, FormField } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Badge } from '../components/ui/Badge';
import { TableSkeleton, EmptyState } from '../components/ui/Feedback';
import type { InventoryItem } from '../types';
import { formatCurrency, formatDateTime, getApiErrorMessage } from '../utils/format';

const EMPTY_PART = {
  productCode: '',
  productName: '',
  category: 'Storage',
  brand: '',
  purchasePrice: '0',
  sellingPrice: '0',
  gstRate: '18',
  currentStock: '0',
  minStock: '5',
  supplier: '',
  stockLocation: '',
  unit: 'PCS',
};

export function InventoryPage() {
  const { hasPermission } = useAuth();
  const [searchParams] = useSearchParams();

  const [tab, setTab] = useState<'stock' | 'history'>('stock');
  const [items, setItems] = useState<InventoryItem[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [transactions, setTransactions] = useState<any[]>([]);
  const [summary, setSummary] = useState({ totalItems: 0, lowStockCount: 0, totalValuation: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(searchParams.get('lowStock') === '1');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState(EMPTY_PART);
  const [saving, setSaving] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState<InventoryItem | null>(null);
  const [adjustType, setAdjustType] = useState<'STOCK_IN' | 'STOCK_OUT'>('STOCK_IN');
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustRef, setAdjustRef] = useState('');
  const [adjustRemarks, setAdjustRemarks] = useState('');

  const fetchInventory = useCallback(async () => {
    setLoading(true);
    try {
      const [invRes, txRes] = await Promise.all([
        api.get('/inventory', { params: { search, lowStockOnly } }),
        api.get('/inventory/transactions', { params: { limit: 60 } }),
      ]);
      setItems(invRes.data.data);
      setSummary(invRes.data.summary);
      setTransactions(txRes.data.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, lowStockOnly]);

  useEffect(() => {
    const t = setTimeout(fetchInventory, 250);
    return () => clearTimeout(t);
  }, [fetchInventory]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_PART);
    setFormOpen(true);
  };

  const openEdit = (i: InventoryItem) => {
    setEditing(i);
    setForm({
      productCode: i.productCode,
      productName: i.productName,
      category: i.category,
      brand: i.brand || '',
      purchasePrice: String(i.purchasePrice),
      sellingPrice: String(i.sellingPrice),
      gstRate: String(i.gstRate),
      currentStock: String(i.currentStock),
      minStock: String(i.minStock),
      supplier: i.supplier || '',
      stockLocation: i.stockLocation || '',
      unit: i.unit || 'PCS',
    });
    setFormOpen(true);
  };

  const handleSavePart = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        purchasePrice: Number(form.purchasePrice),
        sellingPrice: Number(form.sellingPrice),
        gstRate: Number(form.gstRate),
        currentStock: Number(form.currentStock),
        minStock: Number(form.minStock),
      };
      if (editing) {
        await api.put(`/inventory/${editing.id}`, payload);
        toast.success('Spare part updated');
      } else {
        await api.post('/inventory', payload);
        toast.success('Spare part added to inventory');
      }
      setFormOpen(false);
      fetchInventory();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setSaving(true);
    try {
      await api.post(`/inventory/${adjustTarget.id}/adjust`, {
        type: adjustType,
        quantity: Number(adjustQty),
        referenceNo: adjustRef || null,
        remarks: adjustRemarks || null,
      });
      toast.success(`Stock ${adjustType === 'STOCK_IN' ? 'added' : 'deducted'} successfully`);
      setAdjustTarget(null);
      setAdjustQty('1');
      setAdjustRef('');
      setAdjustRemarks('');
      fetchInventory();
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
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Inventory & Spare Parts</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage parts catalog, Stock In/Out, low-stock alerts, and automated job usage deductions
          </p>
        </div>
        {hasPermission('inventory.write') && (
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4" /> Add Spare Part
          </Button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500">Total Active SKUs</div>
          <div className="text-xl font-bold mt-1">{summary.totalItems}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Low Stock Alerts</div>
          <div className="text-xl font-bold text-amber-600 mt-1 flex items-center gap-2">
            {summary.lowStockCount}
            {summary.lowStockCount > 0 && <AlertTriangle className="w-4 h-4" />}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Inventory Cost Valuation</div>
          <div className="text-xl font-bold text-blue-600 mt-1">{formatCurrency(summary.totalValuation)}</div>
        </Card>
      </div>

      <div className="flex gap-2">
        <Button size="sm" variant={tab === 'stock' ? 'primary' : 'outline'} onClick={() => setTab('stock')}>
          <Package className="w-4 h-4" /> Spare Parts Stock
        </Button>
        <Button size="sm" variant={tab === 'history' ? 'primary' : 'outline'} onClick={() => setTab('history')}>
          <History className="w-4 h-4" /> Inventory Transactions ({transactions.length})
        </Button>
      </div>

      {tab === 'stock' ? (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 dark:border-slate-800">
            <div className="relative flex-1 min-w-[230px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search part code, name, brand, supplier, rack..."
                className="pl-9"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
              />
              Show Low Stock Only
            </label>
          </div>

          {loading ? (
            <TableSkeleton rows={6} cols={7} />
          ) : items.length === 0 ? (
            <EmptyState title="No spare parts found" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-4 py-3">Code & Product Name</th>
                    <th className="px-4 py-3">Category / Brand</th>
                    <th className="px-4 py-3">Supplier / Rack</th>
                    <th className="px-4 py-3 text-right">Purchase / Selling</th>
                    <th className="px-4 py-3 text-center">Stock</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {items.map((item) => {
                    const isLow = item.currentStock <= item.minStock;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">{item.productName}</div>
                          <div className="text-[11px] font-mono text-slate-500">{item.productCode}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div>{item.category}</div>
                          <div className="text-[11px] text-slate-500">{item.brand || '-'}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div>{item.supplier || '-'}</div>
                          <div className="text-[11px] text-slate-500">{item.stockLocation || '-'}</div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="font-semibold">{formatCurrency(item.sellingPrice)}</div>
                          <div className="text-[11px] text-slate-500">
                            Cost {formatCurrency(item.purchasePrice)} · GST {item.gstRate}%
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <Badge variant={isLow ? 'danger' : 'success'}>
                            {item.currentStock} {item.unit} {isLow ? '(Low)' : ''}
                          </Badge>
                          <div className="text-[10px] text-slate-400 mt-0.5">Min: {item.minStock}</div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {hasPermission('inventory.write') && (
                            <div className="inline-flex gap-1">
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => {
                                  setAdjustTarget(item);
                                  setAdjustType('STOCK_IN');
                                }}
                                title="Stock In"
                              >
                                <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-600" /> In
                              </Button>
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => {
                                  setAdjustTarget(item);
                                  setAdjustType('STOCK_OUT');
                                }}
                                title="Stock Out"
                              >
                                <ArrowUpFromLine className="w-3.5 h-3.5 text-orange-600" /> Out
                              </Button>
                              <Button size="xs" variant="ghost" onClick={() => openEdit(item)}>
                                <Edit2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/50">
                <tr>
                  <th className="px-4 py-3">Date & Time</th>
                  <th className="px-4 py-3">Spare Part</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-center">Qty</th>
                  <th className="px-4 py-3 text-center">Stock Change</th>
                  <th className="px-4 py-3">Reference / Remarks</th>
                  <th className="px-4 py-3">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {transactions.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3 text-slate-500">{formatDateTime(t.createdAt)}</td>
                    <td className="px-4 py-3 font-medium">
                      {t.inventory?.productName}{' '}
                      <span className="text-[10px] font-mono text-slate-400">({t.inventory?.productCode})</span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          t.type === 'STOCK_IN' || t.type === 'JOB_RETURN' ? 'success' : 'warning'
                        }
                      >
                        {t.type.replace(/_/g, ' ')}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold">{t.quantity}</td>
                    <td className="px-4 py-3 text-center font-mono text-[11px]">
                      {t.previousStock} → <strong>{t.newStock}</strong>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {t.jobCard?.jobNumber || t.referenceNo || ''} {t.remarks || ''}
                    </td>
                    <td className="px-4 py-3 text-slate-500">{t.createdBy?.fullName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add / Edit Spare Part Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Spare Part — ${editing.productCode}` : 'Add New Spare Part'}
        size="lg"
      >
        <form onSubmit={handleSavePart} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Product Code" required>
            <Input
              value={form.productCode}
              onChange={(e) => setForm({ ...form, productCode: e.target.value.toUpperCase() })}
              placeholder="e.g. SP-SSD-1TB"
              required
            />
          </FormField>
          <FormField label="Product Name" required>
            <Input
              value={form.productName}
              onChange={(e) => setForm({ ...form, productName: e.target.value })}
              placeholder="1TB NVMe SSD"
              required
            />
          </FormField>
          <FormField label="Category" required>
            <Input
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="Storage, Memory, Display, Battery, Printer Parts..."
              required
            />
          </FormField>
          <FormField label="Brand">
            <Input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
          </FormField>
          <FormField label="Purchase Price (₹)">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={form.purchasePrice}
              onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
            />
          </FormField>
          <FormField label="Selling Price (₹)">
            <Input
              type="number"
              min="0"
              step="0.01"
              value={form.sellingPrice}
              onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
            />
          </FormField>
          <FormField label="GST Rate (%)">
            <Input
              type="number"
              min="0"
              max="50"
              value={form.gstRate}
              onChange={(e) => setForm({ ...form, gstRate: e.target.value })}
            />
          </FormField>
          {!editing && (
            <FormField label="Opening Stock">
              <Input
                type="number"
                min="0"
                value={form.currentStock}
                onChange={(e) => setForm({ ...form, currentStock: e.target.value })}
              />
            </FormField>
          )}
          <FormField label="Minimum Stock Alert Threshold">
            <Input
              type="number"
              min="0"
              value={form.minStock}
              onChange={(e) => setForm({ ...form, minStock: e.target.value })}
            />
          </FormField>
          <FormField label="Supplier">
            <Input value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} />
          </FormField>
          <FormField label="Stock Location / Rack">
            <Input
              value={form.stockLocation}
              onChange={(e) => setForm({ ...form, stockLocation: e.target.value })}
              placeholder="Rack A1, Bin 3"
            />
          </FormField>
          <FormField label="Unit">
            <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          </FormField>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>{editing ? 'Update Part' : 'Add Part'}</Button>
          </div>
        </form>
      </Modal>

      {/* Stock In / Stock Out Modal */}
      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`${adjustType === 'STOCK_IN' ? 'Stock In' : 'Stock Out'} — ${adjustTarget?.productName || ''}`}
        subtitle={`Current available stock: ${adjustTarget?.currentStock} ${adjustTarget?.unit || ''}`}
        size="sm"
      >
        <form onSubmit={handleAdjustStock} className="space-y-4">
          <FormField label="Transaction Type">
            <Select
              value={adjustType}
              onChange={(e) => setAdjustType(e.target.value as 'STOCK_IN' | 'STOCK_OUT')}
            >
              <option value="STOCK_IN">Stock In (Purchase / Restock)</option>
              <option value="STOCK_OUT">Stock Out (Consumption / Damage)</option>
            </Select>
          </FormField>
          <FormField label="Quantity" required>
            <Input
              type="number"
              min="1"
              value={adjustQty}
              onChange={(e) => setAdjustQty(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Invoice / Reference No">
            <Input value={adjustRef} onChange={(e) => setAdjustRef(e.target.value)} placeholder="PO / Bill No" />
          </FormField>
          <FormField label="Remarks">
            <Input value={adjustRemarks} onChange={(e) => setAdjustRemarks(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAdjustTarget(null)}>Cancel</Button>
            <Button type="submit" variant={adjustType === 'STOCK_IN' ? 'success' : 'danger'} loading={saving}>
              Update Stock
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
