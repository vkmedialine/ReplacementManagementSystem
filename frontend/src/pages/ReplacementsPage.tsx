import React, { useState, useEffect, useCallback } from 'react';
import {
  Wrench,
  Search,
  Plus,
  Filter,
  MessageSquare,
  CheckCircle2,
  Clock,
  Printer,
  FileText,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  Tag,
  Calendar,
} from 'lucide-react';
import { api } from '../services/api';
import { toast } from 'sonner';
import { Replacement, ReplacementStatus, REPLACEMENT_STATUSES } from '../types';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { CreateReplacementModal } from '../components/replacement/CreateReplacementModal';
import { Modal } from '../components/ui/Modal';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';

export function ReplacementsPage() {
  const [replacements, setReplacements] = useState<Replacement[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Status Update Modal
  const [selectedReplacement, setSelectedReplacement] = useState<Replacement | null>(null);
  const [updateStatusModalOpen, setUpdateStatusModalOpen] = useState(false);
  const [newStatus, setNewStatus] = useState<ReplacementStatus>('UNDER_PROCESS');
  const [newSerialNo, setNewSerialNo] = useState('');
  const [diagnosisRemarks, setDiagnosisRemarks] = useState('');
  const [notifyOnWhatsApp, setNotifyOnWhatsApp] = useState(true);
  const [updating, setUpdating] = useState(false);

  // Print Receipt Modal
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printReplacement, setPrintReplacement] = useState<Replacement | null>(null);

  const navigate = useNavigate();

  const loadReplacements = useCallback(() => {
    setLoading(true);
    api
      .get('/replacements', {
        params: {
          search: search || undefined,
          status: statusFilter || undefined,
        },
      })
      .then((res) => setReplacements(res.data.data || []))
      .catch((err) => toast.error('Failed to load replacements: ' + err.message))
      .finally(() => setLoading(false));
  }, [search, statusFilter]);

  useEffect(() => {
    loadReplacements();
  }, [loadReplacements]);

  const handleOpenStatusModal = (rep: Replacement) => {
    setSelectedReplacement(rep);
    setNewStatus(rep.status);
    setNewSerialNo(rep.newSerialNo || '');
    setDiagnosisRemarks(rep.diagnosisRemarks || '');
    setNotifyOnWhatsApp(true);
    setUpdateStatusModalOpen(true);
  };

  const handleSaveStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReplacement) return;
    setUpdating(true);
    try {
      const res = await api.put(`/replacements/${selectedReplacement.id}`, {
        status: newStatus,
        newSerialNo: newSerialNo.trim() || null,
        diagnosisRemarks: diagnosisRemarks.trim() || null,
        notifyOnWhatsApp,
      });

      const wa = res.data?.whatsapp;
      if (notifyOnWhatsApp && wa && !wa.success) {
        toast.success(`Replacement status updated to ${newStatus.replace(/_/g, ' ')}`);
        toast.warning(
          wa.error || 'WhatsApp notification not sent: link WhatsApp QR in Settings → WhatsApp.'
        );
      } else {
        toast.success(
          `Replacement status updated to ${newStatus.replace(/_/g, ' ')}!${
            notifyOnWhatsApp ? ' Customer notified via WhatsApp.' : ''
          }`
        );
      }
      setUpdateStatusModalOpen(false);
      loadReplacements();
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message);
    } finally {
      setUpdating(false);
    }
  };

  const handleOpenPrintReceipt = (rep: Replacement) => {
    setPrintReplacement(rep);
    setPrintModalOpen(true);
  };

  const handleGoToChat = (rep: Replacement) => {
    const phone = rep.customer?.whatsappNumber || rep.customer?.mobile || '';
    const params = new URLSearchParams();
    if (phone) params.set('phone', phone);
    if (rep.customer?.name) params.set('name', rep.customer.name);
    if (rep.ticketNumber) params.set('ticket', rep.ticketNumber);
    navigate(`/whatsapp?${params.toString()}`);
  };

  // Stats calculation
  const totalCount = replacements.length;
  const inProcessCount = replacements.filter((r) =>
    ['RECEIVED', 'UNDER_INSPECTION', 'UNDER_PROCESS', 'WAITING_FOR_PARTS'].includes(r.status)
  ).length;
  const readyCount = replacements.filter((r) => r.status === 'READY_FOR_COLLECTION').length;
  const completedCount = replacements.filter((r) => ['COMPLETED', 'DELIVERED'].includes(r.status)).length;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-purple-600 text-white shadow-sm">
              <Wrench className="w-5 h-5" />
            </div>
            Replacement Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            VK MEDIALINE warranty claims, replacement tracking, serial verification & automated WhatsApp updates.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            size="sm"
            onClick={() => setShowCreateModal(true)}
            className="bg-purple-600 hover:bg-purple-700 text-white"
          >
            <Plus className="w-4 h-4 mr-1.5" /> New Replacement Request
          </Button>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="text-xs font-semibold text-slate-400">Total Replacement Tickets</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{totalCount}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="text-xs font-semibold text-amber-500">Under Process / Bench</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">{inProcessCount}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="text-xs font-semibold text-emerald-500">Ready for Collection</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{readyCount}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="text-xs font-semibold text-blue-500">Completed & Delivered</div>
          <div className="text-2xl font-bold text-blue-600 mt-1">{completedCount}</div>
        </div>
      </div>

      {/* Search and Filters Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticket number, customer name, mobile, old serial, new serial..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-900"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-44 h-9 text-xs rounded-xl border-slate-200 dark:border-slate-800"
          >
            <option value="">All Statuses</option>
            {REPLACEMENT_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="ghost" onClick={loadReplacements} loading={loading}>
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Replacements Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/50 text-slate-500 font-semibold text-[11px]">
                <th className="py-3 px-4">Ticket No</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Product Details</th>
                <th className="py-3 px-4">Serial Numbers</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Received Date</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {replacements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    No replacement tickets found matching your query.
                  </td>
                </tr>
              ) : (
                replacements.map((rep) => {
                  const statusObj = REPLACEMENT_STATUSES.find((s) => s.value === rep.status);
                  return (
                    <tr
                      key={rep.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-purple-700 dark:text-purple-300">
                          {rep.ticketNumber}
                        </span>
                        {rep.warrantyStatus && (
                          <div className="text-[10px] text-slate-400">
                            {rep.warrantyStatus === 'IN_WARRANTY' ? 'In Warranty' : 'Out of Warranty'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">
                          {rep.customer?.name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {rep.customer?.mobile}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {rep.productName}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {rep.brand} {rep.model ? `• ${rep.model}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">
                        <div>
                          <span className="text-slate-400">Old:</span> {rep.oldSerialNo || 'N/A'}
                        </div>
                        <div>
                          <span className="text-slate-400">New:</span>{' '}
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            {rep.newSerialNo || 'Pending'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            statusObj?.color || 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {statusObj?.label || rep.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 text-[11px]">
                        {dayjs(rep.receivedDate).format('DD-MM-YYYY')}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenStatusModal(rep)}
                            title="Update Status & Notify on WhatsApp"
                            className="h-7 text-xs px-2"
                          >
                            Update Status
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleOpenPrintReceipt(rep)}
                            title="Print Replacement Receipt"
                            className="h-7 px-2 text-slate-500 hover:text-slate-900"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleGoToChat(rep)}
                            title="Open WhatsApp Chat"
                            className="h-7 px-2 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Status Update Modal */}
      {selectedReplacement && (
        <Modal
          isOpen={updateStatusModalOpen}
          onClose={() => setUpdateStatusModalOpen(false)}
          title={`Update Status: ${selectedReplacement.ticketNumber}`}
          size="md"
        >
          <form onSubmit={handleSaveStatusUpdate} className="space-y-4 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Replacement Status *
              </label>
              <Select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as ReplacementStatus)}
                className="h-10 text-xs rounded-xl border-slate-200 dark:border-slate-800 font-semibold"
              >
                {REPLACEMENT_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                New Replacement Serial Number
              </label>
              <Input
                value={newSerialNo}
                onChange={(e) => setNewSerialNo(e.target.value)}
                placeholder="e.g. DL-MB-99314B"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Diagnosis / Bench Remarks
              </label>
              <textarea
                value={diagnosisRemarks}
                onChange={(e) => setDiagnosisRemarks(e.target.value)}
                rows={2}
                placeholder="Add technician remarks or testing notes..."
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5"
              />
            </div>

            {/* Automated WhatsApp Notification Checkbox */}
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between">
              <div className="text-xs text-emerald-900 dark:text-emerald-200 font-medium flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-600" />
                <span>Send automated WhatsApp notification to customer for this status</span>
              </div>
              <input
                type="checkbox"
                checked={notifyOnWhatsApp}
                onChange={(e) => setNotifyOnWhatsApp(e.target.checked)}
                className="h-4 w-4 rounded text-emerald-600"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button
                size="sm"
                variant="outline"
                type="button"
                onClick={() => setUpdateStatusModalOpen(false)}
                disabled={updating}
              >
                Cancel
              </Button>
              <Button size="sm" type="submit" loading={updating} className="bg-purple-600 hover:bg-purple-700 text-white">
                Save & Update
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Print Receipt Modal */}
      {printReplacement && (
        <Modal
          isOpen={printModalOpen}
          onClose={() => setPrintModalOpen(false)}
          title={`Replacement Receipt: ${printReplacement.ticketNumber}`}
          size="lg"
        >
          <div className="space-y-4">
            {/* Printable Receipt Card */}
            <div
              id="printable-receipt"
              className="p-6 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white text-slate-900 space-y-4 font-sans text-xs"
            >
              <div className="flex items-start justify-between border-b pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 tracking-tight">VK MEDIALINE</h2>
                  <div className="text-slate-500 text-[11px]">IT Replacement Management & Service Desk</div>
                  <div className="text-slate-500 text-[11px]">12/4, Commercial Centre, Nehru Place, New Delhi - 110019</div>
                  <div className="text-slate-500 text-[11px]">Phone: +91 9876543210 • Email: support@vkmedialine.in</div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-bold text-sm text-purple-700">
                    {printReplacement.ticketNumber}
                  </div>
                  <div className="text-slate-400 text-[11px]">
                    Date: {dayjs(printReplacement.receivedDate).format('DD-MM-YYYY')}
                  </div>
                  <Badge variant="neutral" size="sm">
                    {printReplacement.status.replace(/_/g, ' ')}
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="font-bold text-slate-400 uppercase text-[10px] mb-1">Customer Details</div>
                  <div className="font-semibold text-slate-800">{printReplacement.customer?.name}</div>
                  <div>Mobile: {printReplacement.customer?.mobile}</div>
                  <div>Code: {printReplacement.customer?.customerCode}</div>
                </div>
                <div>
                  <div className="font-bold text-slate-400 uppercase text-[10px] mb-1">Product Details</div>
                  <div className="font-semibold text-slate-800">{printReplacement.productName}</div>
                  <div>Brand: {printReplacement.brand || 'N/A'} {printReplacement.model ? `• ${printReplacement.model}` : ''}</div>
                  <div>Warranty: {printReplacement.warrantyStatus === 'IN_WARRANTY' ? 'In Warranty' : 'Out of Warranty'}</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-xs">
                <div>Old Serial Number: <strong className="font-mono">{printReplacement.oldSerialNo || 'N/A'}</strong></div>
                <div>New Replacement Serial Number: <strong className="font-mono text-emerald-700">{printReplacement.newSerialNo || 'Under Assignment'}</strong></div>
                <div>Reported Issue: <span>{printReplacement.reportedIssue}</span></div>
              </div>

              <div className="border-t pt-3 text-[10px] text-slate-400 leading-relaxed">
                Terms: 1. Please present this replacement receipt at the time of product handover. 2. Products not collected within 30 days are subject to company storage policies.
              </div>
            </div>

            <div className="flex justify-end gap-2 no-print">
              <Button size="sm" variant="outline" onClick={() => setPrintModalOpen(false)}>
                Close
              </Button>
              <Button size="sm" onClick={() => window.print()} className="bg-purple-600 hover:bg-purple-700 text-white">
                <Printer className="w-4 h-4 mr-1.5" /> Print Receipt
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Create Replacement Modal */}
      <CreateReplacementModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSuccess={() => loadReplacements()}
      />
    </div>
  );
}
