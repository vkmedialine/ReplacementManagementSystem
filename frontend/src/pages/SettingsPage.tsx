import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Building2,
  Sliders,
  MessageCircle,
  Shield,
  History,
  Database,
  Upload,
  Save,
  Download,
  Trash2,
  Plus,
  Pencil,
  Key,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Select, Textarea, FormField } from '../components/ui/Input';
import { Modal, ConfirmDialog } from '../components/ui/Modal';
import { Badge } from '../components/ui/Badge';
import { WhatsAppWebQrPanel } from '../components/whatsapp/WhatsAppWebQrPanel';
import { INDIAN_STATES, JOB_STATUSES } from '../types';
import { formatDateTime, getApiErrorMessage } from '../utils/format';

type TabKey = 'company' | 'system' | 'whatsapp' | 'users' | 'audit' | 'backup';
const VALID_TABS: TabKey[] = ['company', 'system', 'whatsapp', 'users', 'audit', 'backup'];

export function SettingsPage() {
  const { user: currentUser, hasPermission, refreshCompany } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab') as TabKey | null;
  const [tab, setTabState] = useState<TabKey>(
    paramTab && VALID_TABS.includes(paramTab) ? paramTab : 'company'
  );

  useEffect(() => {
    if (paramTab && VALID_TABS.includes(paramTab)) {
      setTabState(paramTab);
    }
  }, [paramTab]);

  const setTab = (nextTab: TabKey) => {
    setTabState(nextTab);
    setSearchParams({ tab: nextTab }, { replace: true });
  };
  const [saving, setSaving] = useState(false);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [settings, setSettings] = useState<any>(null);
  const [whatsappTokenInput, setWhatsappTokenInput] = useState('');

  // Users & Roles
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [users, setUsers] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [roles, setRoles] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [permissions, setPermissions] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // New user modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [userForm, setUserForm] = useState({
    fullName: '',
    email: '',
    username: '',
    password: '',
    phone: '',
    roleId: '',
  });

  // Edit & Delete user modal
  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [editUserModalOpen, setEditUserModalOpen] = useState(false);
  const [deletingUser, setDeletingUser] = useState<any | null>(null);
  const [deletingUserLoading, setDeletingUserLoading] = useState(false);
  const [editUserForm, setEditUserForm] = useState({
    fullName: '',
    email: '',
    username: '',
    phone: '',
    roleId: '',
    password: '',
    isActive: true,
  });

  // Clear sample data confirm
  const [clearSampleOpen, setClearSampleOpen] = useState(false);
  const [clearingSample, setClearingSample] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const res = await api.get('/settings');
      setSettings(res.data.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  }, []);

  const handleQrSessionUpdated = useCallback(() => {
    loadSettings();
    refreshCompany();
  }, [loadSettings, refreshCompany]);

  const loadSecurity = useCallback(async () => {
    if (hasPermission('users.manage')) {
      const [uRes, rRes] = await Promise.all([api.get('/users'), api.get('/roles')]);
      setUsers(uRes.data.data);
      setRoles(rRes.data.data.roles);
      setPermissions(rRes.data.data.permissions);
    }
    if (hasPermission('audit.view')) {
      const aRes = await api.get('/audit-logs', { params: { limit: 80 } });
      setAuditLogs(aRes.data.data);
    }
  }, [hasPermission]);

  useEffect(() => {
    loadSettings();
    loadSecurity().catch(() => {});
  }, [loadSettings, loadSecurity]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const payload = {
        ...settings,
        defaultGstRate: Number(settings.defaultGstRate || 18),
        ...(whatsappTokenInput.trim() && { whatsappAccessToken: whatsappTokenInput.trim() }),
      };
      const res = await api.put('/settings', payload);
      setSettings(res.data.data);
      setWhatsappTokenInput('');
      await refreshCompany();
      toast.success('Settings saved successfully');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('logo', file);
    try {
      const res = await api.post('/settings/logo', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setSettings((s: any) => ({ ...s, logoUrl: res.data.data.logoUrl }));
      await refreshCompany();
      toast.success('Company logo uploaded');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/users', { ...userForm, roleId: Number(userForm.roleId) });
      toast.success('User account created');
      setUserModalOpen(false);
      setUserForm({ fullName: '', email: '', username: '', password: '', phone: '', roleId: '' });
      loadSecurity();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleOpenEditUser = (user: any) => {
    setEditingUser(user);
    setEditUserForm({
      fullName: user.fullName || '',
      email: user.email || '',
      username: user.username || '',
      phone: user.phone || '',
      roleId: String(user.roleId || user.role?.id || ''),
      password: '',
      isActive: user.isActive ?? true,
    });
    setEditUserModalOpen(true);
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    try {
      const payload: any = {
        fullName: editUserForm.fullName.trim(),
        email: editUserForm.email.trim(),
        username: editUserForm.username.trim(),
        phone: editUserForm.phone?.trim() || null,
        roleId: Number(editUserForm.roleId),
      };
      if (editingUser.role?.name !== 'ADMIN') {
        payload.isActive = editUserForm.isActive;
      }
      if (editUserForm.password && editUserForm.password.trim().length > 0) {
        if (editUserForm.password.trim().length < 6) {
          toast.error('Password must be at least 6 characters');
          return;
        }
        payload.password = editUserForm.password.trim();
      }
      await api.put(`/users/${editingUser.id}`, payload);
      toast.success('User credentials updated successfully');
      setEditUserModalOpen(false);
      setEditingUser(null);
      loadSecurity();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleDeleteUser = async () => {
    if (!deletingUser) return;
    setDeletingUserLoading(true);
    try {
      await api.delete(`/users/${deletingUser.id}`);
      toast.success(`User "${deletingUser.fullName}" deleted successfully`);
      setDeletingUser(null);
      loadSecurity();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setDeletingUserLoading(false);
    }
  };

  const handleToggleRolePerm = async (roleId: number, currentCodes: string[], permCode: string) => {
    const nextCodes = currentCodes.includes(permCode)
      ? currentCodes.filter((c) => c !== permCode)
      : [...currentCodes, permCode];
    try {
      await api.put(`/roles/${roleId}/permissions`, { permissionCodes: nextCodes });
      setRoles((prev) => prev.map((r) => (r.id === roleId ? { ...r, permissionCodes: nextCodes } : r)));
      toast.success('Role permissions updated');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleExportBackup = async () => {
    try {
      const res = await api.get('/backup/export', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `scms-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Database backup downloaded');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await api.post('/backup/restore', json);
      toast.success(
        `Backup restored: ${res.data.data.customersUpserted} customers, ${res.data.data.inventoryUpserted} inventory items`
      );
      loadSettings();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Invalid backup file'));
    } finally {
      e.target.value = '';
    }
  };

  const handleClearSampleData = async () => {
    setClearingSample(true);
    try {
      const res = await api.post('/settings/clear-sample-data');
      toast.success(
        `Cleared sample data: ${res.data.data.jobs} jobs, ${res.data.data.customers} customers, ${res.data.data.inventory} parts`
      );
      setClearSampleOpen(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setClearingSample(false);
    }
  };

  if (!settings) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading settings...</div>;
  }

  const tabs: { id: TabKey; label: string; icon: React.ComponentType<{ className?: string }>; perm?: string }[] = [
    { id: 'company', label: 'Company Profile', icon: Building2 },
    { id: 'system', label: 'GST, Currency & Printer', icon: Sliders },
    { id: 'whatsapp', label: 'WhatsApp Web & API', icon: MessageCircle },
    { id: 'users', label: 'Users & RBAC Roles', icon: Shield, perm: 'users.manage' },
    { id: 'audit', label: 'Security Audit Logs', icon: History, perm: 'audit.view' },
    { id: 'backup', label: 'Backup & Maintenance', icon: Database, perm: 'settings.manage' },
  ];

  const canEdit = hasPermission('settings.manage');
  const isCloudApiMode = (settings.whatsappDeliveryMode || 'WHATSAPP_WEB') === 'CLOUD_API';
  const cloudCredentialsDisabled = !canEdit || !isCloudApiMode;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">System & Business Settings</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Configure company branding, GST rules, thermal/A4 printers, WhatsApp Cloud API, RBAC permissions, and backups
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs
          .filter((t) => !t.perm || hasPermission(t.perm))
          .map((t) => {
            const Icon = t.icon;
            return (
              <Button
                key={t.id}
                size="sm"
                variant={tab === t.id ? 'primary' : 'outline'}
                onClick={() => setTab(t.id)}
              >
                <Icon className="w-4 h-4" /> {t.label}
              </Button>
            );
          })}
      </div>

      {tab === 'company' && (
        <Card>
          <CardHeader title="Company Identity & Document Prefixes" />
          <CardContent>
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div className="flex items-center gap-4">
                <div className="h-16 w-16 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden dark:border-slate-700 dark:bg-slate-800">
                  {settings.logoUrl ? (
                    <img src={settings.logoUrl} alt="Logo" className="h-full w-full object-contain" />
                  ) : (
                    <Building2 className="w-7 h-7 text-slate-400" />
                  )}
                </div>
                {canEdit && (
                  <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                    <Upload className="w-3.5 h-3.5" /> Upload Company Logo
                    <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <FormField label="Company Name (Main Title)" required>
                  <Input
                    value={settings.companyName || ''}
                    onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                    disabled={!canEdit}
                  />
                </FormField>
                <FormField label="Brand Subtitle (Below Title)" hint="Shown under title in sidebar (e.g. Service Center Management)">
                  <Input
                    value={settings.appName ?? ''}
                    placeholder="Service Center Management"
                    onChange={(e) => setSettings({ ...settings, appName: e.target.value })}
                    disabled={!canEdit}
                  />
                </FormField>
                <FormField label="Mobile Number">
                  <Input
                    value={settings.mobile || ''}
                    onChange={(e) => setSettings({ ...settings, mobile: e.target.value })}
                    disabled={!canEdit}
                  />
                </FormField>
                <FormField label="WhatsApp Business Number">
                  <Input
                    value={settings.whatsappNumber || ''}
                    onChange={(e) => setSettings({ ...settings, whatsappNumber: e.target.value })}
                    disabled={!canEdit}
                  />
                </FormField>
                <FormField label="Email Address">
                  <Input
                    value={settings.email || ''}
                    onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                    disabled={!canEdit}
                  />
                </FormField>
                <FormField label="Website">
                  <Input
                    value={settings.website || ''}
                    onChange={(e) => setSettings({ ...settings, website: e.target.value })}
                    disabled={!canEdit}
                  />
                </FormField>
                <FormField label="Company GSTIN">
                  <Input
                    value={settings.gstin || ''}
                    onChange={(e) => setSettings({ ...settings, gstin: e.target.value.toUpperCase() })}
                    disabled={!canEdit}
                  />
                </FormField>
                <FormField label="Address" className="sm:col-span-2">
                  <Input
                    value={settings.address || ''}
                    onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                    disabled={!canEdit}
                  />
                </FormField>
                <FormField label="City">
                  <Input
                    value={settings.city || ''}
                    onChange={(e) => setSettings({ ...settings, city: e.target.value })}
                    disabled={!canEdit}
                  />
                </FormField>
                <FormField label="State (Base State for GST)" hint="Same state = CGST+SGST, Different = IGST">
                  <Select
                    value={settings.state || 'Karnataka'}
                    onChange={(e) => setSettings({ ...settings, state: e.target.value })}
                    disabled={!canEdit}
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Pincode">
                  <Input
                    value={settings.pincode || ''}
                    onChange={(e) => setSettings({ ...settings, pincode: e.target.value })}
                    disabled={!canEdit}
                  />
                </FormField>
                <div className="grid grid-cols-3 gap-2">
                  <FormField label="Job Prefix">
                    <Input
                      value={settings.jobCardPrefix || 'SC'}
                      onChange={(e) => setSettings({ ...settings, jobCardPrefix: e.target.value.toUpperCase() })}
                      disabled={!canEdit}
                    />
                  </FormField>
                  <FormField label="Receipt Prefix">
                    <Input
                      value={settings.receiptPrefix || 'REC'}
                      onChange={(e) => setSettings({ ...settings, receiptPrefix: e.target.value.toUpperCase() })}
                      disabled={!canEdit}
                    />
                  </FormField>
                  <FormField label="Invoice Prefix">
                    <Input
                      value={settings.invoicePrefix || 'INV'}
                      onChange={(e) => setSettings({ ...settings, invoicePrefix: e.target.value.toUpperCase() })}
                      disabled={!canEdit}
                    />
                  </FormField>
                </div>
                <FormField label="Job Card Terms & Conditions" className="sm:col-span-3">
                  <Textarea
                    rows={4}
                    value={settings.termsAndConditions || ''}
                    onChange={(e) => setSettings({ ...settings, termsAndConditions: e.target.value })}
                    disabled={!canEdit}
                  />
                </FormField>
              </div>
              {canEdit && (
                <div className="flex justify-end">
                  <Button type="submit" loading={saving}>
                    <Save className="w-4 h-4" /> Save Company Profile
                  </Button>
                </div>
              )}
            </form>
          </CardContent>
        </Card>
      )}

      {tab === 'system' && (
        <Card>
          <CardHeader title="System, GST Tax & Printer Defaults" />
          <CardContent>
            <form onSubmit={handleSaveSettings} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <FormField label="Brand Subtitle / Application Name">
                <Input
                  value={settings.appName ?? ''}
                  placeholder="Service Center Management"
                  onChange={(e) => setSettings({ ...settings, appName: e.target.value })}
                  disabled={!canEdit}
                />
              </FormField>
              <FormField label="Default Language">
                <Select
                  value={settings.defaultLanguage || 'en'}
                  onChange={(e) => setSettings({ ...settings, defaultLanguage: e.target.value })}
                  disabled={!canEdit}
                >
                  <option value="en">English (Default)</option>
                  <option value="en-IN">English (India)</option>
                  <option value="en-US">English (US)</option>
                  <option value="en-GB">English (UK)</option>
                  <option value="hi">Hindi</option>
                  <option value="es">Spanish</option>
                  <option value="fr">French</option>
                  <option value="de">German</option>
                  <option value="ar">Arabic</option>
                </Select>
              </FormField>
              <FormField label="Currency">
                <Input value={`${settings.currency} (${settings.currencySymbol})`} disabled />
              </FormField>
              <FormField label="Date Format">
                <Select
                  value={settings.dateFormat || 'DD-MM-YYYY'}
                  onChange={(e) => setSettings({ ...settings, dateFormat: e.target.value })}
                  disabled={!canEdit}
                >
                  <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                  <option value="MM-DD-YYYY">MM-DD-YYYY</option>
                  <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                </Select>
              </FormField>
              <FormField label="Timezone">
                <Input value={settings.timezone || 'Asia/Kolkata'} disabled />
              </FormField>
              <FormField label="Default GST Rate (%)">
                <Input
                  type="number"
                  min="0"
                  max="50"
                  value={settings.defaultGstRate}
                  onChange={(e) => setSettings({ ...settings, defaultGstRate: e.target.value })}
                  disabled={!canEdit}
                />
              </FormField>
              <FormField label="Default Job Card Printer">
                <Select
                  value={settings.defaultPrinterFormat || 'A4'}
                  onChange={(e) => setSettings({ ...settings, defaultPrinterFormat: e.target.value })}
                  disabled={!canEdit}
                >
                  <option value="A4">A4 Standard Sheet</option>
                  <option value="THERMAL_80">80mm Thermal Printer</option>
                  <option value="THERMAL_58">58mm Thermal Printer</option>
                </Select>
              </FormField>
              <FormField label="Default Receipt Format">
                <Select
                  value={settings.defaultReceiptFormat || 'A4'}
                  onChange={(e) => setSettings({ ...settings, defaultReceiptFormat: e.target.value })}
                  disabled={!canEdit}
                >
                  <option value="A4">A4 Receipt</option>
                  <option value="THERMAL_80">80mm Thermal Receipt</option>
                  <option value="THERMAL_58">58mm Thermal Receipt</option>
                </Select>
              </FormField>
              <div className="sm:col-span-3">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.enableGst)}
                    onChange={(e) => setSettings({ ...settings, enableGst: e.target.checked })}
                    disabled={!canEdit}
                  />
                  Enable GST Calculation (Auto CGST+SGST for intra-state, IGST for inter-state)
                </label>
              </div>
              {canEdit && (
                <div className="sm:col-span-3 flex justify-end">
                  <Button type="submit" loading={saving}>
                    <Save className="w-4 h-4" /> Save System Settings
                  </Button>
                </div>
              )}
            </form>
          </CardContent>
        </Card>
      )}

      {tab === 'whatsapp' && (
        <div className="space-y-5">
          <WhatsAppWebQrPanel
            canEdit={canEdit}
            onSessionUpdated={handleQrSessionUpdated}
          />

          <Card>
            <CardHeader
              title="WhatsApp Delivery & Notification Rules"
              subtitle="All messages route through your linked WhatsApp Web QR session by default, with optional Meta Cloud API fallback"
            />
            <CardContent>
              <form onSubmit={handleSaveSettings} className="space-y-4 max-w-2xl">
                <FormField
                  label="Default WhatsApp Delivery Mode"
                  hint="WhatsApp Web QR Session sends messages automatically in the background from your QR-linked phone"
                >
                  <Select
                    value={settings.whatsappDeliveryMode || 'WHATSAPP_WEB'}
                    onChange={(e) => setSettings({ ...settings, whatsappDeliveryMode: e.target.value })}
                    disabled={!canEdit}
                  >
                    <option value="WHATSAPP_WEB">WhatsApp Web QR Login Session (Direct Send — Recommended)</option>
                    <option value="WHATSAPP_APP">Installed WhatsApp App (Desktop / Mobile — whatsapp://)</option>
                    <option value="CLOUD_API">Official WhatsApp Business Cloud API (falls back to QR Session if unconfigured)</option>
                  </Select>
                </FormField>

                <div className="flex flex-wrap gap-6">
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.whatsappAutoNotify)}
                      onChange={(e) => setSettings({ ...settings, whatsappAutoNotify: e.target.checked })}
                      disabled={!canEdit}
                    />
                    Auto-send notifications on Job Status change
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.whatsappEnabled)}
                      onChange={(e) => setSettings({ ...settings, whatsappEnabled: e.target.checked })}
                      disabled={!canEdit}
                    />
                    Enable Official WhatsApp Cloud API Dispatch (when configured)
                  </label>
                </div>

                <div>
                  <div className="text-xs font-medium mb-2">Auto-Notify on Statuses:</div>
                  <div className="flex flex-wrap gap-2">
                    {JOB_STATUSES.map((s) => {
                      const active = (settings.notifyOnStatuses || []).includes(s.value);
                      return (
                        <button
                          key={s.value}
                          type="button"
                          disabled={!canEdit}
                          onClick={() => {
                            const list: string[] = settings.notifyOnStatuses || [];
                            const next = active ? list.filter((x) => x !== s.value) : [...list, s.value];
                            setSettings({ ...settings, notifyOnStatuses: next });
                          }}
                          className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                            active
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'border-slate-200 text-slate-500 dark:border-slate-700'
                          }`}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <fieldset
                  disabled={cloudCredentialsDisabled}
                  className={`min-w-0 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4 transition-opacity ${
                    !isCloudApiMode ? 'opacity-50' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Optional: Official Meta WhatsApp Cloud API Credentials
                    </div>
                    {!isCloudApiMode && (
                      <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        Select &quot;Official WhatsApp Business Cloud API&quot; above to enable
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField label="Phone Number ID (Meta Developer Portal)">
                      <Input
                        value={settings.whatsappPhoneNumberId || ''}
                        onChange={(e) => setSettings({ ...settings, whatsappPhoneNumberId: e.target.value })}
                        placeholder="e.g. 108923456789012"
                        disabled={cloudCredentialsDisabled}
                      />
                    </FormField>
                    <FormField label="WhatsApp Business Account ID (WABA)">
                      <Input
                        value={settings.whatsappBusinessAccountId || ''}
                        onChange={(e) => setSettings({ ...settings, whatsappBusinessAccountId: e.target.value })}
                        placeholder="e.g. 102938475610293"
                        disabled={cloudCredentialsDisabled}
                      />
                    </FormField>
                  </div>

                  <FormField
                    label="Permanent System User Access Token"
                    hint={
                      settings.hasWhatsappAccessToken
                        ? 'A token is currently saved and encrypted. Leave blank to keep existing token.'
                        : 'Paste Meta Cloud API Bearer token (encrypted at rest using AES-256-GCM).'
                    }
                  >
                    <Input
                      type="password"
                      value={whatsappTokenInput}
                      onChange={(e) => setWhatsappTokenInput(e.target.value)}
                      placeholder={settings.hasWhatsappAccessToken ? '•••••••••••••••• (Saved)' : 'EAAG...'}
                      disabled={cloudCredentialsDisabled}
                    />
                  </FormField>

                  <FormField
                    label="Webhook Verify Token"
                    hint="Configure Meta Webhook URL to: https://your-domain.com/api/whatsapp/webhook"
                  >
                    <Input
                      value={settings.whatsappWebhookVerifyToken || ''}
                      onChange={(e) => setSettings({ ...settings, whatsappWebhookVerifyToken: e.target.value })}
                      disabled={cloudCredentialsDisabled}
                    />
                  </FormField>
                </fieldset>

                {canEdit && (
                  <div className="flex justify-end">
                    <Button type="submit" loading={saving}>
                      <Save className="w-4 h-4" /> Save WhatsApp Settings
                    </Button>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-5">
          <Card>
            <CardHeader
              title="Staff User Accounts"
              action={
                <Button size="xs" onClick={() => setUserModalOpen(true)}>
                  <Plus className="w-3.5 h-3.5" /> Add User
                </Button>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-4 py-3">Name & Username</th>
                    <th className="px-4 py-3">Email & Phone</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Last Login</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((u) => {
                    const activeAdminCount = users.filter(
                      (usr) => usr.role?.name === 'ADMIN' && usr.isActive
                    ).length;
                    const isSelf = currentUser?.id === u.id;
                    const isOnlyAdmin = u.role?.name === 'ADMIN' && activeAdminCount <= 1;
                    const deleteDisabled = isSelf || isOnlyAdmin;
                    const deleteTitle = isSelf
                      ? 'You cannot delete your currently logged-in account'
                      : isOnlyAdmin
                        ? 'Cannot delete the only active Administrator account'
                        : 'Delete user account';

                    return (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{u.fullName}</div>
                        <div className="text-[11px] text-slate-500">@{u.username}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{u.email}</div>
                        {u.phone && <div className="text-[11px] text-slate-400 font-mono">{u.phone}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="primary">{u.role?.displayName}</Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{formatDateTime(u.lastLoginAt)}</td>
                      <td className="px-4 py-3 text-center">
                        {u.role?.name === 'ADMIN' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                            Active (Admin)
                          </span>
                        ) : (
                          <Button
                            size="xs"
                            variant={u.isActive ? 'outline' : 'secondary'}
                            onClick={async () => {
                              await api.put(`/users/${u.id}`, { isActive: !u.isActive });
                              toast.success(`User ${u.isActive ? 'deactivated' : 'activated'}`);
                              loadSecurity();
                            }}
                          >
                            {u.isActive ? 'Active' : 'Disabled'}
                          </Button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            size="xs"
                            variant="ghost"
                            onClick={() => handleOpenEditUser(u)}
                            title="Update credentials and password"
                            className="text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950"
                          >
                            <Pencil className="w-3.5 h-3.5 mr-1" /> Edit
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={deleteDisabled}
                            onClick={() => setDeletingUser(u)}
                            title={deleteTitle}
                            className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Role-Based Access Control (RBAC) Matrix"
              subtitle="Toggle granular module permissions per role"
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/50">
                  <tr>
                    <th className="px-4 py-3">Permission</th>
                    {roles.map((r) => (
                      <th key={r.id} className="px-3 py-3 text-center">
                        {r.displayName}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {permissions.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{p.code}</div>
                        <div className="text-[10px] text-slate-500">{p.description}</div>
                      </td>
                      {roles.map((r) => {
                        const checked = r.name === 'ADMIN' || r.permissionCodes.includes(p.code);
                        return (
                          <td key={r.id} className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={r.name === 'ADMIN'}
                              onChange={() => handleToggleRolePerm(r.id, r.permissionCodes, p.code)}
                              className="rounded border-slate-300 text-blue-600 cursor-pointer disabled:opacity-60"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === 'audit' && (
        <Card>
          <CardHeader title="Security & Operations Audit Logs" subtitle="Latest 80 tracked actions across the platform" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/50">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{formatDateTime(log.createdAt)}</td>
                    <td className="px-4 py-2.5 font-medium">{log.user?.fullName || 'System'}</td>
                    <td className="px-4 py-2.5">
                      <Badge variant="outline">{log.action}</Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      {log.entity} {log.entityId ? `#${log.entityId}` : ''}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[10px] text-slate-500 max-w-xs truncate">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Card>
            <CardHeader
              title="Database Backup & Restore"
              subtitle="Download a complete JSON snapshot or restore master records"
            />
            <CardContent className="space-y-4 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                Export all customers, devices, jobs, payments, receipts, inventory, templates, and company settings
                (sensitive passwords and API keys are automatically excluded from plaintext exports).
              </p>
              <div className="flex flex-wrap gap-3">
                <Button onClick={handleExportBackup}>
                  <Download className="w-4 h-4" /> Download JSON Backup
                </Button>
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                  <Upload className="w-4 h-4" /> Restore from Backup JSON
                  <input type="file" accept=".json" className="hidden" onChange={handleRestoreBackup} />
                </label>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title="Production Readiness — Clear Sample Data"
              subtitle="Remove pre-seeded development sample records safely"
            />
            <CardContent className="space-y-4 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                This removes only records tagged as development sample data (demo customers, devices, jobs, payments,
                and demo inventory) while preserving your real production entries, staff users, roles, and settings.
              </p>
              <Button variant="danger" onClick={() => setClearSampleOpen(true)}>
                <Trash2 className="w-4 h-4" /> Clear Sample Development Data
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Add User Modal */}
      <Modal open={userModalOpen} onClose={() => setUserModalOpen(false)} title="Create Staff Account" size="md">
        <form onSubmit={handleCreateUser} className="space-y-4">
          <FormField label="Full Name" required>
            <Input
              value={userForm.fullName}
              onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
              required
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Email" required>
              <Input
                type="email"
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                required
              />
            </FormField>
            <FormField label="Username" required>
              <Input
                value={userForm.username}
                onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                required
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Password" required>
              <Input
                type="password"
                minLength={6}
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                required
              />
            </FormField>
            <FormField label="Role" required>
              <Select
                value={userForm.roleId}
                onChange={(e) => setUserForm({ ...userForm, roleId: e.target.value })}
                required
              >
                <option value="">Select role...</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.displayName}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setUserModalOpen(false)}>Cancel</Button>
            <Button type="submit">Create User</Button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={editUserModalOpen}
        onClose={() => setEditUserModalOpen(false)}
        title={`Edit User Credentials: ${editingUser?.fullName || ''}`}
        size="md"
      >
        <form onSubmit={handleUpdateUser} className="space-y-4">
          <FormField label="Full Name" required>
            <Input
              value={editUserForm.fullName}
              onChange={(e) => setEditUserForm({ ...editUserForm, fullName: e.target.value })}
              required
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Email" required>
              <Input
                type="email"
                value={editUserForm.email}
                onChange={(e) => setEditUserForm({ ...editUserForm, email: e.target.value })}
                required
              />
            </FormField>
            <FormField label="Username" required>
              <Input
                value={editUserForm.username}
                onChange={(e) => setEditUserForm({ ...editUserForm, username: e.target.value })}
                required
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Phone Number">
              <Input
                type="tel"
                placeholder="Optional"
                value={editUserForm.phone}
                onChange={(e) => setEditUserForm({ ...editUserForm, phone: e.target.value })}
              />
            </FormField>
            <FormField label="Role" required>
              <Select
                value={editUserForm.roleId}
                onChange={(e) => setEditUserForm({ ...editUserForm, roleId: e.target.value })}
                required
                disabled={editingUser?.role?.name === 'ADMIN'}
              >
                <option value="">Select role...</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.displayName}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <FormField
            label="New Password"
            hint="Leave blank to keep current password, or enter at least 6 characters to change password"
          >
            <div className="relative">
              <Input
                type="password"
                minLength={6}
                placeholder="•••••••• (leave empty to keep current)"
                value={editUserForm.password}
                onChange={(e) => setEditUserForm({ ...editUserForm, password: e.target.value })}
              />
              <Key className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </FormField>
          {editingUser?.role?.name !== 'ADMIN' && (
            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="editUserIsActive"
                checked={editUserForm.isActive}
                onChange={(e) => setEditUserForm({ ...editUserForm, isActive: e.target.checked })}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
              <label htmlFor="editUserIsActive" className="text-xs font-medium cursor-pointer text-slate-700 dark:text-slate-300">
                User account is Active (allowed to login)
              </label>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button variant="outline" type="button" onClick={() => setEditUserModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">
              <Save className="w-4 h-4 mr-1" /> Update Credentials
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingUser)}
        onClose={() => setDeletingUser(null)}
        onConfirm={handleDeleteUser}
        loading={deletingUserLoading}
        title="Delete Staff User Account"
        message={`Are you sure you want to permanently delete "${deletingUser?.fullName}" (@${deletingUser?.username})? Any historical job cards, payments, or records authored by this user will be safely preserved.`}
        confirmText="Delete User"
      />

      <ConfirmDialog
        open={clearSampleOpen}
        onClose={() => setClearSampleOpen(false)}
        onConfirm={handleClearSampleData}
        loading={clearingSample}
        title="Clear Sample Development Data"
        message="This will permanently delete all pre-seeded sample customers, devices, job cards, payments, and sample spare parts. Any real records you created will remain untouched."
        confirmText="Yes, Remove Sample Data"
      />
    </div>
  );
}
