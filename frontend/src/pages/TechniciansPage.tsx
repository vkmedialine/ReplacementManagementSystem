import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Phone, Mail, Wrench, Edit2, Eye, Trash2, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { Card, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input, Textarea, FormField } from '../components/ui/Input';
import { Modal, ConfirmDialog } from '../components/ui/Modal';
import { Badge, StatusBadge } from '../components/ui/Badge';
import type { Technician } from '../types';
import { formatCurrency, formatDate, getApiErrorMessage } from '../utils/format';

export function TechniciansPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();

  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Technician | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingTech, setDeletingTech] = useState<Technician | null>(null);
  const [deletingLoading, setDeletingLoading] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [detail, setDetail] = useState<any>(null);

  const [form, setForm] = useState({
    name: '',
    mobile: '',
    email: '',
    specialization: '',
    notes: '',
    isActive: true,
    createLoginAccount: false,
    updateLoginCredentials: false,
    username: '',
    password: '',
  });

  const fetchTechnicians = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/technicians');
      setTechnicians(res.data.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTechnicians();
  }, [fetchTechnicians]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      mobile: '',
      email: '',
      specialization: '',
      notes: '',
      isActive: true,
      createLoginAccount: false,
      updateLoginCredentials: false,
      username: '',
      password: '',
    });
    setFormOpen(true);
  };

  const openEdit = (t: Technician) => {
    setEditing(t);
    setForm({
      name: t.name,
      mobile: t.mobile,
      email: t.email || '',
      specialization: t.specialization || '',
      notes: t.notes || '',
      isActive: t.isActive,
      createLoginAccount: false,
      updateLoginCredentials: false,
      username: t.user?.username || '',
      password: '',
    });
    setFormOpen(true);
  };

  const openHistory = async (id: number) => {
    try {
      const res = await api.get(`/technicians/${id}`);
      setDetail(res.data.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const basePayload = {
        name: form.name.trim(),
        mobile: form.mobile.trim(),
        email: form.email.trim() || null,
        specialization: form.specialization.trim() || null,
        notes: form.notes.trim() || null,
        isActive: form.isActive,
      };

      if (editing) {
        const updatePayload: Record<string, unknown> = { ...basePayload };
        if (!editing.user && form.createLoginAccount) {
          if (form.username.trim().length < 3) {
            toast.error('Username must be at least 3 characters');
            setSaving(false);
            return;
          }
          if (form.password.trim().length < 6) {
            toast.error('Password must be at least 6 characters');
            setSaving(false);
            return;
          }
          updatePayload.createLoginAccount = true;
          updatePayload.username = form.username.trim();
          updatePayload.password = form.password.trim();
        } else if (editing.user && form.updateLoginCredentials) {
          if (form.username.trim().length < 3) {
            toast.error('Username must be at least 3 characters');
            setSaving(false);
            return;
          }
          if (form.password.trim().length > 0 && form.password.trim().length < 6) {
            toast.error('New password must be at least 6 characters');
            setSaving(false);
            return;
          }
          updatePayload.updateLoginCredentials = true;
          updatePayload.username = form.username.trim();
          if (form.password.trim().length >= 6) {
            updatePayload.password = form.password.trim();
          }
        }
        await api.put(`/technicians/${editing.id}`, updatePayload);
        toast.success('Technician updated');
      } else {
        const createPayload = form.createLoginAccount
          ? {
              ...basePayload,
              createLoginAccount: true,
              username: form.username.trim(),
              password: form.password.trim(),
            }
          : {
              ...basePayload,
              createLoginAccount: false,
            };
        await api.post('/technicians', createPayload);
        toast.success('Technician profile created');
      }
      setFormOpen(false);
      fetchTechnicians();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTechnician = async () => {
    if (!deletingTech) return;
    setDeletingLoading(true);
    try {
      await api.delete(`/technicians/${deletingTech.id}`);
      toast.success(`Technician "${deletingTech.name}" deleted`);
      setDeletingTech(null);
      fetchTechnicians();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setDeletingLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Technician Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track technician specializations, job workloads, completion rates, and repair history
          </p>
        </div>
        {hasPermission('technicians.manage') && (
          <Button onClick={openCreate}>
            <Plus className="w-4 h-4" /> Add Technician
          </Button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-56 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {technicians.map((t) => (
            <Card key={t.id} className="overflow-hidden">
              <CardContent className="space-y-4 pb-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white font-bold text-sm">
                      {t.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">{t.name}</h3>
                        {t.user?.username && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-blue-950 px-1.5 py-0.5 text-[11px] font-mono font-semibold text-blue-100 border border-blue-800 dark:bg-[#0f2454] dark:text-blue-200 dark:border-blue-800/80">
                            @{t.user.username}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">{t.employeeCode}</div>
                    </div>
                  </div>
                  <Badge variant={t.isActive ? 'success' : 'default'} className="shrink-0">
                    {t.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>

                <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-2">
                    <Wrench className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                    <span className="truncate">{t.specialization || 'General Hardware & IT'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-400" /> {t.mobile}
                  </div>
                  {t.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-slate-400" /> {t.email}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center dark:bg-slate-800/60">
                  <div>
                    <div className="text-base font-bold text-slate-900 dark:text-white">
                      {t.stats?.totalAssigned ?? 0}
                    </div>
                    <div className="text-[10px] text-slate-500">Assigned</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-emerald-600">{t.stats?.completed ?? 0}</div>
                    <div className="text-[10px] text-slate-500">Completed</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-amber-600">{t.stats?.pending ?? 0}</div>
                    <div className="text-[10px] text-slate-500">Pending</div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs pt-4 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-1">
                    <span className="text-slate-500">Revenue:</span>
                    <strong>{formatCurrency(t.stats?.revenueGenerated)}</strong>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="xs" variant="outline" onClick={() => openHistory(t.id)}>
                      <Eye className="w-3.5 h-3.5" /> Work History
                    </Button>
                    {hasPermission('technicians.manage') && (
                      <>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => openEdit(t)}
                          title="Edit technician"
                          className="text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => setDeletingTech(t)}
                          title="Delete technician"
                          className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Add / Edit Technician Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Technician — ${editing.employeeCode}` : 'Add Technician'}
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Full Name" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Mobile Number" required>
              <Input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} required />
            </FormField>
            <FormField label="Email Address" hint="Optional (used for notifications & login if provided)">
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Specialization">
            <Input
              value={form.specialization}
              onChange={(e) => setForm({ ...form, specialization: e.target.value })}
              placeholder="Chip-level Laptop, Servers, Printers, CCTV..."
            />
          </FormField>
          <FormField label="Notes">
            <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </FormField>

          {editing && (
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
              Technician is Active (available for job assignment)
            </label>
          )}

          {(!editing || !editing.user) ? (
            <div className="rounded-xl border border-slate-200 p-3.5 space-y-3 dark:border-slate-800">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={form.createLoginAccount}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      createLoginAccount: e.target.checked,
                      ...(e.target.checked && !form.username && form.name
                        ? {
                            username: form.name
                              .trim()
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, '_')
                              .replace(/^_|_$/g, ''),
                          }
                        : {}),
                    })
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
                Create Username &amp; Password for Technician Login
              </label>
              {form.createLoginAccount && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <FormField label="Login Username" required hint="Minimum 3 characters">
                    <Input
                      value={form.username}
                      onChange={(e) => setForm({ ...form, username: e.target.value })}
                      placeholder="e.g. rahul_tech"
                      minLength={3}
                      required
                    />
                  </FormField>
                  <FormField label="Login Password" required hint="Minimum 6 characters">
                    <Input
                      type="password"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="••••••"
                      minLength={6}
                      required
                    />
                  </FormField>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
                  <KeyRound className="w-3.5 h-3.5" /> Login Account Linked: @{editing.user.username}
                </span>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={form.updateLoginCredentials}
                  onChange={(e) =>
                    setForm({ ...form, updateLoginCredentials: e.target.checked, password: '' })
                  }
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
                Update Technician Login Username / Password
              </label>
              {form.updateLoginCredentials && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <FormField label="Login Username" required>
                    <Input
                      value={form.username}
                      onChange={(e) => setForm({ ...form, username: e.target.value })}
                      minLength={3}
                      required
                    />
                  </FormField>
                  <FormField label="New Password" hint="Leave blank to keep existing password">
                    <Input
                      type="password"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="•••••• (optional)"
                      minLength={6}
                    />
                  </FormField>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>{editing ? 'Save Changes' : 'Create Technician'}</Button>
          </div>
        </form>
      </Modal>

      {/* Technician Work History Modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.name} (${detail.employeeCode})` : ''}
        subtitle={detail?.specialization || 'Technician Work History'}
        size="xl"
      >
        {detail && (
          <div className="space-y-4">
            <h4 className="text-xs font-semibold uppercase text-slate-500">
              Assigned Jobs ({detail.assignedJobs?.length || 0})
            </h4>
            <div className="space-y-2">
              {(detail.assignedJobs || []).map((j: any) => (
                <div
                  key={j.id}
                  onClick={() => {
                    setDetail(null);
                    navigate(`/jobs/${j.id}`);
                  }}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs hover:border-blue-400 cursor-pointer dark:border-slate-800"
                >
                  <div>
                    <div className="font-bold text-blue-600">{j.jobNumber}</div>
                    <div>
                      {j.device?.brand} {j.device?.modelNumber} · {j.customer?.name}
                    </div>
                    <div className="text-[11px] text-slate-500">{formatDate(j.registrationDate)}</div>
                  </div>
                  <div className="text-right space-y-1">
                    <StatusBadge status={j.status} />
                    <div className="font-semibold">{formatCurrency(j.totalAmount)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingTech)}
        onClose={() => setDeletingTech(null)}
        onConfirm={handleDeleteTechnician}
        loading={deletingLoading}
        title="Delete Technician Profile"
        message={`Are you sure you want to delete "${deletingTech?.name}" (${deletingTech?.employeeCode})? Existing job cards assigned to this technician will be safely unassigned and preserved.`}
        confirmText="Delete Technician"
      />
    </div>
  );
}
