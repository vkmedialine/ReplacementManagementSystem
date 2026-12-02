import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { FormField, Input } from '../ui/Input';

export interface AdminFormValues {
  fullName: string;
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}

interface AdminAccountStepProps {
  adminExists: boolean;
  submitting: boolean;
  error: string | null;
  onSubmit: (values: AdminFormValues) => void;
  onBack: () => void;
  onNextExisting: () => void;
}

export function AdminAccountStep({
  adminExists,
  submitting,
  error,
  onSubmit,
  onBack,
  onNextExisting,
}: AdminAccountStepProps) {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const checks = useMemo(
    () => [
      { label: 'At least 8 characters', ok: password.length >= 8 },
      { label: 'One uppercase letter (A-Z)', ok: /[A-Z]/.test(password) },
      { label: 'One lowercase letter (a-z)', ok: /[a-z]/.test(password) },
      { label: 'One number (0-9)', ok: /\d/.test(password) },
      { label: 'One special character (!@#$...)', ok: /[^A-Za-z0-9]/.test(password) },
    ],
    [password]
  );

  const passedCount = checks.filter((c) => c.ok).length;
  const allStrong = passedCount === checks.length;
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  if (adminExists) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Super Administrator Account
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Administrator protection is active. Only one initial Super Administrator can be created during setup.
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/30 space-y-2">
          <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300 font-semibold text-sm">
            <UserCheck className="w-5 h-5" />
            Super Administrator Already Configured
          </div>
          <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
            Your primary Super Administrator account has already been created and secured with bcrypt hashing.
            For security, existing administrator accounts cannot be overwritten or recreated via the setup wizard.
          </p>
        </div>

        <div className="flex items-center justify-between pt-2">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" /> Back
          </Button>
          <Button onClick={onNextExisting}>
            Continue to Initial Settings <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </div>
    );
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (fullName.trim().length < 2) {
      setLocalError('Administrator full name must be at least 2 characters.');
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username.trim())) {
      setLocalError('Username must be 3-30 characters (letters, numbers, dots, underscores, or hyphens).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (!allStrong) {
      setLocalError('Please choose a stronger password that meets all listed security rules.');
      return;
    }
    if (!passwordsMatch) {
      setLocalError('Password and Confirm Password do not match.');
      return;
    }

    onSubmit({
      fullName: fullName.trim(),
      username: username.trim().toLowerCase(),
      email: email.trim().toLowerCase(),
      password,
      confirmPassword,
    });
  };

  const displayError = localError || error;

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Create Super Administrator Account
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            This account receives full Super Administrator privileges for configuring and managing the platform.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 shrink-0">
          <ShieldCheck className="w-3.5 h-3.5" /> Super Admin
        </span>
      </div>

      {displayError && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{displayError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormField label="Administrator Full Name" required className="sm:col-span-2">
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Rajesh Sharma"
              className="pl-9"
              required
            />
          </div>
        </FormField>

        <FormField label="Username" required hint="Lowercase letters, numbers, '.', '_', '-' (min 3 chars)">
          <div className="relative">
            <UserCheck className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. sysadmin"
              className="pl-9"
              autoComplete="username"
              required
            />
          </div>
        </FormField>

        <FormField label="Email Address" required>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@yourcompany.com"
              className="pl-9"
              autoComplete="email"
              required
            />
          </div>
        </FormField>

        <FormField label="Password" required>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a strong password"
              className="pl-9 pr-9"
              autoComplete="new-password"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </FormField>

        <FormField
          label="Confirm Password"
          required
          error={
            confirmPassword.length > 0 && !passwordsMatch ? 'Passwords do not match' : undefined
          }
        >
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              type={showConfirm ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="pl-9 pr-9"
              autoComplete="new-password"
              required
            />
            <button
              type="button"
              onClick={() => setShowConfirm((prev) => !prev)}
              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5"
              aria-label={showConfirm ? 'Hide password' : 'Show password'}
            >
              {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </FormField>
      </div>

      {/* Password Strength Card */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40 space-y-3">
        <div className="flex items-center justify-between text-xs font-medium">
          <span className="text-slate-600 dark:text-slate-300">Password Strength</span>
          <span
            className={
              allStrong
                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                : passedCount >= 3
                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400'
            }
          >
            {allStrong ? 'Strong Password' : passedCount >= 3 ? 'Moderate' : 'Requirements Incomplete'}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-colors ${
                idx < passedCount
                  ? allStrong
                    ? 'bg-emerald-500'
                    : passedCount >= 3
                    ? 'bg-amber-500'
                    : 'bg-red-500'
                  : 'bg-slate-200 dark:bg-slate-700'
              }`}
            />
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
          {checks.map((c) => (
            <div
              key={c.label}
              className={`flex items-center gap-1.5 text-[11px] ${
                c.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {c.ok ? <Check className="w-3.5 h-3.5 shrink-0" /> : <X className="w-3.5 h-3.5 shrink-0 opacity-60" />}
              <span>{c.label}</span>
            </div>
          ))}
          {confirmPassword.length > 0 && (
            <div
              className={`flex items-center gap-1.5 text-[11px] ${
                passwordsMatch ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
              }`}
            >
              {passwordsMatch ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <X className="w-3.5 h-3.5 shrink-0" />}
              <span>{passwordsMatch ? 'Passwords match' : 'Passwords must match'}</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between pt-2">
        <Button variant="outline" onClick={onBack} disabled={submitting}>
          <ArrowLeft className="w-4 h-4" /> Back
        </Button>
        <Button type="submit" loading={submitting}>
          Create Administrator &amp; Continue <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
    </form>
  );
}
