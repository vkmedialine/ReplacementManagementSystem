import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  MessageCircle,
  Send,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  QrCode,
  Smartphone,
  Cloud,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Select, Textarea, FormField } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Badge } from '../components/ui/Badge';
import { JOB_STATUSES } from '../types';
import { formatDateTime, getApiErrorMessage } from '../utils/format';
import {
  buildClientWhatsappLinks,
  handleWhatsappDispatchResult,
  openWhatsappAppUri,
  type WhatsappDeliveryMode,
} from '../utils/whatsapp';

export function WhatsappPage() {
  const { company } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<'compose' | 'templates' | 'history'>('compose');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [status, setStatus] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [templates, setTemplates] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [messages, setMessages] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [jobs, setJobs] = useState<any[]>([]);

  // Composer state
  const [selectedJobId, setSelectedJobId] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [recipientPhone, setRecipientPhone] = useState(searchParams.get('phone') || '');
  const [messageBody, setMessageBody] = useState(
    searchParams.get('ticket')
      ? `Hello ${searchParams.get('name') || 'Customer'}, update regarding your ticket ${searchParams.get('ticket')}: `
      : ''
  );
  const [deliveryMode, setDeliveryMode] = useState<WhatsappDeliveryMode>('WHATSAPP_WEB');
  const [useApprovedTemplate, setUseApprovedTemplate] = useState(false);
  const [sending, setSending] = useState(false);

  // Template modal
  const [tplOpen, setTplOpen] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [editingTpl, setEditingTpl] = useState<any>(null);
  const [tplForm, setTplForm] = useState({
    code: '',
    name: '',
    metaTemplateName: '',
    triggerStatus: '',
    body: '',
    isActive: true,
  });

  const loadAll = useCallback(async () => {
    try {
      const [sRes, tRes, mRes, jRes] = await Promise.all([
        api.get('/whatsapp/status'),
        api.get('/whatsapp/templates'),
        api.get('/whatsapp/messages', { params: { limit: 60 } }),
        api.get('/jobs', { params: { limit: 60 } }),
      ]);
      const st = sRes.data.data;
      setStatus(st);
      if (st?.whatsappDeliveryMode) {
        setDeliveryMode(
          st.whatsappDeliveryMode === 'CLOUD_API' && !st.configured
            ? 'WHATSAPP_WEB'
            : st.whatsappDeliveryMode
        );
      }
      setTemplates(tRes.data.data);
      setMessages(mRes.data.data);
      setJobs(jRes.data.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const applyTemplateToJob = (tplCode: string, jobIdStr: string) => {
    const tpl = templates.find((t) => t.code === tplCode);
    const job = jobs.find((j) => String(j.id) === jobIdStr);
    if (!tpl) return;
    let text = tpl.body as string;
    const companyName = company?.companyName || 'Service Center';
    if (job) {
      const vars: Record<string, string> = {
        customer_name: job.customer?.name || 'Valued Customer',
        device_name: `${job.device?.brand || ''} ${job.device?.modelNumber || ''}`.trim() || 'device',
        job_number: job.jobNumber || '',
        company_name: companyName,
        amount: Number(job.totalAmount || job.estimatedCharges || 0).toFixed(2),
        pending_amount: Number(job.pendingAmount || 0).toFixed(2),
        tracking_url: `${window.location.origin}/track-job?job=${encodeURIComponent(job.jobNumber)}`,
      };
      text = text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? '');
    } else {
      const genericVars: Record<string, string> = {
        customer_name: 'Valued Customer',
        device_name: 'device',
        job_number: 'Pending Assignment',
        company_name: companyName,
        tracking_url: `${window.location.origin}/track-job`,
      };
      text = text.replace(/\{\{(\w+)\}\}/g, (match, k: string) => genericVars[k] ?? match);
    }
    setMessageBody(text);
  };

  const dispatchMessage = async (modeOverride?: WhatsappDeliveryMode) => {
    if (!recipientPhone.trim() || !messageBody.trim()) {
      toast.error('Please enter both recipient phone number and message text.');
      return;
    }
    const modeToUse = modeOverride || deliveryMode;
    setSending(true);
    try {
      const job = jobs.find((j) => String(j.id) === selectedJobId);
      const res = await api.post('/whatsapp/send', {
        recipientPhone,
        messageBody,
        jobCardId: job?.id ?? null,
        customerId: job?.customer?.id ?? null,
        templateCode: selectedTemplate || null,
        useApprovedTemplate: modeToUse === 'CLOUD_API' ? useApprovedTemplate : false,
        preferredMode: modeToUse,
      });
      handleWhatsappDispatchResult(res.data.data, modeToUse);
      loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await dispatchMessage();
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = { ...tplForm, triggerStatus: tplForm.triggerStatus || null };
      if (editingTpl) {
        await api.put(`/whatsapp/templates/${editingTpl.id}`, payload);
        toast.success('Template updated');
      } else {
        await api.post('/whatsapp/templates', payload);
        toast.success('Template created');
      }
      setTplOpen(false);
      loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">WhatsApp Business Center</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Send messages directly via your logged-in WhatsApp Web QR session (configured in Settings → WhatsApp Web &amp; API)
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => navigate('/settings?tab=whatsapp')}>
          <QrCode className="w-4 h-4 text-emerald-600" /> WhatsApp QR Login Settings
        </Button>
      </div>

      {/* Delivery Mode / Connection Status Banner */}
      {status && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            status.qrConnected || status.configured
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {status.qrConnected || status.configured ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <div>
              <strong>
                {status.qrConnected
                  ? `WhatsApp Web QR Session Connected (${status.qrPhone || 'Linked'}${status.qrDisplayName ? ` · ${status.qrDisplayName}` : ''})`
                  : status.configured
                    ? `WhatsApp Business Cloud API Connected (Graph ${status.apiVersion})`
                    : 'WhatsApp Web QR Session Not Connected'}
              </strong>
              <p className="text-[11px] opacity-85 mt-0.5">
                {status.qrConnected
                  ? 'All manual messages, Job Card updates, and Replacement notifications send automatically from your linked WhatsApp account.'
                  : status.configured
                    ? 'You can dispatch via Cloud API or scan QR in Settings to send via WhatsApp Web QR session.'
                    : 'Open Settings → WhatsApp Web & API and scan the QR code with your phone to send WhatsApp messages automatically.'}
              </p>
            </div>
          </div>
          {!status.qrConnected && (
            <Button size="xs" variant="success" onClick={() => navigate('/settings?tab=whatsapp')}>
              <QrCode className="w-3.5 h-3.5" /> Scan QR in Settings
            </Button>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2">
        <Button size="sm" variant={tab === 'compose' ? 'primary' : 'outline'} onClick={() => setTab('compose')}>
          <Send className="w-4 h-4" /> Send Message
        </Button>
        <Button size="sm" variant={tab === 'templates' ? 'primary' : 'outline'} onClick={() => setTab('templates')}>
          <MessageCircle className="w-4 h-4" /> Message Templates ({templates.length})
        </Button>
        <Button size="sm" variant={tab === 'history' ? 'primary' : 'outline'} onClick={() => setTab('history')}>
          Message History ({messages.length})
        </Button>
      </div>

      {tab === 'compose' && (
        <Card>
          <CardHeader
            title="Send WhatsApp Notification"
            subtitle="Choose how to send: WhatsApp Web, Installed WhatsApp App, or Official Cloud API"
          />
          <CardContent>
            <form onSubmit={handleSend} className="space-y-4 max-w-2xl">
              {/* Delivery Mode Cards */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Delivery Channel
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('WHATSAPP_WEB')}
                    className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                      deliveryMode === 'WHATSAPP_WEB'
                        ? 'border-emerald-500 bg-emerald-50/80 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <QrCode className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">WhatsApp Web (QR)</div>
                      <div className="text-[10px] opacity-75">
                        {status?.qrConnected ? `Linked: ${status.qrPhone || 'Active'}` : 'QR Session in Settings'}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeliveryMode('WHATSAPP_APP')}
                    className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                      deliveryMode === 'WHATSAPP_APP'
                        ? 'border-emerald-500 bg-emerald-50/80 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">Installed App</div>
                      <div className="text-[10px] opacity-75">Desktop / Mobile App</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={!status?.configured}
                    onClick={() => setDeliveryMode('CLOUD_API')}
                    className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition disabled:opacity-50 disabled:cursor-not-allowed ${
                      deliveryMode === 'CLOUD_API'
                        ? 'border-blue-500 bg-blue-50/80 text-blue-900 dark:bg-blue-950/40 dark:text-blue-200'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <Cloud className="w-4 h-4 text-blue-600 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">Cloud API</div>
                      <div className="text-[10px] opacity-75">
                        {status?.configured ? 'Connected' : 'Configure in Settings'}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Link to Job Card (Optional)">
                  <Select
                    value={selectedJobId}
                    onChange={(e) => {
                      const jId = e.target.value;
                      setSelectedJobId(jId);
                      const job = jobs.find((j) => String(j.id) === jId);
                      if (job) {
                        setRecipientPhone(job.customer?.whatsappNumber || job.customer?.mobile || '');
                        if (selectedTemplate) applyTemplateToJob(selectedTemplate, jId);
                      }
                    }}
                  >
                    <option value="">Manual Phone Entry</option>
                    {jobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.jobNumber} — {j.customer?.name} ({j.device?.brand} {j.device?.modelNumber})
                      </option>
                    ))}
                  </Select>
                </FormField>

                <FormField label="Use Message Template">
                  <Select
                    value={selectedTemplate}
                    onChange={(e) => {
                      setSelectedTemplate(e.target.value);
                      applyTemplateToJob(e.target.value, selectedJobId);
                    }}
                  >
                    <option value="">Custom Freeform Message</option>
                    {templates
                      .filter((t) => t.isActive)
                      .map((t) => (
                        <option key={t.code} value={t.code}>
                          {t.name}
                        </option>
                      ))}
                  </Select>
                </FormField>
              </div>

              <FormField label="Recipient WhatsApp Number" required hint="Include country code or 10-digit Indian mobile">
                <Input
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  placeholder="919845098450"
                  required
                />
              </FormField>

              <FormField label="Message Content" required>
                <Textarea
                  rows={6}
                  value={messageBody}
                  onChange={(e) => setMessageBody(e.target.value)}
                  placeholder="Type your message or choose a template above..."
                  required
                />
              </FormField>

              {deliveryMode === 'CLOUD_API' && status?.configured && selectedTemplate && (
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useApprovedTemplate}
                    onChange={(e) => setUseApprovedTemplate(e.target.checked)}
                  />
                  Send as Meta-approved Business Template (required outside 24h customer service window)
                </label>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <Button type="submit" variant="whatsapp" loading={sending}>
                  <Send className="w-4 h-4" />{' '}
                  {deliveryMode === 'CLOUD_API'
                    ? 'Send via WhatsApp Cloud API'
                    : deliveryMode === 'WHATSAPP_APP'
                      ? 'Open in Installed WhatsApp App'
                      : 'Send via WhatsApp Web QR'}
                </Button>
                {deliveryMode !== 'WHATSAPP_WEB' && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={sending}
                    onClick={() => dispatchMessage('WHATSAPP_WEB')}
                  >
                    <QrCode className="w-4 h-4 text-emerald-600" /> WhatsApp Web QR
                  </Button>
                )}
                {deliveryMode !== 'WHATSAPP_APP' && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={sending}
                    onClick={() => dispatchMessage('WHATSAPP_APP')}
                  >
                    <Smartphone className="w-4 h-4 text-emerald-600" /> WhatsApp App
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {tab === 'templates' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button
              size="sm"
              onClick={() => {
                setEditingTpl(null);
                setTplForm({ code: '', name: '', metaTemplateName: '', triggerStatus: '', body: '', isActive: true });
                setTplOpen(true);
              }}
            >
              <Plus className="w-4 h-4" /> Create Custom Template
            </Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map((tpl) => (
              <Card key={tpl.id}>
                <CardHeader
                  title={tpl.name}
                  subtitle={`Code: ${tpl.code}${tpl.triggerStatus ? ` · Auto on ${tpl.triggerStatus.replace(/_/g, ' ')}` : ''}`}
                  action={
                    <div className="flex items-center gap-1">
                      <Badge variant={tpl.isActive ? 'success' : 'default'}>
                        {tpl.isActive ? 'Active' : 'Disabled'}
                      </Badge>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => {
                          setEditingTpl(tpl);
                          setTplForm({
                            code: tpl.code,
                            name: tpl.name,
                            metaTemplateName: tpl.metaTemplateName || '',
                            triggerStatus: tpl.triggerStatus || '',
                            body: tpl.body,
                            isActive: tpl.isActive,
                          });
                          setTplOpen(true);
                        }}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </Button>
                      {!tpl.isSystem && (
                        <Button
                          size="xs"
                          variant="ghost"
                          className="text-red-600"
                          onClick={async () => {
                            await api.delete(`/whatsapp/templates/${tpl.id}`);
                            toast.success('Template deleted');
                            loadAll();
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  }
                />
                <CardContent>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3">
                    {tpl.body}
                  </pre>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === 'history' && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/50">
                <tr>
                  <th className="px-4 py-3">Date & Time</th>
                  <th className="px-4 py-3">Recipient / Job</th>
                  <th className="px-4 py-3">Message Preview</th>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Re-open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {messages.map((m) => {
                  const links = buildClientWhatsappLinks(m.recipientPhone, m.messageBody);
                  return (
                    <tr key={m.id}>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDateTime(m.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{m.customer?.name || m.recipientPhone}</div>
                        <div className="text-[11px] text-slate-500">
                          {m.recipientPhone} {m.jobCard?.jobNumber ? `· ${m.jobCard.jobNumber}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-md truncate text-slate-700 dark:text-slate-300">{m.messageBody}</td>
                      <td className="px-4 py-3">
                        <Badge variant={m.channel === 'CLOUD_API' ? 'primary' : 'outline'}>
                          {m.channel === 'CLOUD_API'
                            ? 'Cloud API'
                            : m.channel === 'APP_FALLBACK'
                              ? 'WhatsApp App'
                              : 'WhatsApp Web'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            m.status === 'DELIVERED' || m.status === 'READ' || m.status === 'SENT'
                              ? 'success'
                              : m.status === 'FAILED'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {m.status}
                        </Badge>
                        {m.errorMessage && <div className="text-[10px] text-red-500 mt-0.5">{m.errorMessage}</div>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <a
                            href={links.webUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-600 hover:underline font-medium"
                          >
                            <ExternalLink className="w-3 h-3" /> Web
                          </a>
                          <button
                            type="button"
                            onClick={() => openWhatsappAppUri(links.appUrl)}
                            className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                          >
                            <Smartphone className="w-3 h-3" /> App
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Template Modal */}
      <Modal
        open={tplOpen}
        onClose={() => setTplOpen(false)}
        title={editingTpl ? `Edit Template — ${editingTpl.name}` : 'Create WhatsApp Template'}
        size="md"
      >
        <form onSubmit={handleSaveTemplate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Template Code" required>
              <Input
                value={tplForm.code}
                onChange={(e) => setTplForm({ ...tplForm, code: e.target.value })}
                disabled={Boolean(editingTpl)}
                placeholder="CUSTOM_FOLLOWUP"
                required
              />
            </FormField>
            <FormField label="Display Name" required>
              <Input
                value={tplForm.name}
                onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                required
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Meta Approved Template Name">
              <Input
                value={tplForm.metaTemplateName}
                onChange={(e) => setTplForm({ ...tplForm, metaTemplateName: e.target.value })}
                placeholder="job_status_update"
              />
            </FormField>
            <FormField label="Auto-Trigger on Status">
              <Select
                value={tplForm.triggerStatus}
                onChange={(e) => setTplForm({ ...tplForm, triggerStatus: e.target.value })}
              >
                <option value="">Manual Only</option>
                {JOB_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <FormField
            label="Template Body"
            required
            hint="Variables: {{customer_name}}, {{device_name}}, {{job_number}}, {{company_name}}, {{amount}}, {{pending_amount}}, {{tracking_url}}"
          >
            <Textarea
              rows={6}
              value={tplForm.body}
              onChange={(e) => setTplForm({ ...tplForm, body: e.target.value })}
              required
            />
          </FormField>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={tplForm.isActive}
              onChange={(e) => setTplForm({ ...tplForm, isActive: e.target.checked })}
            />
            Active
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setTplOpen(false)}>Cancel</Button>
            <Button type="submit">Save Template</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
