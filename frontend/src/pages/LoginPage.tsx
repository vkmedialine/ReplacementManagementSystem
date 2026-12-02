import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Wrench, Lock, User, Search, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../hooks/useAuth';
import { useSetup } from '../hooks/useSetup';
import { api } from '../services/api';
import { Button } from '../components/ui/Button';
import { Input, FormField } from '../components/ui/Input';
import { getApiErrorMessage } from '../utils/format';

export function LoginPage() {
  const { login } = useAuth();
  const { setupStatus } = useSetup();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [branding, setBranding] = useState<{
    appName?: string;
    companyName?: string;
    logoUrl?: string | null;
  }>({
    appName: setupStatus?.appName || 'Service Center Management',
    companyName: setupStatus?.companyName || 'Service Center',
    logoUrl: setupStatus?.logoUrl || null,
  });

  useEffect(() => {
    api
      .get('/public/company-info')
      .then((res) => {
        if (res.data?.data) {
          setBranding(res.data.data);
          if (res.data.data.appName || res.data.data.companyName) {
            document.title = res.data.data.appName || res.data.data.companyName;
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await login(identifier.trim(), password);
      toast.success('Signed in successfully');
      navigate('/');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Invalid credentials'));
    } finally {
      setLoading(false);
    }
  };

  const titleText = branding.appName || branding.companyName || 'Service Center Management';

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center text-white space-y-2">
          {branding.logoUrl ? (
            <img
              src={branding.logoUrl}
              alt={branding.companyName || 'Logo'}
              className="mx-auto h-14 w-14 rounded-2xl object-cover border border-white/20 shadow-lg bg-white"
            />
          ) : (
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 shadow-lg shadow-blue-600/30">
              <Wrench className="w-7 h-7" />
            </div>
          )}
          <h1 className="text-2xl font-bold tracking-tight">{titleText}</h1>
          <p className="text-sm text-blue-200/80">
            {branding.companyName && branding.companyName !== titleText
              ? branding.companyName
              : 'Computer Hardware & IT Repair Operations Platform'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 shadow-2xl">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Sign in to your account
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Enter your administrator or staff credentials to continue.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <FormField label="Email or Username" required>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <Input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter your email or username"
                  className="pl-9"
                  autoComplete="username"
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
                  placeholder="Enter your password"
                  className="pl-9 pr-9"
                  autoComplete="current-password"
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

            <Button type="submit" loading={loading} className="w-full h-10">
              Sign In to Dashboard
            </Button>
          </form>
        </div>

        <div className="text-center">
          <Link
            to="/track-job"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-medium text-blue-100 hover:bg-white/20 transition"
          >
            <Search className="w-3.5 h-3.5" /> Customer? Track Your Repair Job Status
          </Link>
        </div>
      </div>
    </div>
  );
}
