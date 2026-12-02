import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  QrCode,
  Smartphone,
  CheckCircle2,
  RefreshCw,
  LogOut,
  Zap,
  BatteryCharging,
  Send,
  Copy,
  Check,
  WifiOff,
} from 'lucide-react';
import { Card, CardContent, CardHeader } from '../ui/Card';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Badge } from '../ui/Badge';
import { api } from '../../services/api';
import { useSocket } from '../../hooks/useSocket';
import { toast } from 'sonner';

export interface WhatsAppSessionState {
  status: 'DISCONNECTED' | 'SCAN_QR_CODE' | 'CONNECTED';
  qrCode: string | null;
  qrSvg: string | null;
  pairingCode?: string | null;
  expiresAt: string | null;
  ttlSeconds: number;
  phone: string | null;
  displayName: string | null;
  platform: string;
  battery: number;
  connectedAt: string | null;
  deliveryMode: string;
}

interface WhatsAppWebQrPanelProps {
  canEdit?: boolean;
  onSessionUpdated?: (session: WhatsAppSessionState) => void;
}

export function WhatsAppWebQrPanel({
  canEdit = true,
  onSessionUpdated,
}: WhatsAppWebQrPanelProps) {
  const { socket } = useSocket();
  const [session, setSession] = useState<WhatsAppSessionState>({
    status: 'DISCONNECTED',
    qrCode: null,
    qrSvg: null,
    pairingCode: null,
    expiresAt: null,
    ttlSeconds: 35,
    phone: null,
    displayName: null,
    platform: 'WhatsApp Web (Multi-Device)',
    battery: 89,
    connectedAt: null,
    deliveryMode: 'WHATSAPP_WEB',
  });

  const [activeTab, setActiveTab] = useState<'qr' | 'phone'>('qr');
  const [copiedCode, setCopiedCode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [countdown, setCountdown] = useState(35);

  const [pairingPhone, setPairingPhone] = useState('');
  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState(
    'Hello! This is a test message sent directly via VK Medialine WhatsApp Web QR Login.'
  );
  const [sendingTest, setSendingTest] = useState(false);
  const autoStartedRef = useRef(false);
  const onSessionUpdatedRef = useRef(onSessionUpdated);
  onSessionUpdatedRef.current = onSessionUpdated;
  const lastStatusRef = useRef<WhatsAppSessionState['status'] | null>(null);

  const applySession = useCallback(
    (next: WhatsAppSessionState, notifyOnTransition = false) => {
      setSession(next);
      setCountdown(next.ttlSeconds || 35);
      const prevStatus = lastStatusRef.current;
      lastStatusRef.current = next.status;
      if (notifyOnTransition && prevStatus !== null && prevStatus !== next.status) {
        onSessionUpdatedRef.current?.(next);
      }
    },
    []
  );

  const fetchSession = useCallback(async () => {
    try {
      const res = await api.get('/whatsapp/session');
      if (res.data?.data) {
        const data = res.data.data as WhatsAppSessionState;
        // Only notify parent if status changed during polling (e.g. SCAN_QR_CODE -> CONNECTED)
        const shouldNotify =
          lastStatusRef.current !== null &&
          lastStatusRef.current !== data.status &&
          (data.status === 'CONNECTED' || data.status === 'DISCONNECTED');
        applySession(data, shouldNotify);
        return data;
      }
    } catch (err) {
      console.error('Failed to load WhatsApp session:', err);
    } finally {
      setLoading(false);
    }
    return null;
  }, [applySession]);

  const startQrSession = useCallback(
    async (phoneForPairing?: string) => {
      try {
        setRefreshing(true);
        const res = await api.post('/whatsapp/session/start', {
          phone: typeof phoneForPairing === 'string' && phoneForPairing.trim()
            ? phoneForPairing.trim()
            : undefined,
        });
        if (res.data?.data) {
          const data = res.data.data as WhatsAppSessionState;
          applySession(data, false);
          if (phoneForPairing && data.pairingCode) {
            toast.success('Pairing code generated: ' + data.pairingCode);
          }
        }
      } catch (err: any) {
        toast.error(
          'Failed to initialize WhatsApp QR session: ' +
            (err.response?.data?.message || err.message)
        );
      } finally {
        setRefreshing(false);
      }
    },
    [applySession]
  );

  // Initial load: fetch status and auto-start QR when disconnected
  useEffect(() => {
    fetchSession().then((curr) => {
      if (canEdit && curr && curr.status !== 'CONNECTED' && !autoStartedRef.current) {
        autoStartedRef.current = true;
        startQrSession();
      }
    });
  }, [fetchSession, startQrSession, canEdit]);

  // Listen to real-time Socket.IO events
  useEffect(() => {
    if (!socket) return;

    const onQrUpdated = (payload: any) => {
      setSession((prev) => ({ ...prev, ...payload }));
      if (typeof payload.ttlSeconds === 'number') {
        setCountdown(payload.ttlSeconds);
      }
    };

    const onConnected = (payload: WhatsAppSessionState) => {
      applySession(payload, true);
      toast.success(
        `WhatsApp Web connected! Linked to ${payload.phone || 'your phone'}.`
      );
    };

    const onDisconnected = (payload: any) => {
      setSession((prev) => {
        const next = {
          ...prev,
          status: 'DISCONNECTED' as const,
          phone: null,
          connectedAt: null,
          ...payload,
        };
        if (lastStatusRef.current !== 'DISCONNECTED') {
          lastStatusRef.current = 'DISCONNECTED';
          onSessionUpdatedRef.current?.(next);
        }
        return next;
      });
    };

    socket.on('whatsapp:qr_updated', onQrUpdated);
    socket.on('whatsapp:session_connected', onConnected);
    socket.on('whatsapp:session_disconnected', onDisconnected);

    return () => {
      socket.off('whatsapp:qr_updated', onQrUpdated);
      socket.off('whatsapp:session_connected', onConnected);
      socket.off('whatsapp:session_disconnected', onDisconnected);
    };
  }, [socket, applySession]);

  // Live countdown & status poll while waiting for scan
  useEffect(() => {
    if (session.status !== 'SCAN_QR_CODE') return;

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          if (canEdit) startQrSession(activeTab === 'phone' ? pairingPhone : undefined);
          return 35;
        }
        return prev - 1;
      });
    }, 1000);

    const poll = setInterval(() => {
      fetchSession();
    }, 4000);

    return () => {
      clearInterval(timer);
      clearInterval(poll);
    };
  }, [session.status, canEdit, activeTab, pairingPhone, startQrSession, fetchSession]);

  const handleDisconnect = async () => {
    try {
      setDisconnecting(true);
      const res = await api.post('/whatsapp/session/disconnect');
      applySession(res.data.data, true);
      toast.info('WhatsApp Web session disconnected');
      if (canEdit) {
        startQrSession();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to disconnect session');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleCopyCode = () => {
    if (!session.pairingCode) return;
    navigator.clipboard.writeText(session.pairingCode);
    setCopiedCode(true);
    toast.success('Pairing code copied: ' + session.pairingCode);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleSendTestMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhone.trim()) {
      toast.error('Please enter a recipient phone number');
      return;
    }
    try {
      setSendingTest(true);
      const res = await api.post('/whatsapp/session/test-message', {
        phone: testPhone,
        message: testMessage,
      });
      toast.success(
        res.data?.message || 'Test message sent via WhatsApp Web QR session!'
      );
    } catch (err: any) {
      toast.error(
        err.response?.data?.message || err.message || 'Failed to send test message'
      );
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="WhatsApp Web QR Code Login"
        subtitle="Link your WhatsApp number via QR code — all automated and manual WhatsApp messages send directly from this logged-in session"
        action={
          <Badge
            variant={
              session.status === 'CONNECTED'
                ? 'success'
                : session.status === 'SCAN_QR_CODE'
                  ? 'warning'
                  : 'default'
            }
            className="gap-1.5"
          >
            {session.status === 'CONNECTED' ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Connected ({session.phone || 'Linked'})
              </>
            ) : session.status === 'SCAN_QR_CODE' ? (
              <>
                <QrCode className="w-3 h-3" /> Waiting for QR Scan
              </>
            ) : (
              <>
                <WifiOff className="w-3 h-3" /> Not Connected
              </>
            )}
          </Badge>
        }
      />

      <CardContent className="space-y-5">
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <Zap className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div>
            <strong className="font-semibold">Unified WhatsApp Web Multi-Device Session</strong>
            <p className="text-[11px] text-emerald-700/90 dark:text-emerald-400/90 mt-0.5">
              Once linked here, every Job Card notification, Payment Reminder, Tracking Link,
              Replacement update, and WhatsApp Center message is delivered automatically from your
              linked WhatsApp number.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Checking WhatsApp Web QR session...
          </div>
        ) : session.status === 'CONNECTED' ? (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-md shadow-emerald-500/20">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    WhatsApp Web Session Active
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Linked Phone:{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono">
                      {session.phone || 'Connected'}
                    </span>
                    {session.displayName ? ` • ${session.displayName}` : ''}
                  </p>
                </div>
              </div>

              {canEdit && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={handleDisconnect}
                  loading={disconnecting}
                  className="text-xs gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Disconnect Session
                </Button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-slate-400 text-[11px]">Platform</span>
                <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                  {session.platform}
                </div>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-slate-400 text-[11px]">Dispatch Status</span>
                <div className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  Ready to Send
                </div>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-slate-400 text-[11px]">Connection</span>
                <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5 flex items-center gap-1">
                  <BatteryCharging className="w-3.5 h-3.5 text-emerald-500" /> Active
                </div>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                <span className="text-slate-400 text-[11px]">Linked Since</span>
                <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                  {session.connectedAt
                    ? new Date(session.connectedAt).toLocaleDateString()
                    : 'Active'}
                </div>
              </div>
            </div>

            {/* Direct QR Session Test Dispatcher */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/20 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <Send className="w-3.5 h-3.5 text-emerald-600" />
                Send Test Message via Logged-in WhatsApp QR
              </div>
              <form onSubmit={handleSendTestMessage} className="grid sm:grid-cols-3 gap-2.5">
                <Input
                  placeholder="Recipient Mobile (e.g. 9876543210)"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  className="h-9 text-xs"
                />
                <Input
                  placeholder="Message body"
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  className="h-9 text-xs"
                />
                <Button
                  type="submit"
                  variant="whatsapp"
                  size="sm"
                  loading={sendingTest}
                  className="h-9 text-xs gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send Test Message
                </Button>
              </form>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('qr');
                    if (canEdit && !session.qrSvg) startQrSession();
                  }}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'qr'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                  Scan QR Code
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('phone')}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'phone'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                  Link with Phone Number
                </button>
              </div>
            </div>

            {activeTab === 'qr' ? (
              <div className="grid md:grid-cols-2 gap-6 items-center">
                <div className="flex flex-col items-center justify-center p-5 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-xs text-center">
                  <div className="p-3.5 rounded-2xl bg-white shadow-sm border-2 border-emerald-500/40 flex items-center justify-center">
                    {session.qrSvg ? (
                      <img
                        src={session.qrSvg}
                        alt="WhatsApp Web QR Code"
                        className="w-52 h-52 sm:w-60 sm:h-60 object-contain rounded-md select-none"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    ) : (
                      <div className="w-52 h-52 sm:w-60 sm:h-60 flex flex-col items-center justify-center bg-slate-50 rounded-lg text-slate-400">
                        <RefreshCw className="w-8 h-8 animate-spin text-emerald-600 mb-2" />
                        <span className="text-xs">Generating WhatsApp QR...</span>
                      </div>
                    )}
                  </div>

                  <div className="w-full max-w-xs mt-4 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>QR auto-refreshes in:</span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {countdown}s
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-1000 ease-linear rounded-full"
                        style={{ width: `${Math.min(100, (countdown / 35) * 100)}%` }}
                      />
                    </div>

                    {canEdit && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => startQrSession()}
                        loading={refreshing}
                        className="w-full text-xs gap-1.5 mt-1"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Refresh QR Code
                      </Button>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-emerald-600" />
                    How to connect WhatsApp on your phone:
                  </h4>
                  <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                    <div className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                        1
                      </span>
                      <span>
                        Open <strong>WhatsApp</strong> on your mobile phone.
                      </span>
                    </div>
                    <div className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                        2
                      </span>
                      <span>
                        Tap <strong>Settings</strong> (iPhone) or <strong>⋮ Menu</strong> (Android).
                      </span>
                    </div>
                    <div className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                        3
                      </span>
                      <span>
                        Go to <strong>Linked Devices</strong> → <strong>Link a Device</strong>.
                      </span>
                    </div>
                    <div className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                        4
                      </span>
                      <span>
                        Scan this QR code; the status above updates to <strong>Connected</strong>{' '}
                        automatically.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-6 items-center">
                <div className="flex flex-col items-center justify-center p-5 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-xs text-center space-y-4">
                  <div className="w-full space-y-2 text-left">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      WhatsApp Phone Number (with country code, e.g. 919876543210)
                    </label>
                    <div className="flex gap-2">
                      <Input
                        placeholder="919876543210"
                        value={pairingPhone}
                        onChange={(e) => setPairingPhone(e.target.value)}
                        className="h-9 text-xs font-mono"
                      />
                      <Button
                        size="sm"
                        onClick={() => startQrSession(pairingPhone)}
                        loading={refreshing}
                        disabled={!canEdit || pairingPhone.replace(/\D/g, '').length < 10}
                      >
                        Get Code
                      </Button>
                    </div>
                  </div>

                  {session.pairingCode ? (
                    <div className="flex items-center gap-3 px-6 py-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border-2 border-emerald-500/40">
                      <span className="font-mono text-2xl font-black tracking-widest text-emerald-700 dark:text-emerald-300">
                        {session.pairingCode}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        title="Copy pairing code"
                        className="p-1.5 rounded-lg bg-white dark:bg-slate-800 text-emerald-600 hover:bg-emerald-100 transition shadow-xs"
                      >
                        {copiedCode ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      Enter your phone number with country code above and click{' '}
                      <strong>Get Code</strong> to receive your 8-character WhatsApp pairing code.
                    </p>
                  )}
                </div>

                <div className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Link with phone number steps:
                  </h4>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                    1. Open WhatsApp → <strong>Linked Devices</strong> → <strong>Link a Device</strong>.
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                    2. Tap <strong>Link with phone number instead</strong> at the bottom of the camera screen.
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                    3. Enter the 8-character code displayed here on your phone.
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
