import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  ArrowRight,
  CalendarPlus,
  Check,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Palette,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  OWNER_ADMIN_EMAIL,
  OperationType,
  auth,
  computeSubscriberLoginKey,
  db,
  googleProvider,
  handleFirestoreError,
} from '../firebase';
import type { IptvServer, SubscriberRecord } from '../types';
import {
  BG_TONES,
  THEME_PRESETS,
  type AppBranding,
  type BgToneId,
  type ThemePresetId,
} from '../utils/theme';

interface AdminPanelProps {
  branding: AppBranding;
  onBrandingSaved: (next: AppBranding) => void;
  onBack: () => void;
}

type AdminTab = 'subscribers' | 'servers' | 'theme';

function addDaysIso(baseIso: string, days: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(baseIso) ? new Date(`${baseIso}T00:00:00Z`) : new Date();
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const start = base.getTime() > today.getTime() ? base : today;
  const next = new Date(start.getTime() + days * 86400000);
  return next.toISOString().slice(0, 10);
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function AdminPanel({ branding, onBrandingSaved, onBack }: AdminPanelProps) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);

  const [tab, setTab] = useState<AdminTab>('subscribers');
  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [servers, setServers] = useState<IptvServer[]>([]);
  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>([]);
  const [search, setSearch] = useState('');

  // Server form state
  const [showServerForm, setShowServerForm] = useState(false);
  const [editingServerId, setEditingServerId] = useState<string | null>(null);
  const [srvName, setSrvName] = useState('');
  const [srvType, setSrvType] = useState<'xtream' | 'm3u'>('xtream');
  const [srvUrl, setSrvUrl] = useState('');
  const [srvNotes, setSrvNotes] = useState('');
  const [srvActive, setSrvActive] = useState(true);
  const [srvDefault, setSrvDefault] = useState(false);

  // Subscriber form state
  const [showSubForm, setShowSubForm] = useState(false);
  const [editingSub, setEditingSub] = useState<SubscriberRecord | null>(null);
  const [subName, setSubName] = useState('');
  const [subUsername, setSubUsername] = useState('');
  const [subPassword, setSubPassword] = useState('');
  const [showSubPass, setShowSubPass] = useState(false);
  const [subServerId, setSubServerId] = useState('');
  const [subExpires, setSubExpires] = useState(addDaysIso(getTodayIso(), 30));
  const [subStatus, setSubStatus] = useState<'active' | 'suspended'>('active');
  const [subMaxDevices, setSubMaxDevices] = useState(1);
  const [subPhone, setSubPhone] = useState('');
  const [subNotes, setSubNotes] = useState('');

  // Branding draft state
  const [draftAppName, setDraftAppName] = useState(branding.appName);
  const [draftTagline, setDraftTagline] = useState(branding.tagline);
  const [draftPreset, setDraftPreset] = useState<ThemePresetId>(branding.themePreset);
  const [draftAccent, setDraftAccent] = useState(branding.accentColor);
  const [draftBgTone, setDraftBgTone] = useState<BgToneId>(branding.bgTone);

  useEffect(() => {
    setDraftAppName(branding.appName);
    setDraftTagline(branding.tagline);
    setDraftPreset(branding.themePreset);
    setDraftAccent(branding.accentColor);
    setDraftBgTone(branding.bgTone);
  }, [branding]);

  // Monitor auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setIsAuthorizedAdmin(false);
        setAuthReady(true);
        return;
      }

      if (nextUser.emailVerified && nextUser.email === OWNER_ADMIN_EMAIL) {
        setIsAuthorizedAdmin(true);
        setAuthReady(true);
        return;
      }

      try {
        const snap = await getDoc(doc(db, 'admins', nextUser.uid));
        setIsAuthorizedAdmin(nextUser.emailVerified && snap.exists());
      } catch {
        setIsAuthorizedAdmin(false);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const loadPanelData = useCallback(async () => {
    if (!auth.currentUser || !isAuthorizedAdmin) return;
    setLoadingData(true);
    try {
      const [srvSnap, subSnap] = await Promise.all([
        getDocs(query(collection(db, 'servers'), limit(100))),
        getDocs(query(collection(db, 'subscribers'), limit(200))),
      ]);

      const srvList: IptvServer[] = srvSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          type: data.type === 'm3u' ? 'm3u' : 'xtream',
          serverUrl: String(data.serverUrl || ''),
          isActive: Boolean(data.isActive),
          isDefault: Boolean(data.isDefault),
          notes: String(data.notes || ''),
          ownerId: String(data.ownerId || ''),
        };
      });

      const subList: SubscriberRecord[] = subSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          displayName: String(data.displayName || ''),
          username: String(data.username || ''),
          loginKey: String(data.loginKey || ''),
          serverId: String(data.serverId || ''),
          serverName: String(data.serverName || ''),
          status: data.status === 'suspended' ? 'suspended' : 'active',
          expiresAt: String(data.expiresAt || ''),
          maxDevices: Number(data.maxDevices || 1),
          phone: String(data.phone || ''),
          notes: String(data.notes || ''),
          ownerId: String(data.ownerId || ''),
        };
      });

      setServers(srvList);
      setSubscribers(subList);

      const defaultSrv = srvList.find((s) => s.isDefault) || srvList[0];
      if (defaultSrv && !subServerId) {
        setSubServerId(defaultSrv.id);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'servers/subscribers');
    } finally {
      setLoadingData(false);
    }
  }, [isAuthorizedAdmin, subServerId]);

  useEffect(() => {
    if (authReady && isAuthorizedAdmin) {
      loadPanelData().catch(() => {
        showToast('err', 'تعذر تحميل بيانات لوحة التحكم');
      });
    }
  }, [authReady, isAuthorizedAdmin, loadPanelData]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-blocked') {
        showToast('err', 'المتصفح منع نافذة تسجيل الدخول. اسمح بالنوافذ المنبثقة ثم حاول مرة أخرى.');
      } else if (code === 'auth/unauthorized-domain') {
        showToast('err', 'هذا الرابط غير مضاف في Authorized domains داخل إعدادات Firebase Auth.');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        showToast('err', 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else if (code === 'auth/network-request-failed') {
        showToast('err', 'تعذر الاتصال بخدمة تسجيل الدخول. تحقق من الإنترنت ثم حاول مجدداً.');
      } else {
        showToast('err', `تعذر تسجيل الدخول بحساب Google${code ? ` (${code})` : ''}`);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  // ---------------- Server CRUD ----------------
  const resetServerForm = () => {
    setEditingServerId(null);
    setSrvName('');
    setSrvType('xtream');
    setSrvUrl('');
    setSrvNotes('');
    setSrvActive(true);
    setSrvDefault(false);
    setShowServerForm(false);
  };

  const openEditServer = (srv: IptvServer) => {
    setEditingServerId(srv.id);
    setSrvName(srv.name);
    setSrvType(srv.type);
    setSrvUrl(srv.serverUrl);
    setSrvNotes(srv.notes);
    setSrvActive(srv.isActive);
    setSrvDefault(srv.isDefault);
    setShowServerForm(true);
  };

  const handleSaveServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const name = srvName.trim().slice(0, 80);
    const serverUrl = srvUrl.trim().replace(/\/+$/, '').slice(0, 500);
    const notes = srvNotes.trim().slice(0, 300);

    if (!name || !/^https?:\/\/.+$/.test(serverUrl)) {
      showToast('err', 'يرجى إدخال اسم الخادم ورابط صحيح يبدأ بـ http:// أو https://');
      return;
    }

    setSaving(true);
    const serverId = editingServerId || generateId('srv');
    const path = `servers/${serverId}`;

    try {
      if (editingServerId) {
        await updateDoc(doc(db, 'servers', serverId), {
          name,
          type: srvType,
          serverUrl,
          isActive: srvActive,
          isDefault: srvDefault,
          notes,
          updatedAt: serverTimestamp(),
        });
        showToast('ok', 'تم تحديث الخادم بنجاح');
      } else {
        await setDoc(doc(db, 'servers', serverId), {
          name,
          type: srvType,
          serverUrl,
          isActive: srvActive,
          isDefault: srvDefault,
          notes,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('ok', 'تم إضافة الخادم بنجاح');
      }

      resetServerForm();
      await loadPanelData();
    } catch (error) {
      showToast('err', 'تعذر حفظ الخادم');
      handleFirestoreError(error, editingServerId ? OperationType.UPDATE : OperationType.CREATE, path);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteServer = async (srv: IptvServer) => {
    const hasSubs = subscribers.some((s) => s.serverId === srv.id);
    if (hasSubs) {
      showToast('err', 'لا يمكن حذف خادم مرتبط بمشتركين حاليين — انقل المشتركين أولاً');
      return;
    }

    setSaving(true);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'servers', srv.id));
      await batch.commit();
      showToast('ok', 'تم حذف الخادم');
      await loadPanelData();
    } catch (error) {
      showToast('err', 'تعذر حذف الخادم');
      handleFirestoreError(error, OperationType.DELETE, `servers/${srv.id}`);
    } finally {
      setSaving(false);
    }
  };

  // ---------------- Subscriber CRUD ----------------
  const resetSubForm = () => {
    setEditingSub(null);
    setSubName('');
    setSubUsername('');
    setSubPassword('');
    setSubExpires(addDaysIso(getTodayIso(), 30));
    setSubStatus('active');
    setSubMaxDevices(1);
    setSubPhone('');
    setSubNotes('');
    const defaultSrv = servers.find((s) => s.isDefault) || servers[0];
    setSubServerId(defaultSrv?.id || '');
    setShowSubForm(false);
  };

  const openEditSubscriber = (sub: SubscriberRecord) => {
    setEditingSub(sub);
    setSubName(sub.displayName);
    setSubUsername(sub.username);
    setSubPassword('');
    setSubServerId(sub.serverId);
    setSubExpires(sub.expiresAt);
    setSubStatus(sub.status);
    setSubMaxDevices(sub.maxDevices);
    setSubPhone(sub.phone);
    setSubNotes(sub.notes);
    setShowSubForm(true);
  };

  const handleSaveSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const displayName = subName.trim().slice(0, 80);
    const username = subUsername.trim().toLowerCase();
    const server = servers.find((s) => s.id === subServerId);

    if (!displayName) {
      showToast('err', 'يرجى إدخال اسم المشترك');
      return;
    }
    if (!/^[a-zA-Z0-9_.\-]{3,64}$/.test(username)) {
      showToast('err', 'اسم المستخدم يجب أن يكون من 3 أحرف إنجليزية أو أرقام على الأقل');
      return;
    }
    if (!server) {
      showToast('err', 'يرجى إضافة خادم واحد على الأقل أولاً من تبويب الخوادم');
      setTab('servers');
      return;
    }
    if (!editingSub && subPassword.length < 6) {
      showToast('err', 'كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل');
      return;
    }
    if (editingSub && subPassword.length > 0 && subPassword.length < 6) {
      showToast('err', 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(subExpires)) {
      showToast('err', 'تاريخ الانتهاء غير صالح');
      return;
    }

    setSaving(true);
    try {
      const subId = editingSub ? editingSub.id : generateId('sub');
      const maxDevices = Math.max(1, Math.min(10, Math.round(subMaxDevices)));
      const phone = subPhone.trim().slice(0, 32);
      const notes = subNotes.trim().slice(0, 300);

      const batch = writeBatch(db);
      const subRef = doc(db, 'subscribers', subId);

      const isChangingCredentials =
        !editingSub || subPassword.length > 0 || username !== editingSub.username;
      const loginKey = isChangingCredentials
        ? await computeSubscriberLoginKey(username, subPassword)
        : editingSub.loginKey;

      if (!editingSub) {
        batch.set(subRef, {
          displayName,
          username,
          loginKey,
          serverId: server.id,
          serverName: server.name,
          status: subStatus,
          expiresAt: subExpires,
          maxDevices,
          phone,
          notes,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'subscriberLogins', loginKey), {
          subscriberId: subId,
          displayName,
          username,
          serverId: server.id,
          serverName: server.name,
          serverType: server.type,
          serverUrl: server.serverUrl,
          status: subStatus,
          expiresAt: subExpires,
          maxDevices,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        if (loginKey !== editingSub.loginKey) {
          if (!subPassword) {
            showToast('err', 'لتغيير اسم المستخدم يجب إدخال كلمة المرور أيضاً');
            setSaving(false);
            return;
          }
          batch.set(doc(db, 'subscriberLogins', loginKey), {
            subscriberId: subId,
            displayName,
            username,
            serverId: server.id,
            serverName: server.name,
            serverType: server.type,
            serverUrl: server.serverUrl,
            status: subStatus,
            expiresAt: subExpires,
            maxDevices,
            ownerId: editingSub.ownerId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.delete(doc(db, 'subscriberLogins', editingSub.loginKey));
        } else {
          batch.update(doc(db, 'subscriberLogins', loginKey), {
            displayName,
            username,
            serverId: server.id,
            serverName: server.name,
            serverType: server.type,
            serverUrl: server.serverUrl,
            status: subStatus,
            expiresAt: subExpires,
            maxDevices,
            updatedAt: serverTimestamp(),
          });
        }

        batch.update(subRef, {
          displayName,
          username,
          loginKey,
          serverId: server.id,
          serverName: server.name,
          status: subStatus,
          expiresAt: subExpires,
          maxDevices,
          phone,
          notes,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      showToast('ok', editingSub ? 'تم تحديث بيانات المشترك' : 'تم إضافة وتفعيل المشترك');
      resetSubForm();
      await loadPanelData();
    } catch (error) {
      showToast('err', 'تعذر حفظ بيانات المشترك');
      handleFirestoreError(error, OperationType.WRITE, 'subscribers');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSubStatus = async (sub: SubscriberRecord) => {
    const nextStatus = sub.status === 'active' ? 'suspended' : 'active';
    setSaving(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'subscribers', sub.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'subscriberLogins', sub.loginKey), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      showToast('ok', nextStatus === 'active' ? 'تم تفعيل المشترك' : 'تم إيقاف المشترك');
      await loadPanelData();
    } catch (error) {
      showToast('err', 'تعذر تحديث حالة الاشتراك');
      handleFirestoreError(error, OperationType.UPDATE, `subscribers/${sub.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleExtendSub = async (sub: SubscriberRecord, days: number) => {
    const nextExpiry = addDaysIso(sub.expiresAt, days);
    setSaving(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'subscribers', sub.id), {
        expiresAt: nextExpiry,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'subscriberLogins', sub.loginKey), {
        expiresAt: nextExpiry,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      showToast('ok', `تم تمديد الاشتراك حتى ${nextExpiry}`);
      await loadPanelData();
    } catch (error) {
      showToast('err', 'تعذر تمديد الاشتراك');
      handleFirestoreError(error, OperationType.UPDATE, `subscribers/${sub.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSubscriber = async (sub: SubscriberRecord) => {
    setSaving(true);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'subscribers', sub.id));
      batch.delete(doc(db, 'subscriberLogins', sub.loginKey));
      await batch.commit();
      showToast('ok', 'تم حذف المشترك');
      await loadPanelData();
    } catch (error) {
      showToast('err', 'تعذر حذف المشترك');
      handleFirestoreError(error, OperationType.DELETE, `subscribers/${sub.id}`);
    } finally {
      setSaving(false);
    }
  };

  // ---------------- Branding / Theme Save ----------------
  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const appName = draftAppName.trim().slice(0, 40) || 'شاشة';
    const tagline = draftTagline.trim().slice(0, 100);
    const accentColor = /^#[0-9a-fA-F]{6}$/.test(draftAccent) ? draftAccent : '#C61A1E';

    setSaving(true);
    try {
      const ref = doc(db, 'settings', 'branding');
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, {
          appName,
          tagline,
          themePreset: draftPreset,
          accentColor,
          bgTone: draftBgTone,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          appName,
          tagline,
          themePreset: draftPreset,
          accentColor,
          bgTone: draftBgTone,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      onBrandingSaved({
        appName,
        tagline,
        themePreset: draftPreset,
        accentColor,
        bgTone: draftBgTone,
      });
      showToast('ok', 'تم حفظ وتطبيق الثيم والألوان على التطبيق بالكامل');
    } catch (error) {
      showToast('err', 'تعذر حفظ إعدادات المظهر');
      handleFirestoreError(error, OperationType.WRITE, 'settings/branding');
    } finally {
      setSaving(false);
    }
  };

  const today = getTodayIso();
  const filteredSubs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return subscribers;
    return subscribers.filter(
      (s) =>
        s.displayName.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.serverName.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
    );
  }, [subscribers, search]);

  const activeCount = useMemo(
    () => subscribers.filter((s) => s.status === 'active' && s.expiresAt >= today).length,
    [subscribers, today]
  );

  // ---------------- Gate Views ----------------
  if (!authReady) {
    return (
      <div className="min-h-screen brand-canvas flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-white animate-spin" />
      </div>
    );
  }

  if (!user || !isAuthorizedAdmin) {
    return (
      <div className="min-h-screen brand-canvas text-white flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md brand-surface border border-white/10 rounded-2xl p-8 text-center space-y-5 shadow-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl brand-bg flex items-center justify-center">
            <ShieldCheck className="w-8 h-8 text-white" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-white">
              لوحة تحكم {branding.appName}
            </h1>
            <p className="text-sm text-white/60 mt-2 leading-relaxed">
              {user && !isAuthorizedAdmin
                ? `الحساب (${user.email}) غير مصرح له بإدارة لوحة التحكم. يرجى الدخول بحساب المدير المعتمد.`
                : 'سجّل الدخول بحساب المدير لإدارة المشتركين والخوادم وتخصيص ألوان وثيم التطبيق.'}
            </p>
          </div>
          {notice && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium leading-relaxed ${
                notice.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                  : 'bg-red-500/15 border-red-500/40 text-red-200'
              }`}
            >
              {notice.text}
            </div>
          )}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={user && !isAuthorizedAdmin ? handleSignOut : handleSignIn}
              disabled={authBusy}
              className="w-full py-2.5 px-5 text-sm font-medium brand-bg text-white rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              {user && !isAuthorizedAdmin ? 'تسجيل الخروج' : 'الدخول بحساب Google للمدير'}
            </button>
            <button
              type="button"
              onClick={onBack}
              className="w-full py-2.5 px-5 text-sm text-white/75 hover:text-white bg-white/[0.06] hover:bg-white/[0.1] rounded-xl transition-colors cursor-pointer"
            >
              العودة للتطبيق
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen brand-canvas text-white flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-16 brand-surface border-b border-white/[0.08] px-4 sm:px-6">
        <div className="max-w-[1440px] mx-auto h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="px-3 py-1.5 text-xs sm:text-sm font-medium text-white/80 hover:text-white bg-white/[0.06] hover:bg-white/[0.1] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowRight className="w-4 h-4" />
              العودة للتطبيق
            </button>
            <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
              لوحة التحكم
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline text-xs text-white/55 font-mono-num truncate max-w-[200px]">
              {user.email}
            </span>
            <button
              type="button"
              onClick={() => loadPanelData().catch(() => showToast('err', 'تعذر التحديث'))}
              disabled={loadingData}
              title="تحديث البيانات"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-white/70 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              title="تسجيل الخروج"
              className="px-3 py-1.5 text-xs text-white/75 hover:text-white bg-white/[0.06] hover:bg-white/[0.1] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              خروج
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {notice && (
          <div
            className={`px-4 py-3 rounded-xl border text-sm font-medium ${
              notice.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                : 'bg-red-500/15 border-red-500/40 text-red-200'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 brand-surface border border-white/[0.08] rounded-xl">
            <span className="text-xs text-white/55">إجمالي المشتركين</span>
            <span className="block font-mono-num text-2xl font-bold text-white mt-1">
              {subscribers.length}
            </span>
          </div>
          <div className="p-4 brand-surface border border-white/[0.08] rounded-xl">
            <span className="text-xs text-white/55">المشتركون المفعلون</span>
            <span className="block font-mono-num text-2xl font-bold text-emerald-400 mt-1">
              {activeCount}
            </span>
          </div>
          <div className="p-4 brand-surface border border-white/[0.08] rounded-xl">
            <span className="text-xs text-white/55">موقوف / منتهي</span>
            <span className="block font-mono-num text-2xl font-bold text-white/80 mt-1">
              {subscribers.length - activeCount}
            </span>
          </div>
          <div className="p-4 brand-surface border border-white/[0.08] rounded-xl">
            <span className="text-xs text-white/55">الخوادم المضافة</span>
            <span className="block font-mono-num text-2xl font-bold text-white mt-1">
              {servers.length}
            </span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-white/[0.08] pb-3 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('subscribers')}
            className={`px-4 py-2 text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              tab === 'subscribers' ? 'brand-bg text-white' : 'text-white/65 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Users className="w-4 h-4" />
            المشتركون
          </button>
          <button
            type="button"
            onClick={() => setTab('servers')}
            className={`px-4 py-2 text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              tab === 'servers' ? 'brand-bg text-white' : 'text-white/65 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Server className="w-4 h-4" />
            الخوادم
          </button>
          <button
            type="button"
            onClick={() => setTab('theme')}
            className={`px-4 py-2 text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              tab === 'theme' ? 'brand-bg text-white' : 'text-white/65 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Palette className="w-4 h-4" />
            المظهر والألوان
          </button>
        </div>

        {/* Subscribers Tab */}
        {tab === 'subscribers' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-white/40 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث بالاسم أو اسم المستخدم أو الخادم..."
                  className="w-full pr-9 pl-8 py-2 text-sm brand-surface text-white placeholder-white/40 border border-white/[0.08] rounded-lg focus:outline-none focus:border-white/30"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  resetSubForm();
                  if (servers.length === 0) {
                    showToast('err', 'أضف خادماً أولاً من تبويب «الخوادم» لتتمكن من ربط المشترك به');
                    setTab('servers');
                    return;
                  }
                  setShowSubForm(true);
                }}
                className="px-4 py-2 text-sm font-medium brand-bg text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                إضافة مشترك جديد
              </button>
            </div>

            {showSubForm && (
              <form
                onSubmit={handleSaveSubscriber}
                className="p-5 brand-surface border border-white/15 rounded-2xl space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-white">
                    {editingSub ? 'تعديل بيانات المشترك' : 'إضافة وتفعيل مشترك'}
                  </h2>
                  <button
                    type="button"
                    onClick={resetSubForm}
                    className="text-white/55 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs text-white/70 mb-1">الاسم الكامل</label>
                    <input
                      type="text"
                      required
                      value={subName}
                      onChange={(e) => setSubName(e.target.value)}
                      placeholder="مثال: أحمد محمد"
                      className="w-full px-3 py-2 text-sm bg-black/40 text-white border border-white/10 rounded-lg focus:outline-none focus:border-white/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-white/70 mb-1">اسم المستخدم (إنجليزي/أرقام)</label>
                    <input
                      type="text"
                      dir="ltr"
                      required
                      value={subUsername}
                      onChange={(e) => setSubUsername(e.target.value)}
                      placeholder="ahmed2027"
                      className="w-full px-3 py-2 text-sm font-mono bg-black/40 text-white border border-white/10 rounded-lg focus:outline-none focus:border-white/30 text-left"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-white/70 mb-1">
                      كلمة المرور {editingSub ? '(اتركها فارغة للإبقاء عليها)' : ''}
                    </label>
                    <div className="relative">
                      <input
                        type={showSubPass ? 'text' : 'password'}
                        dir="ltr"
                        required={!editingSub}
                        value={subPassword}
                        onChange={(e) => setSubPassword(e.target.value)}
                        placeholder={editingSub ? '••••••' : '6 أحرف على الأقل'}
                        className="w-full pl-3 pr-9 py-2 text-sm font-mono bg-black/40 text-white border border-white/10 rounded-lg focus:outline-none focus:border-white/30 text-left"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSubPass((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white cursor-pointer"
                      >
                        {showSubPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-white/70 mb-1">الخادم المخصص</label>
                    <select
                      required
                      value={subServerId}
                      onChange={(e) => setSubServerId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-black/40 text-white border border-white/10 rounded-lg focus:outline-none focus:border-white/30"
                    >
                      {servers.map((srv) => (
                        <option key={srv.id} value={srv.id}>
                          {srv.name} ({srv.type === 'xtream' ? 'Xtream' : 'M3U'})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-white/70 mb-1">تاريخ الانتهاء</label>
                    <input
                      type="date"
                      required
                      value={subExpires}
                      onChange={(e) => setSubExpires(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono bg-black/40 text-white border border-white/10 rounded-lg focus:outline-none focus:border-white/30"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-white/70 mb-1">الحالة وعدد الأجهزة</label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={subStatus}
                        onChange={(e) => setSubStatus(e.target.value as 'active' | 'suspended')}
                        className="px-2.5 py-2 text-sm bg-black/40 text-white border border-white/10 rounded-lg"
                      >
                        <option value="active">مفعّل</option>
                        <option value="suspended">موقوف</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={subMaxDevices}
                        onChange={(e) => setSubMaxDevices(Number(e.target.value))}
                        title="عدد الأجهزة المسموح بها"
                        className="px-2.5 py-2 text-sm font-mono bg-black/40 text-white border border-white/10 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-white/70 mb-1">الهاتف (اختياري - خاص بالإدارة)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={subPhone}
                      onChange={(e) => setSubPhone(e.target.value)}
                      placeholder="+966..."
                      className="w-full px-3 py-2 text-sm font-mono bg-black/40 text-white border border-white/10 rounded-lg text-left"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-white/70 mb-1">ملاحظات (اختيارية)</label>
                    <input
                      type="text"
                      value={subNotes}
                      onChange={(e) => setSubNotes(e.target.value)}
                      placeholder="ملاحظة داخلية حول الاشتراك..."
                      className="w-full px-3 py-2 text-sm bg-black/40 text-white border border-white/10 rounded-lg"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: '+1 شهر', days: 30 },
                      { label: '+3 أشهر', days: 90 },
                      { label: '+6 أشهر', days: 180 },
                      { label: '+سنة', days: 365 },
                    ].map((p) => (
                      <button
                        key={p.days}
                        type="button"
                        onClick={() => setSubExpires(addDaysIso(subExpires, p.days))}
                        className="px-2.5 py-1 text-xs bg-white/[0.06] hover:bg-white/[0.12] text-white/80 rounded-md cursor-pointer"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={resetSubForm}
                      className="px-4 py-2 text-xs text-white/70 hover:text-white rounded-lg hover:bg-white/[0.06] cursor-pointer"
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-5 py-2 text-sm font-medium brand-bg text-white rounded-lg inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                      حفظ المشترك
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Subscribers Table */}
            <div className="brand-surface border border-white/[0.08] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead className="border-b border-white/[0.08] text-xs text-white/55 bg-black/25">
                    <tr>
                      <th className="py-3 px-4 font-medium">المشترك</th>
                      <th className="py-3 px-4 font-medium">اسم المستخدم</th>
                      <th className="py-3 px-4 font-medium">الخادم</th>
                      <th className="py-3 px-4 font-medium">الانتهاء</th>
                      <th className="py-3 px-4 font-medium">الحالة</th>
                      <th className="py-3 px-4 font-medium">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredSubs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 px-4 text-center text-sm text-white/55">
                          لا يوجد مشتركون محفوظون بعد. أضف خادماً ثم أضف أول مشترك لتفعيله فوراً.
                        </td>
                      </tr>
                    ) : (
                      filteredSubs.map((sub) => {
                        const isExpired = sub.expiresAt < today;
                        const statusText =
                          sub.status === 'suspended'
                            ? 'موقوف'
                            : isExpired
                              ? 'منتهي'
                              : 'مفعّل';
                        const statusClass =
                          sub.status === 'suspended' || isExpired
                            ? 'text-red-300'
                            : 'text-emerald-400';

                        return (
                          <tr key={sub.id} className="hover:bg-white/[0.02]">
                            <td className="py-3 px-4 font-medium text-white whitespace-nowrap">
                              {sub.displayName}
                              {sub.phone && (
                                <span className="block text-[11px] font-mono-num text-white/45">
                                  {sub.phone}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono-num text-white/85 whitespace-nowrap">
                              {sub.username}
                            </td>
                            <td className="py-3 px-4 text-white/75 whitespace-nowrap">
                              {sub.serverName}
                            </td>
                            <td className="py-3 px-4 font-mono-num text-white/80 whitespace-nowrap">
                              {sub.expiresAt}
                            </td>
                            <td className={`py-3 px-4 font-medium whitespace-nowrap ${statusClass}`}>
                              {statusText}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleToggleSubStatus(sub)}
                                  title={sub.status === 'active' ? 'إيقاف الاشتراك' : 'تفعيل الاشتراك'}
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                                >
                                  {sub.status === 'active' ? (
                                    <PauseCircle className="w-4 h-4" />
                                  ) : (
                                    <PlayCircle className="w-4 h-4 text-emerald-400" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleExtendSub(sub, 30)}
                                  title="تمديد شهر (+30 يوم)"
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                                >
                                  <CalendarPlus className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditSubscriber(sub)}
                                  title="تعديل"
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSubscriber(sub)}
                                  title="حذف"
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white/55 hover:text-red-400 hover:bg-white/[0.08] cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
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
          </div>
        )}

        {/* Servers Tab */}
        {tab === 'servers' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-white/65">
                أضف خوادم البث (Xtream أو M3U) ليتصل بها المشتركون مباشرة باسم المستخدم وكلمة المرور دون الحاجة لكتابة الرابط.
              </p>
              <button
                type="button"
                onClick={() => {
                  resetServerForm();
                  setShowServerForm(true);
                }}
                className="px-4 py-2 text-sm font-medium brand-bg text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                إضافة خادم
              </button>
            </div>

            {showServerForm && (
              <form
                onSubmit={handleSaveServer}
                className="p-5 brand-surface border border-white/15 rounded-2xl space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-white">
                    {editingServerId ? 'تعديل الخادم' : 'إضافة خادم بث جديد'}
                  </h2>
                  <button
                    type="button"
                    onClick={resetServerForm}
                    className="text-white/55 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs text-white/70 mb-1">اسم الخادم</label>
                    <input
                      type="text"
                      required
                      value={srvName}
                      onChange={(e) => setSrvName(e.target.value)}
                      placeholder="مثال: السيرفر الرئيسي"
                      className="w-full px-3 py-2 text-sm bg-black/40 text-white border border-white/10 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-white/70 mb-1">نوع الخادم</label>
                    <select
                      value={srvType}
                      onChange={(e) => setSrvType(e.target.value as 'xtream' | 'm3u')}
                      className="w-full px-3 py-2 text-sm bg-black/40 text-white border border-white/10 rounded-lg"
                    >
                      <option value="xtream">Xtream Codes (دخول مباشر باسم مستخدم وكلمة مرور)</option>
                      <option value="m3u">رابط قائمة M3U / M3U8</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label className="block text-xs text-white/70 mb-1">رابط الخادم / القائمة</label>
                    <input
                      type="url"
                      dir="ltr"
                      required
                      value={srvUrl}
                      onChange={(e) => setSrvUrl(e.target.value)}
                      placeholder={srvType === 'xtream' ? 'http://server.com:8080' : 'https://example.com/list.m3u'}
                      className="w-full px-3 py-2 text-sm font-mono bg-black/40 text-white border border-white/10 rounded-lg text-left"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-white/70 mb-1">ملاحظات (اختيارية)</label>
                    <input
                      type="text"
                      value={srvNotes}
                      onChange={(e) => setSrvNotes(e.target.value)}
                      placeholder="ملاحظة عن السيرفر..."
                      className="w-full px-3 py-2 text-sm bg-black/40 text-white border border-white/10 rounded-lg"
                    />
                  </div>
                  <div className="flex items-center gap-5 pt-4">
                    <label className="inline-flex items-center gap-2 text-sm text-white/80 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={srvActive}
                        onChange={(e) => setSrvActive(e.target.checked)}
                        className="accent-current"
                      />
                      نشط
                    </label>
                    <label className="inline-flex items-center gap-2 text-sm text-white/80 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={srvDefault}
                        onChange={(e) => setSrvDefault(e.target.checked)}
                        className="accent-current"
                      />
                      خادم افتراضي
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={resetServerForm}
                    className="px-4 py-2 text-xs text-white/70 hover:text-white rounded-lg hover:bg-white/[0.06] cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 text-sm font-medium brand-bg text-white rounded-lg inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                    حفظ الخادم
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {servers.length === 0 ? (
                <div className="md:col-span-2 lg:col-span-3 py-14 text-center brand-surface border border-white/[0.08] rounded-xl text-sm text-white/55">
                  لا توجد خوادم مضافة بعد. اضغط «إضافة خادم» لربط أول سيرفر.
                </div>
              ) : (
                servers.map((srv) => (
                  <div
                    key={srv.id}
                    className="p-4 brand-surface border border-white/[0.09] rounded-xl flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-base font-bold text-white truncate">
                          {srv.name}
                        </h3>
                        <span className="text-xs text-white/55 shrink-0">
                          {srv.type === 'xtream' ? 'Xtream' : 'M3U'}
                        </span>
                      </div>
                      <p dir="ltr" className="text-xs font-mono text-white/50 truncate mt-1 text-left">
                        {srv.serverUrl}
                      </p>
                      <div className="text-xs text-white/60 mt-2 flex items-center gap-2">
                        <span className={srv.isActive ? 'text-emerald-400' : 'text-red-300'}>
                          {srv.isActive ? 'نشط' : 'متوقف'}
                        </span>
                        {srv.isDefault && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>افتراضي</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-1 pt-2 border-t border-white/[0.07]">
                      <button
                        type="button"
                        onClick={() => openEditServer(srv)}
                        className="px-3 py-1.5 text-xs text-white/75 hover:text-white hover:bg-white/[0.08] rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        تعديل
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteServer(srv)}
                        className="px-3 py-1.5 text-xs text-white/60 hover:text-red-300 hover:bg-white/[0.08] rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        حذف
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Theme & Colors Tab */}
        {tab === 'theme' && (
          <form
            onSubmit={handleSaveBranding}
            className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start"
          >
            <div className="p-6 brand-surface border border-white/[0.09] rounded-2xl space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">
                    اسم التطبيق
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={draftAppName}
                    onChange={(e) => setDraftAppName(e.target.value)}
                    placeholder="شاشة"
                    className="w-full px-3.5 py-2.5 text-sm bg-black/40 text-white border border-white/10 rounded-lg focus:outline-none focus:border-white/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">
                    النص الفرعي
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={draftTagline}
                    onChange={(e) => setDraftTagline(e.target.value)}
                    placeholder="بث مباشر"
                    className="w-full px-3.5 py-2.5 text-sm bg-black/40 text-white border border-white/10 rounded-lg focus:outline-none focus:border-white/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-white/75 mb-2.5">
                  اختر الثيم الجاهز
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {THEME_PRESETS.map((preset) => {
                    const selected = draftPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setDraftPreset(preset.id);
                          setDraftAccent(preset.accent);
                        }}
                        className={`p-3 rounded-xl border text-center transition-colors cursor-pointer flex flex-col items-center gap-2 ${
                          selected
                            ? 'bg-white/[0.1] border-white/60'
                            : 'bg-black/30 border-white/10 hover:border-white/30'
                        }`}
                      >
                        <span
                          className="w-8 h-8 rounded-full border border-white/25 flex items-center justify-center"
                          style={{ backgroundColor: preset.accent }}
                        >
                          {selected && <Check className="w-4 h-4 text-white" />}
                        </span>
                        <span className="text-xs font-medium text-white whitespace-nowrap">
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">
                    لون التطبيق المخصص (Hex)
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="color"
                      value={/^#[0-9a-fA-F]{6}$/.test(draftAccent) ? draftAccent : '#C61A1E'}
                      onChange={(e) => setDraftAccent(e.target.value)}
                      className="w-11 h-10 rounded-lg bg-transparent border border-white/15 cursor-pointer"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={draftAccent}
                      onChange={(e) => setDraftAccent(e.target.value)}
                      pattern="^#[0-9a-fA-F]{6}$"
                      className="flex-1 px-3 py-2 text-sm font-mono bg-black/40 text-white border border-white/10 rounded-lg text-left"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">
                    درجة لون الخلفية
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {BG_TONES.map((tone) => (
                      <button
                        key={tone.id}
                        type="button"
                        onClick={() => setDraftBgTone(tone.id)}
                        className={`py-2 px-2 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                          draftBgTone === tone.id
                            ? 'bg-white/12 border-white/60 text-white'
                            : 'bg-black/30 border-white/10 text-white/65 hover:text-white'
                        }`}
                      >
                        {tone.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 text-sm font-medium text-white rounded-xl inline-flex items-center gap-2 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-60"
                  style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(draftAccent) ? draftAccent : '#C61A1E' }}
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  حفظ وتطبيق الثيم على التطبيق
                </button>
              </div>
            </div>

            {/* Live Preview Card */}
            <div
              className="p-6 rounded-2xl border border-white/15 space-y-4"
              style={{
                backgroundColor: BG_TONES.find((t) => t.id === draftBgTone)?.canvas || '#080405',
              }}
            >
              <p className="text-xs font-medium text-white/60">معاينة فورية لشكل التطبيق</p>
              <div className="text-center py-3">
                <span className="font-display text-2xl font-extrabold text-white">
                  {draftAppName || 'شاشة'}
                </span>
                <span className="block text-xs text-white/55 mt-1">
                  {draftTagline || 'بث مباشر'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div
                  className="h-24 rounded-xl border border-white/25 flex items-center justify-center font-display font-bold text-white"
                  style={{
                    background: `linear-gradient(155deg, ${draftAccent}, #0f0709)`,
                  }}
                >
                  البث المباشر
                </div>
                <div className="grid grid-rows-2 gap-2">
                  <div
                    className="rounded-lg border border-white/20 flex items-center justify-center text-xs font-semibold text-white"
                    style={{ backgroundColor: `${draftAccent}66` }}
                  >
                    الأفلام
                  </div>
                  <div
                    className="rounded-lg border border-white/20 flex items-center justify-center text-xs font-semibold text-white"
                    style={{ backgroundColor: `${draftAccent}44` }}
                  >
                    المسلسلات
                  </div>
                </div>
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
