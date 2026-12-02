import React, { useState, useEffect } from 'react';
import { Wrench, User, Hash, AlertCircle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { api } from '../../services/api';
import { toast } from 'sonner';
import { Customer, Replacement } from '../../types';

interface CreateReplacementModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedCustomerId?: number | null;
  onSuccess: (replacement: Replacement) => void;
}

export function CreateReplacementModal({
  isOpen,
  onClose,
  preselectedCustomerId,
  onSuccess,
}: CreateReplacementModalProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState<number | ''>(preselectedCustomerId || '');
  const [productName, setProductName] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [oldSerialNo, setOldSerialNo] = useState('');
  const [newSerialNo, setNewSerialNo] = useState('');
  const [reportedIssue, setReportedIssue] = useState('');
  const [warrantyStatus, setWarrantyStatus] = useState('IN_WARRANTY');
  const [expectedDate, setExpectedDate] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [notifyOnWhatsApp, setNotifyOnWhatsApp] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (preselectedCustomerId) {
      setCustomerId(preselectedCustomerId);
    }
    api
      .get('/customers', { params: { limit: 100 } })
      .then((res) => setCustomers(res.data.data || []))
      .catch((err) => toast.error('Failed to load customers: ' + err.message));
  }, [isOpen, preselectedCustomerId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || !productName.trim() || !reportedIssue.trim()) {
      toast.error('Customer, Product Name, and Reported Issue are required.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/replacements', {
        customerId: Number(customerId),
        productName: productName.trim(),
        brand: brand.trim() || null,
        model: model.trim() || null,
        oldSerialNo: oldSerialNo.trim() || null,
        newSerialNo: newSerialNo.trim() || null,
        reportedIssue: reportedIssue.trim(),
        warrantyStatus,
        expectedDate: expectedDate || null,
        customerNotes: customerNotes.trim() || null,
        notifyOnWhatsApp,
      });

      toast.success('Replacement request created successfully!');
      if (notifyOnWhatsApp && res.data?.whatsapp && !res.data.whatsapp.success) {
        toast.warning(
          res.data.whatsapp.error ||
            'WhatsApp notification could not be sent: scan QR code in Settings → WhatsApp.'
        );
      } else if (notifyOnWhatsApp && res.data?.whatsapp?.success) {
        toast.success('WhatsApp notification sent via WhatsApp Web QR Login!');
      }
      onSuccess(res.data.data);
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Create Product Replacement Request" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* Customer Select */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Customer *
          </label>
          <Select
            value={customerId}
            onChange={(e) => setCustomerId(Number(e.target.value))}
            className="h-10 text-xs rounded-xl border-slate-200 dark:border-slate-800"
            required
          >
            <option value="">-- Choose Customer --</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.mobile}) - {c.customerCode}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Product Description / Name *
            </label>
            <Input
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="e.g. Dell Latitude Motherboard"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Brand / Manufacturer
            </label>
            <Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Dell / Apple" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Old / Defective Serial Number
            </label>
            <Input
              value={oldSerialNo}
              onChange={(e) => setOldSerialNo(e.target.value)}
              placeholder="Old Serial No"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              New Replacement Serial Number (if known)
            </label>
            <Input
              value={newSerialNo}
              onChange={(e) => setNewSerialNo(e.target.value)}
              placeholder="New Serial No"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Reported Defect / Issue *
          </label>
          <textarea
            value={reportedIssue}
            onChange={(e) => setReportedIssue(e.target.value)}
            rows={2}
            placeholder="Describe the failure, error code, or defect..."
            className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 focus:ring-2 focus:ring-emerald-500"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Warranty Status
            </label>
            <Select
              value={warrantyStatus}
              onChange={(e) => setWarrantyStatus(e.target.value)}
              className="h-10 text-xs rounded-xl border-slate-200 dark:border-slate-800"
            >
              <option value="IN_WARRANTY">In Warranty (Free Replacement)</option>
              <option value="OUT_OF_WARRANTY">Out of Warranty / Chargeable</option>
              <option value="EXTENDED_WARRANTY">Extended AMC Warranty</option>
            </Select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Expected Ready Date
            </label>
            <Input
              type="date"
              value={expectedDate}
              onChange={(e) => setExpectedDate(e.target.value)}
            />
          </div>
        </div>

        {/* WhatsApp Notification Toggle */}
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between">
          <div className="text-xs text-emerald-900 dark:text-emerald-200 font-medium">
            Send official 'Product Received' WhatsApp notification to customer
          </div>
          <input
            type="checkbox"
            checked={notifyOnWhatsApp}
            onChange={(e) => setNotifyOnWhatsApp(e.target.checked)}
            className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <Button size="sm" variant="outline" type="button" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button size="sm" type="submit" loading={loading} className="bg-emerald-600 hover:bg-emerald-700 text-white">
            <Wrench className="w-4 h-4 mr-1.5" /> Create Replacement Ticket
          </Button>
        </div>
      </form>
    </Modal>
  );
}
