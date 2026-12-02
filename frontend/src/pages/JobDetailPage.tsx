import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Printer,
  MessageCircle,
  Lock,
  Eye,
  Plus,
  Trash2,
  Upload,
  FileText,
  CreditCard,
  Clock,
  Wrench,
  UserCheck,
  Send,
  ExternalLink,
  Save,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Select, Textarea, FormField } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { StatusBadge, Badge } from '../components/ui/Badge';
import { JobCardPrintModal } from '../components/print/JobCardPrintModal';
import { ReceiptPrintModal } from '../components/print/ReceiptPrintModal';
import {
  JOB_STATUSES,
  PAYMENT_MODES,
  type GstType,
  type InventoryItem,
  type JobStatus,
  type Technician,
} from '../types';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  getApiErrorMessage,
  getCategoryLabel,
  getStatusLabel,
} from '../utils/format';
import { handleWhatsappDispatchResult, type WhatsappDeliveryMode } from '../utils/whatsapp';

export function JobDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { company, hasPermission } = useAuth();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [job, setJob] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);

  // Modals
  const [printJobOpen, setPrintJobOpen] = useState(false);
  const [printReceiptId, setPrintReceiptId] = useState<number | null>(null);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [diagModalOpen, setDiagModalOpen] = useState(false);
  const [partModalOpen, setPartModalOpen] = useState(false);
  const [payModalOpen, setPayModalOpen] = useState(false);

  // Device password reveal
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);

  // Status update form
  const [newStatus, setNewStatus] = useState<JobStatus>('UNDER_INSPECTION');
  const [statusRemarks, setStatusRemarks] = useState('');
  const [statusCustomerVisible, setStatusCustomerVisible] = useState(true);
  const [statusSendWa, setStatusSendWa] = useState(true);
  const [waMode, setWaMode] = useState<WhatsappDeliveryMode>(
    company?.whatsappDeliveryMode || 'WHATSAPP_WEB'
  );

  // Billing / Repair Summary editable state
  const [billingForm, setBillingForm] = useState({
    technicianId: '',
    estimatedCharges: '0',
    labourCharges: '0',
    gstType: 'CGST_SGST' as GstType,
    gstRate: '18',
    expectedDeliveryDate: '',
    repairSummary: '',
    internalNotes: '',
    customerRemarks: '',
  });
  const [savingBilling, setSavingBilling] = useState(false);

  // Diagnosis form
  const [diagForm, setDiagForm] = useState({
    diagnosisTitle: '',
    findings: '',
    recommendedSolution: '',
    estimatedCost: '0',
    isCustomerVisible: true,
  });

  // Add part form
  const [partForm, setPartForm] = useState({
    inventoryId: '',
    partName: '',
    partCode: '',
    quantity: '1',
    unitPrice: '0',
    gstRate: '18',
  });

  // Receive Payment form
  const [payForm, setPayForm] = useState({
    amount: '',
    paymentType: 'PARTIAL',
    paymentMode: 'UPI',
    transactionRef: '',
    remarks: '',
  });

  const [uploading, setUploading] = useState(false);
  const [attachCategory, setAttachCategory] = useState('DEVICE_IMAGE');

  const fetchJob = useCallback(async () => {
    try {
      const res = await api.get(`/jobs/${id}`);
      const j = res.data.data;
      setJob(j);
      setNewStatus(j.status);
      setBillingForm({
        technicianId: j.technicianId ? String(j.technicianId) : '',
        estimatedCharges: String(j.estimatedCharges ?? 0),
        labourCharges: String(j.labourCharges ?? 0),
        gstType: j.gstType || 'CGST_SGST',
        gstRate: String(j.gstRate ?? 18),
        expectedDeliveryDate: j.expectedDeliveryDate ? j.expectedDeliveryDate.slice(0, 10) : '',
        repairSummary: j.repairSummary || '',
        internalNotes: j.internalNotes || '',
        customerRemarks: j.customerRemarks || '',
      });
      setPayForm((p) => ({
        ...p,
        amount: Number(j.pendingAmount) > 0 ? String(j.pendingAmount) : '',
        paymentType: Number(j.pendingAmount) > 0 ? 'FINAL' : 'PARTIAL',
      }));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to load job card'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchJob();
    Promise.all([api.get('/technicians'), api.get('/inventory')])
      .then(([tRes, iRes]) => {
        setTechnicians(tRes.data.data);
        setInventory(iRes.data.data);
      })
      .catch(() => {});
  }, [fetchJob]);

  const handleRevealPassword = async () => {
    try {
      const res = await api.get(`/jobs/${id}/password`);
      setRevealedPassword(res.data.data.password || '(None saved)');
      toast.info('Device password decrypted (access logged in audit trail)');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.patch(`/jobs/${id}/status`, {
        status: newStatus,
        remarks: statusRemarks,
        isCustomerVisible: statusCustomerVisible,
        sendWhatsapp: statusSendWa,
        whatsappMode: waMode,
      });
      toast.success(`Job status updated to ${getStatusLabel(newStatus)}`);
      handleWhatsappDispatchResult(res.data.whatsapp, waMode);
      setStatusRemarks('');
      setStatusModalOpen(false);
      fetchJob();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleSaveBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBilling(true);
    try {
      await api.put(`/jobs/${id}`, {
        technicianId: billingForm.technicianId ? Number(billingForm.technicianId) : null,
        estimatedCharges: Number(billingForm.estimatedCharges || 0),
        labourCharges: Number(billingForm.labourCharges || 0),
        gstType: billingForm.gstType,
        gstRate: Number(billingForm.gstRate || 0),
        expectedDeliveryDate: billingForm.expectedDeliveryDate || null,
        repairSummary: billingForm.repairSummary || null,
        internalNotes: billingForm.internalNotes || null,
        customerRemarks: billingForm.customerRemarks || null,
      });
      toast.success('Job charges, assignment, and notes updated');
      fetchJob();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSavingBilling(false);
    }
  };

  const handleAddDiagnosis = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post(`/jobs/${id}/diagnosis`, {
        ...diagForm,
        estimatedCost: Number(diagForm.estimatedCost || 0),
      });
      toast.success('Diagnosis added');
      setDiagForm({
        diagnosisTitle: '',
        findings: '',
        recommendedSolution: '',
        estimatedCost: '0',
        isCustomerVisible: true,
      });
      setDiagModalOpen(false);
      fetchJob();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleAddPart = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post(`/jobs/${id}/parts`, {
        inventoryId: partForm.inventoryId ? Number(partForm.inventoryId) : null,
        partName: partForm.partName || undefined,
        partCode: partForm.partCode || null,
        quantity: Number(partForm.quantity || 1),
        unitPrice: Number(partForm.unitPrice || 0),
        gstRate: Number(partForm.gstRate || 18),
      });
      toast.success('Spare part added & inventory stock deducted');
      setPartForm({ inventoryId: '', partName: '', partCode: '', quantity: '1', unitPrice: '0', gstRate: '18' });
      setPartModalOpen(false);
      fetchJob();
      api.get('/inventory').then((r) => setInventory(r.data.data)).catch(() => {});
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleRemovePart = async (partId: number) => {
    try {
      await api.delete(`/jobs/${id}/parts/${partId}`);
      toast.success('Spare part removed & stock restored');
      fetchJob();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleReceivePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post('/payments', {
        jobCardId: Number(id),
        amount: Number(payForm.amount),
        paymentType: payForm.paymentType,
        paymentMode: payForm.paymentMode,
        transactionRef: payForm.transactionRef || null,
        remarks: payForm.remarks || null,
      });
      const rec = res.data.data.receipt;
      toast.success(`Payment recorded! Receipt ${rec.receiptNumber} generated.`);
      setPayModalOpen(false);
      fetchJob();
      setPrintReceiptId(rec.id);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', attachCategory);
    setUploading(true);
    try {
      await api.post(`/jobs/${id}/attachments`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('Attachment uploaded');
      fetchJob();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleWhatsappQuick = async (
    actionType: 'STATUS_UPDATE' | 'PAYMENT_REMINDER' | 'TRACKING_LINK',
    modeOverride?: WhatsappDeliveryMode
  ) => {
    const chosenMode = modeOverride || waMode;
    try {
      const res = await api.post('/whatsapp/job-action', {
        jobCardId: Number(id),
        actionType,
        preferredMode: chosenMode,
      });
      handleWhatsappDispatchResult(res.data.data, chosenMode);
      fetchJob();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  if (loading) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading job card details...</div>;
  }

  if (!job) {
    return (
      <div className="p-10 text-center space-y-3">
        <p className="text-sm text-slate-500">Job card not found.</p>
        <Button variant="outline" onClick={() => navigate('/jobs')}>
          Back to Jobs
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Button size="sm" variant="outline" onClick={() => navigate('/jobs')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">{job.jobNumber}</h1>
              <StatusBadge status={job.status} />
              <Badge variant={job.priority === 'URGENT' || job.priority === 'HIGH' ? 'danger' : 'outline'}>
                {job.priority} Priority
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Registered {formatDateTime(job.registrationDate)} · By {job.createdBy?.fullName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasPermission('jobs.update_status') && (
            <Button size="sm" onClick={() => setStatusModalOpen(true)}>
              <Wrench className="w-4 h-4" /> Update Status
            </Button>
          )}
          {hasPermission('payments.write') && (
            <Button size="sm" variant="success" onClick={() => setPayModalOpen(true)}>
              <CreditCard className="w-4 h-4" /> Receive Payment
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setPrintJobOpen(true)}>
            <Printer className="w-4 h-4" /> Print Job Card
          </Button>
          {hasPermission('whatsapp.send') && (
            <Button size="sm" variant="whatsapp" onClick={() => handleWhatsappQuick('STATUS_UPDATE')}>
              <MessageCircle className="w-4 h-4" /> Send WhatsApp
            </Button>
          )}
        </div>
      </div>

      {/* Main 3-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns */}
        <div className="lg:col-span-2 space-y-6">
          {/* Customer & Device Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader title="Customer Details" subtitle={job.customer?.customerCode} />
              <CardContent className="space-y-1.5 text-xs">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{job.customer?.name}</div>
                <div>Mobile: <strong>{job.customer?.mobile}</strong></div>
                {job.customer?.whatsappNumber && <div>WhatsApp: {job.customer.whatsappNumber}</div>}
                {job.customer?.companyName && <div>Company: {job.customer.companyName}</div>}
                {job.customer?.gstNumber && <div>GSTIN: <span className="font-mono">{job.customer.gstNumber}</span></div>}
                {job.customer?.address && (
                  <div className="text-slate-500">
                    {job.customer.address}, {job.customer.city}, {job.customer.state}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Device Information" subtitle={getCategoryLabel(job.device?.category)} />
              <CardContent className="space-y-1.5 text-xs">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {job.device?.brand} {job.device?.modelNumber}
                </div>
                <div>Serial No: <span className="font-mono font-medium">{job.device?.serialNumber || 'N/A'}</span></div>
                <div>Condition: {job.physicalCondition || 'Good'}</div>
                <div>Accessories: {job.accessoriesReceived || 'None'}</div>
                <div>Warranty: {job.warrantyStatus || job.device?.warrantyStatus || 'N/A'}</div>
                {job.hasDevicePassword && hasPermission('jobs.view_password') && (
                  <div className="pt-2">
                    {revealedPassword ? (
                      <div className="inline-flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-amber-900 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-200">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Password: <strong className="font-mono">{revealedPassword}</strong></span>
                      </div>
                    ) : (
                      <Button size="xs" variant="outline" onClick={handleRevealPassword}>
                        <Eye className="w-3.5 h-3.5" /> Reveal Encrypted Device Password
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Reported Problem & Initial Inspection */}
          <Card>
            <CardHeader title="Reported Problem & Intake Notes" />
            <CardContent className="space-y-3 text-xs">
              <div>
                <div className="text-[11px] font-semibold uppercase text-slate-500">Reported Problem</div>
                <p className="mt-1 text-sm text-slate-900 dark:text-slate-100">{job.reportedProblem}</p>
              </div>
              {job.initialInspection && (
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Initial Inspection</div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">{job.initialInspection}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Diagnosis & Technical Findings */}
          <Card>
            <CardHeader
              title="Technical Diagnosis & Inspection Log"
              subtitle="Customer-visible diagnoses appear in the public tracking portal"
              action={
                hasPermission('jobs.update_status') && (
                  <Button size="xs" onClick={() => setDiagModalOpen(true)}>
                    <Plus className="w-3.5 h-3.5" /> Add Diagnosis
                  </Button>
                )
              }
            />
            <CardContent>
              {(job.diagnoses || []).length === 0 ? (
                <p className="text-xs text-slate-500">No diagnosis entries yet.</p>
              ) : (
                <div className="space-y-3">
                  {job.diagnoses.map((d: any) => (
                    <div
                      key={d.id}
                      className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                            {d.diagnosisTitle}
                            <Badge variant={d.isCustomerVisible ? 'success' : 'default'}>
                              {d.isCustomerVisible ? 'Customer Visible' : 'Internal Only'}
                            </Badge>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatDateTime(d.createdAt)} · {d.technician?.name || d.createdBy?.fullName}
                          </div>
                        </div>
                        {Number(d.estimatedCost) > 0 && (
                          <span className="font-semibold text-blue-600">
                            Est. {formatCurrency(d.estimatedCost)}
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-slate-700 dark:text-slate-300">{d.findings}</p>
                      {d.recommendedSolution && (
                        <p className="mt-1 text-slate-500">
                          <strong>Solution:</strong> {d.recommendedSolution}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Spare Parts Used */}
          <Card>
            <CardHeader
              title="Spare Parts & Components Used"
              subtitle="Linked inventory parts are automatically deducted from stock"
              action={
                hasPermission('jobs.update_status') && (
                  <Button size="xs" onClick={() => setPartModalOpen(true)}>
                    <Plus className="w-3.5 h-3.5" /> Add Spare Part
                  </Button>
                )
              }
            />
            <div className="overflow-x-auto">
              {(job.parts || []).length === 0 ? (
                <p className="p-5 text-xs text-slate-500">No spare parts added to this job.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/50">
                    <tr>
                      <th className="px-4 py-2.5">Part Name</th>
                      <th className="px-4 py-2.5 text-center">Qty</th>
                      <th className="px-4 py-2.5 text-right">Unit Price</th>
                      <th className="px-4 py-2.5 text-right">Total</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {job.parts.map((p: any) => (
                      <tr key={p.id}>
                        <td className="px-4 py-2.5">
                          <div className="font-medium">{p.partName}</div>
                          {p.partCode && <div className="text-[11px] text-slate-500">{p.partCode}</div>}
                        </td>
                        <td className="px-4 py-2.5 text-center">{p.quantity}</td>
                        <td className="px-4 py-2.5 text-right">{formatCurrency(p.unitPrice)}</td>
                        <td className="px-4 py-2.5 text-right font-semibold">{formatCurrency(p.totalPrice)}</td>
                        <td className="px-4 py-2.5 text-right">
                          {hasPermission('jobs.update_status') && (
                            <Button
                              size="xs"
                              variant="ghost"
                              className="text-red-600"
                              onClick={() => handleRemovePart(p.id)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>

          {/* Assignment, Labour, GST & Repair Notes Form */}
          <Card>
            <CardHeader title="Repair Details, Technician, Labour & GST" />
            <CardContent>
              <form onSubmit={handleSaveBilling} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FormField label="Assigned Technician">
                  <Select
                    value={billingForm.technicianId}
                    onChange={(e) => setBillingForm({ ...billingForm, technicianId: e.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {technicians.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Estimated Charges (₹)">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={billingForm.estimatedCharges}
                    onChange={(e) => setBillingForm({ ...billingForm, estimatedCharges: e.target.value })}
                  />
                </FormField>
                <FormField label="Labour / Service Charges (₹)">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={billingForm.labourCharges}
                    onChange={(e) => setBillingForm({ ...billingForm, labourCharges: e.target.value })}
                  />
                </FormField>
                <FormField label="GST Mode">
                  <Select
                    value={billingForm.gstType}
                    onChange={(e) => setBillingForm({ ...billingForm, gstType: e.target.value as GstType })}
                  >
                    <option value="CGST_SGST">CGST + SGST (Intra-State)</option>
                    <option value="IGST">IGST (Inter-State)</option>
                    <option value="NONE">No GST</option>
                  </Select>
                </FormField>
                <FormField label="GST Rate (%)">
                  <Input
                    type="number"
                    min="0"
                    max="50"
                    step="0.5"
                    value={billingForm.gstRate}
                    onChange={(e) => setBillingForm({ ...billingForm, gstRate: e.target.value })}
                  />
                </FormField>
                <FormField label="Expected Delivery">
                  <Input
                    type="date"
                    value={billingForm.expectedDeliveryDate}
                    onChange={(e) => setBillingForm({ ...billingForm, expectedDeliveryDate: e.target.value })}
                  />
                </FormField>
                <FormField label="Repair Summary (Customer Visible)" className="sm:col-span-3">
                  <Textarea
                    rows={2}
                    value={billingForm.repairSummary}
                    onChange={(e) => setBillingForm({ ...billingForm, repairSummary: e.target.value })}
                    placeholder="Summary of repair work completed..."
                  />
                </FormField>
                <FormField label="Internal Technician Notes (Private)" className="sm:col-span-3">
                  <Textarea
                    rows={2}
                    value={billingForm.internalNotes}
                    onChange={(e) => setBillingForm({ ...billingForm, internalNotes: e.target.value })}
                    placeholder="Internal bench notes (never exposed to customers)"
                  />
                </FormField>
                <div className="sm:col-span-3 flex justify-end">
                  <Button type="submit" size="sm" loading={savingBilling}>
                    <Save className="w-4 h-4" /> Save Repair & Billing Details
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Device Images & Repair Documents */}
          <Card>
            <CardHeader
              title="Device Images & Repair Documents"
              action={
                hasPermission('jobs.update_status') && (
                  <div className="flex items-center gap-2">
                    <Select
                      className="h-8 text-xs w-36"
                      value={attachCategory}
                      onChange={(e) => setAttachCategory(e.target.value)}
                    >
                      <option value="DEVICE_IMAGE">Device Image</option>
                      <option value="BEFORE_REPAIR">Before Repair</option>
                      <option value="AFTER_REPAIR">After Repair</option>
                      <option value="REPAIR_DOCUMENT">Repair Document</option>
                    </Select>
                    <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700">
                      <Upload className="w-3.5 h-3.5" /> {uploading ? 'Uploading...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        onChange={handleUploadAttachment}
                        disabled={uploading}
                      />
                    </label>
                  </div>
                )
              }
            />
            <CardContent>
              {(job.attachments || []).length === 0 ? (
                <p className="text-xs text-slate-500">No device photos or documents uploaded yet.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {job.attachments.map((att: any) => (
                    <div
                      key={att.id}
                      className="group relative rounded-xl border border-slate-200 overflow-hidden dark:border-slate-800"
                    >
                      {att.mimeType?.startsWith('image/') ? (
                        <a href={att.fileUrl} target="_blank" rel="noreferrer">
                          <img src={att.fileUrl} alt={att.originalName} className="h-32 w-full object-cover" />
                        </a>
                      ) : (
                        <a
                          href={att.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex h-32 flex-col items-center justify-center bg-slate-50 dark:bg-slate-800 text-slate-500"
                        >
                          <FileText className="w-8 h-8 mb-1" />
                          <span className="text-[11px] px-2 truncate max-w-full">{att.originalName}</span>
                        </a>
                      )}
                      <div className="flex items-center justify-between px-2.5 py-1.5 text-[10px] bg-white dark:bg-slate-900">
                        <span className="truncate font-medium">{att.category.replace(/_/g, ' ')}</span>
                        <button
                          onClick={async () => {
                            await api.delete(`/jobs/${id}/attachments/${att.id}`);
                            toast.success('Attachment deleted');
                            fetchJob();
                          }}
                          className="text-red-500 hover:text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Billing Summary, Payments, WhatsApp & Timeline */}
        <div className="space-y-6">
          {/* Billing Breakdown */}
          <Card>
            <CardHeader title="Billing & Payment Summary" />
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Spare Parts Total</span>
                <span className="font-medium">{formatCurrency(job.partsTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Labour Charges</span>
                <span className="font-medium">{formatCurrency(job.labourCharges)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                <span className="text-slate-500">Taxable Subtotal</span>
                <span className="font-semibold">{formatCurrency(job.subtotal)}</span>
              </div>
              {Number(job.cgstAmount) > 0 && (
                <>
                  <div className="flex justify-between text-slate-500">
                    <span>CGST ({Number(job.gstRate) / 2}%)</span>
                    <span>{formatCurrency(job.cgstAmount)}</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>SGST ({Number(job.gstRate) / 2}%)</span>
                    <span>{formatCurrency(job.sgstAmount)}</span>
                  </div>
                </>
              )}
              {Number(job.igstAmount) > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>IGST ({job.gstRate}%)</span>
                  <span>{formatCurrency(job.igstAmount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-sm font-bold dark:border-slate-700">
                <span>Grand Total</span>
                <span>{formatCurrency(job.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-emerald-600 font-semibold">
                <span>Total Paid</span>
                <span>{formatCurrency(job.paidAmount)}</span>
              </div>
              <div className="flex justify-between text-orange-600 font-bold text-sm">
                <span>Pending Balance</span>
                <span>{formatCurrency(job.pendingAmount)}</span>
              </div>

              {/* Recorded Payments */}
              {(job.payments || []).length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Payment Receipts</div>
                  {job.payments.map((p: any) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-800/60"
                    >
                      <div>
                        <div className="font-semibold">{p.receiptNumber}</div>
                        <div className="text-[10px] text-slate-500">
                          {formatDate(p.paymentDate)} · {String(p.paymentMode).replace(/_/g, ' ')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className={`font-bold ${p.paymentType === 'REFUND' ? 'text-red-600' : 'text-emerald-600'}`}>
                          {p.paymentType === 'REFUND' ? '-' : '+'}
                          {formatCurrency(p.amount)}
                        </span>
                        <button
                          onClick={() => setPrintReceiptId(p.receipt?.id || p.id)}
                          className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700"
                          title="Print Receipt"
                        >
                          <Printer className="w-3.5 h-3.5 text-blue-600" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* WhatsApp Quick Actions */}
          {hasPermission('whatsapp.send') && (
            <Card>
              <CardHeader title="WhatsApp Customer Actions" subtitle={job.customer?.whatsappNumber || job.customer?.mobile} />
              <CardContent className="space-y-2.5">
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 text-[11px] dark:bg-slate-800">
                  {[
                    { id: 'WHATSAPP_WEB', label: 'QR Login' },
                    { id: 'WHATSAPP_APP', label: 'Installed App' },
                    { id: 'CLOUD_API', label: 'Cloud API' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setWaMode(m.id as WhatsappDeliveryMode)}
                      className={`rounded-md py-1 font-medium transition ${
                        waMode === m.id
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <Button
                  size="sm"
                  variant="whatsapp"
                  className="w-full justify-start"
                  onClick={() => handleWhatsappQuick('STATUS_UPDATE')}
                >
                  <Send className="w-3.5 h-3.5" /> Send Current Status Update
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => handleWhatsappQuick('PAYMENT_REMINDER')}
                >
                  <CreditCard className="w-3.5 h-3.5" /> Send Payment Reminder
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => handleWhatsappQuick('TRACKING_LINK')}
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Send Live Job Tracking Link
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Complete Job Activity Timeline */}
          <Card>
            <CardHeader title="Job Activity Timeline" subtitle="Audit trail of all status transitions" />
            <CardContent>
              <div className="relative border-l-2 border-blue-200 pl-4 space-y-4 dark:border-blue-900">
                {(job.statusHistory || []).map((h: any) => (
                  <div key={h.id} className="relative">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-blue-600 ring-4 ring-white dark:ring-slate-900" />
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={h.toStatus} />
                      <span className="text-[10px] text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {formatDateTime(h.createdAt)}
                      </span>
                    </div>
                    {h.remarks && <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{h.remarks}</p>}
                    <div className="mt-0.5 text-[10px] text-slate-400 flex items-center gap-1">
                      <UserCheck className="w-3 h-3" /> {h.changedBy?.fullName}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Update Status Modal */}
      <Modal open={statusModalOpen} onClose={() => setStatusModalOpen(false)} title="Update Job Status" size="md">
        <form onSubmit={handleUpdateStatus} className="space-y-4">
          <FormField label="New Job Status" required>
            <Select value={newStatus} onChange={(e) => setNewStatus(e.target.value as JobStatus)}>
              {JOB_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Status Remarks / Customer Update">
            <Textarea
              rows={3}
              value={statusRemarks}
              onChange={(e) => setStatusRemarks(e.target.value)}
              placeholder="Explain what was done or what is pending..."
            />
          </FormField>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={statusCustomerVisible}
                onChange={(e) => setStatusCustomerVisible(e.target.checked)}
              />
              Visible on Customer Job Tracking Portal
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={statusSendWa}
                onChange={(e) => setStatusSendWa(e.target.checked)}
              />
              Send WhatsApp notification to customer
            </label>
            {statusSendWa && (
              <FormField label="WhatsApp Delivery Channel">
                <Select
                  value={waMode}
                  onChange={(e) => setWaMode(e.target.value as WhatsappDeliveryMode)}
                >
                  <option value="WHATSAPP_WEB">WhatsApp Web (QR Login Session)</option>
                  <option value="WHATSAPP_APP">Installed WhatsApp App (Desktop / Mobile)</option>
                  <option value="CLOUD_API">WhatsApp Business Cloud API</option>
                </Select>
              </FormField>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setStatusModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Update Status</Button>
          </div>
        </form>
      </Modal>

      {/* Add Diagnosis Modal */}
      <Modal open={diagModalOpen} onClose={() => setDiagModalOpen(false)} title="Add Technical Diagnosis" size="md">
        <form onSubmit={handleAddDiagnosis} className="space-y-4">
          <FormField label="Diagnosis Title" required>
            <Input
              value={diagForm.diagnosisTitle}
              onChange={(e) => setDiagForm({ ...diagForm, diagnosisTitle: e.target.value })}
              placeholder="e.g. Motherboard Power Rail Short"
              required
            />
          </FormField>
          <FormField label="Detailed Findings" required>
            <Textarea
              rows={3}
              value={diagForm.findings}
              onChange={(e) => setDiagForm({ ...diagForm, findings: e.target.value })}
              required
            />
          </FormField>
          <FormField label="Recommended Solution">
            <Textarea
              rows={2}
              value={diagForm.recommendedSolution}
              onChange={(e) => setDiagForm({ ...diagForm, recommendedSolution: e.target.value })}
            />
          </FormField>
          <FormField label="Estimated Repair Cost (₹)">
            <Input
              type="number"
              min="0"
              value={diagForm.estimatedCost}
              onChange={(e) => setDiagForm({ ...diagForm, estimatedCost: e.target.value })}
            />
          </FormField>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={diagForm.isCustomerVisible}
              onChange={(e) => setDiagForm({ ...diagForm, isCustomerVisible: e.target.checked })}
            />
            Show this diagnosis update on Customer Tracking Portal
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDiagModalOpen(false)}>Cancel</Button>
            <Button type="submit">Save Diagnosis</Button>
          </div>
        </form>
      </Modal>

      {/* Add Spare Part Modal */}
      <Modal open={partModalOpen} onClose={() => setPartModalOpen(false)} title="Add Spare Part to Job" size="md">
        <form onSubmit={handleAddPart} className="space-y-4">
          <FormField label="Select from Inventory (Auto-deducts stock)">
            <Select
              value={partForm.inventoryId}
              onChange={(e) => {
                const inv = inventory.find((i) => String(i.id) === e.target.value);
                setPartForm({
                  ...partForm,
                  inventoryId: e.target.value,
                  partName: inv ? inv.productName : '',
                  partCode: inv ? inv.productCode : '',
                  unitPrice: inv ? String(inv.sellingPrice) : '0',
                  gstRate: inv ? String(inv.gstRate) : '18',
                });
              }}
            >
              <option value="">-- Custom / Non-Inventory Part --</option>
              {inventory.map((i) => (
                <option key={i.id} value={i.id} disabled={i.currentStock <= 0}>
                  {i.productCode} — {i.productName} (Stock: {i.currentStock} | ₹{i.sellingPrice})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Part Name" required>
            <Input
              value={partForm.partName}
              onChange={(e) => setPartForm({ ...partForm, partName: e.target.value })}
              required
            />
          </FormField>
          <div className="grid grid-cols-3 gap-3">
            <FormField label="Quantity" required>
              <Input
                type="number"
                min="1"
                value={partForm.quantity}
                onChange={(e) => setPartForm({ ...partForm, quantity: e.target.value })}
                required
              />
            </FormField>
            <FormField label="Unit Price (₹)" required>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={partForm.unitPrice}
                onChange={(e) => setPartForm({ ...partForm, unitPrice: e.target.value })}
                required
              />
            </FormField>
            <FormField label="GST %">
              <Input
                type="number"
                min="0"
                max="50"
                value={partForm.gstRate}
                onChange={(e) => setPartForm({ ...partForm, gstRate: e.target.value })}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPartModalOpen(false)}>Cancel</Button>
            <Button type="submit">Add Part</Button>
          </div>
        </form>
      </Modal>

      {/* Receive Payment Modal */}
      <Modal open={payModalOpen} onClose={() => setPayModalOpen(false)} title={`Receive Payment — ${job.jobNumber}`} size="md">
        <form onSubmit={handleReceivePayment} className="space-y-4">
          <div className="rounded-xl bg-slate-50 p-3 text-xs flex justify-between dark:bg-slate-800">
            <span>Total: <strong>{formatCurrency(job.totalAmount)}</strong></span>
            <span>Paid: <strong className="text-emerald-600">{formatCurrency(job.paidAmount)}</strong></span>
            <span>Pending: <strong className="text-orange-600">{formatCurrency(job.pendingAmount)}</strong></span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Amount (₹)" required>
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
                <option value="ADVANCE">Advance</option>
                <option value="PARTIAL">Partial</option>
                <option value="FINAL">Final Settlement</option>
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
                placeholder="UPI ID / UTR / Card Ref"
              />
            </FormField>
          </div>
          <FormField label="Remarks">
            <Input
              value={payForm.remarks}
              onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPayModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="success">Save & Print Receipt</Button>
          </div>
        </form>
      </Modal>

      <JobCardPrintModal open={printJobOpen} onClose={() => setPrintJobOpen(false)} job={job} company={company} />
      <ReceiptPrintModal receiptId={printReceiptId} onClose={() => setPrintReceiptId(null)} />
    </div>
  );
}
