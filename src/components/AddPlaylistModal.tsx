import { useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Plus,
  Server,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  Channel,
  CustomPlaylist,
  MaxPlayPanelServer,
  SubscriberLoginDoc,
} from '../types';
import { computeSubscriberLoginKey, db } from '../firebase';
import {
  CATEGORY_LABELS,
  COUNTRY_LABELS,
  getCategoryLabel,
  getCountryLabel,
  parseM3U,
} from '../utils/channelMeta';

interface AddPlaylistModalProps {
  isOpen: boolean;
  savedPlaylists?: CustomPlaylist[];
  activePlaylistId?: string | null;
  maxplayServers?: MaxPlayPanelServer[];
  maxplayAppName?: string;
  onSelectPlaylist?: (playlistId: string | null) => void;
  onDeletePlaylist?: (playlistId: string) => void;
  onClose: () => void;
  onImport: (playlist: CustomPlaylist, channels: Channel[]) => void;
}

type ModalTab = 'subscriber' | 'xtream' | 'url' | 'file' | 'single';

export function AddPlaylistModal({
  isOpen,
  savedPlaylists = [],
  activePlaylistId = null,
  maxplayServers = [],
  maxplayAppName,
  onSelectPlaylist,
  onDeletePlaylist,
  onClose,
  onImport,
}: AddPlaylistModalProps) {
  const [tab, setTab] = useState<ModalTab>('subscriber');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Subscriber login state (username + password only, auto-routes to panel servers!)
  const [subUser, setSubUser] = useState('');
  const [subPass, setSubPass] = useState('');
  const [selectedServerId, setSelectedServerId] = useState<string>('');
  const [showSubPass, setShowSubPass] = useState(false);

  // Direct Xtream tab state
  const [xtName, setXtName] = useState('');
  const [xtServer, setXtServer] = useState('');
  const [xtUser, setXtUser] = useState('');
  const [xtPass, setXtPass] = useState('');
  const [showXtPass, setShowXtPass] = useState(false);

  // URL tab state
  const [playlistName, setPlaylistName] = useState('');
  const [playlistUrl, setPlaylistUrl] = useState('');

  // File / Paste tab state
  const [pasteName, setPasteName] = useState('');
  const [rawContent, setRawContent] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Single channel state
  const [chName, setChName] = useState('');
  const [chUrl, setChUrl] = useState('');
  const [chLogo, setChLogo] = useState('');
  const [chCategory, setChCategory] = useState('general');
  const [chCountry, setChCountry] = useState('INT');

  if (!isOpen) return null;

  const resetAndClose = () => {
    setError(null);
    setLoading(false);
    onClose();
  };

  const handleSubscriberLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const username = subUser.trim();
    const password = subPass.trim();

    if (!username || !password) {
      setError('يرجى إدخال اسم المستخدم وكلمة المرور');
      return;
    }

    setLoading(true);
    try {
      // 1) Authenticate directly against the connected MaxPlay Ultra panel servers
      if (maxplayServers.length > 0) {
        const panelRes = await fetch('/api/maxplay/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username,
            password,
            serverId: selectedServerId ? Number(selectedServerId) : null,
          }),
        });
        const panelJson = await panelRes.json();
        if (panelRes.ok && panelJson.playlist && Array.isArray(panelJson.channels)) {
          onImport(panelJson.playlist, panelJson.channels);
          setSubPass('');
          resetAndClose();
          return;
        }
        // If user explicitly picked a panel server, surface that server's error directly
        if (selectedServerId) {
          throw new Error(panelJson.error || 'اسم المستخدم أو كلمة المرور غير صحيحة');
        }
      }

      // 2) Fallback: check internal Firebase subscriber directory
      const loginKey = await computeSubscriberLoginKey(username.toLowerCase(), password);
      const snap = await getDoc(doc(db, 'subscriberLogins', loginKey));

      if (!snap.exists()) {
        setError('اسم المستخدم أو كلمة المرور غير صحيحة');
        return;
      }

      const data = snap.data() as SubscriberLoginDoc;
      if (data.status !== 'active') {
        setError('تم إيقاف هذا الحساب من لوحة التحكم. يرجى التواصل مع الإدارة.');
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      if (data.expiresAt && data.expiresAt < today) {
        setError(`انتهى صلاحية الاشتراك بتاريخ ${data.expiresAt}`);
        return;
      }

      const formattedExpiry = /^\d{4}-\d{2}-\d{2}$/.test(data.expiresAt)
        ? `${data.expiresAt.slice(8, 10)}/${data.expiresAt.slice(5, 7)}/${data.expiresAt.slice(0, 4)}`
        : data.expiresAt;

      if (data.serverType === 'm3u') {
        const res = await fetch(
          `/api/playlist?url=${encodeURIComponent(data.serverUrl)}&name=${encodeURIComponent(data.serverName)}`
        );
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'تعذر تحميل قنوات الخادم المخصص لك');
        }
        onImport(
          {
            ...json.playlist,
            id: `sub-${data.subscriberId}`,
            name: `${data.displayName} — ${data.serverName}`,
            type: 'm3u',
            username: data.username,
            expiresAt: formattedExpiry,
            status: 'Active',
            maxConnections: String(data.maxDevices),
          },
          json.channels
        );
      } else {
        const res = await fetch('/api/xtream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: `${data.displayName} — ${data.serverName}`,
            serverUrl: data.serverUrl,
            username: data.username,
            password,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'تعذر الاتصال بالخادم المخصص لحسابك');
        }
        onImport(
          {
            ...json.playlist,
            id: `sub-${data.subscriberId}`,
            name: `${data.displayName} — ${data.serverName}`,
            type: 'xtream',
            username: data.username,
            expiresAt: json.playlist.expiresAt || formattedExpiry,
            status: 'Active',
            maxConnections: String(data.maxDevices),
          },
          json.channels
        );
      }

      setSubPass('');
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر التحقق من الحساب');
    } finally {
      setLoading(false);
    }
  };

  const handleImportXtream = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!xtServer.trim() || !xtUser.trim() || !xtPass.trim()) {
      setError('يرجى إدخال رابط الخادم واسم المستخدم وكلمة المرور');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/xtream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: xtName.trim() || 'خادم Xtream',
          serverUrl: xtServer.trim(),
          username: xtUser.trim(),
          password: xtPass.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر الاتصال بخادم Xtream');
      }
      onImport(data.playlist, data.channels);
      setXtName('');
      setXtServer('');
      setXtUser('');
      setXtPass('');
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بالخادم');
    } finally {
      setLoading(false);
    }
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedUrl = playlistUrl.trim();
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setError('يرجى إدخال رابط صحيح يبدأ بـ http:// أو https://');
      return;
    }

    setLoading(true);
    try {
      const name = playlistName.trim() || 'قائمة خارجية';
      const res = await fetch(
        `/api/playlist?url=${encodeURIComponent(trimmedUrl)}&name=${encodeURIComponent(name)}`
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تحميل القائمة');
      }
      onImport({ ...data.playlist, type: 'm3u' }, data.channels);
      setPlaylistName('');
      setPlaylistUrl('');
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل القائمة');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!pasteName) {
      setPasteName(file.name.replace(/\.(m3u8?|txt)$/i, ''));
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawContent(reader.result);
      }
    };
    reader.onerror = () => setError('تعذر قراءة الملف المحدد');
    reader.readAsText(file);
  };

  const handleImportRaw = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!rawContent.trim()) {
      setError('يرجى اختيار ملف M3U أو لصق محتوى القائمة');
      return;
    }
    const playlistId = `custom-${Date.now()}`;
    const name = pasteName.trim() || 'قائمة مستوردة';
    const parsed = parseM3U(rawContent, {
      playlistId,
      playlistName: name,
      isCustom: true,
    });
    if (parsed.length === 0) {
      setError('لم يتم العثور على قنوات صالحة (تأكد من وجود روابط http/https)');
      return;
    }
    onImport(
      {
        id: playlistId,
        name,
        addedAt: Date.now(),
        channelCount: parsed.length,
        type: 'm3u',
      },
      parsed.slice(0, 2000)
    );
    setPasteName('');
    setRawContent('');
    resetAndClose();
  };

  const handleAddSingle = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const name = chName.trim();
    const url = chUrl.trim();
    if (!name) {
      setError('يرجى إدخال اسم القناة');
      return;
    }
    if (!/^https?:\/\//i.test(url)) {
      setError('يرجى إدخال رابط بث مباشر يبدأ بـ http:// أو https://');
      return;
    }

    const playlistId = `single-${Date.now()}`;
    const channel: Channel = {
      id: `ch-${Date.now()}`,
      name,
      url,
      logo: chLogo.trim() && /^https?:\/\//i.test(chLogo.trim()) ? chLogo.trim() : undefined,
      group: getCategoryLabel(chCategory),
      categoryKey: chCategory,
      countryCode: chCountry,
      countryName: getCountryLabel(chCountry),
      isCustom: true,
      playlistId,
      playlistName: 'قنوات مضافة يدوياً',
    };

    onImport(
      {
        id: playlistId,
        name,
        addedAt: Date.now(),
        channelCount: 1,
        type: 'single',
      },
      [channel]
    );
    setChName('');
    setChUrl('');
    setChLogo('');
    resetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-playlist-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto custom-scroll brand-surface border border-white/15 rounded-2xl shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] sticky top-0 brand-surface z-10">
          <h2 id="add-playlist-title" className="font-display text-lg font-bold text-white">
            تغيير القائمة أو تسجيل الدخول
          </h2>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Saved playlists quick switcher */}
        {onSelectPlaylist && (
          <div className="px-6 pt-4 pb-2 space-y-2 border-b border-white/[0.07]">
            <p className="text-xs font-medium text-white/60">القوائم المحفوظة</p>
            <div className="space-y-1.5 pb-2">
              <button
                type="button"
                onClick={() => {
                  onSelectPlaylist(null);
                  resetAndClose();
                }}
                className={`w-full px-3.5 py-2.5 rounded-lg border text-right flex items-center justify-between transition-colors cursor-pointer ${
                  activePlaylistId === null
                    ? 'bg-white/[0.08] border-white/40 text-white'
                    : 'bg-black/30 border-white/[0.07] text-white/80 hover:border-white/20'
                }`}
              >
                <span className="text-sm font-medium">الدليل العربي المفتوح (افتراضي)</span>
                {activePlaylistId === null && (
                  <span className="text-xs text-white/75">نشطة</span>
                )}
              </button>

              {savedPlaylists.map((pl) => (
                <div
                  key={pl.id}
                  onClick={() => {
                    onSelectPlaylist(pl.id);
                    resetAndClose();
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      onSelectPlaylist(pl.id);
                      resetAndClose();
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-lg border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    activePlaylistId === pl.id
                      ? 'bg-white/[0.08] border-white/40 text-white'
                      : 'bg-black/30 border-white/[0.07] text-white/80 hover:border-white/20'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="block text-sm font-medium truncate">{pl.name}</span>
                    <span className="block text-[11px] text-white/55 font-mono-num">
                      {pl.channelCount} قناة
                      {pl.expiresAt ? ` · تنتهي ${pl.expiresAt}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {activePlaylistId === pl.id && (
                      <span className="text-xs text-white/75">نشطة</span>
                    )}
                    {onDeletePlaylist && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePlaylist(pl.id);
                        }}
                        aria-label={`حذف ${pl.name}`}
                        className="w-7 h-7 rounded-md flex items-center justify-center text-white/50 hover:text-red-300 hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-5 gap-1 p-1 bg-black/40 rounded-lg border border-white/[0.08]">
            {(
              [
                { id: 'subscriber', label: 'مشترك', icon: UserCheck },
                { id: 'xtream', label: 'خادم', icon: Server },
                { id: 'url', label: 'M3U', icon: Link2 },
                { id: 'file', label: 'ملف', icon: Upload },
                { id: 'single', label: 'قناة', icon: Plus },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setError(null);
                  }}
                  className={`py-2 px-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-1 ${
                    tab === t.id ? 'brand-bg text-white' : 'text-white/60 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-6">
          {error && (
            <div className="mb-4 px-3.5 py-2.5 text-xs text-red-200 bg-red-500/15 border border-red-500/35 rounded-lg">
              {error}
            </div>
          )}

          {tab === 'subscriber' && (
            <form onSubmit={handleSubscriberLogin} className="space-y-4">
              <p className="text-xs text-white/60 leading-relaxed">
                {maxplayServers.length > 0
                  ? `متصل بلوحة ${maxplayAppName || 'MaxPlay Ultra'} — أدخل اسم المستخدم وكلمة المرور للاتصال المباشر بالخادم وتشغيل القنوات فوراً.`
                  : 'أدخل اسم المستخدم وكلمة المرور المفعّلين في لوحة التحكم للاتصال المباشر بخادمك وتشغيل القنوات فوراً.'}
              </p>
              {maxplayServers.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">
                    الخادم (من لوحة التحكم)
                  </label>
                  <select
                    value={selectedServerId}
                    onChange={(e) => setSelectedServerId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-black/40 text-white border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35"
                  >
                    <option value="">تلقائي (فحص جميع خوادم اللوحة: {maxplayServers.length})</option>
                    {maxplayServers.map((srv) => (
                      <option key={srv.id} value={String(srv.id)}>
                        {srv.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  اسم المستخدم
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={subUser}
                  onChange={(e) => setSubUser(e.target.value)}
                  placeholder="username"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35 text-left"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  كلمة المرور
                </label>
                <div className="relative">
                  <input
                    type={showSubPass ? 'text' : 'password'}
                    dir="ltr"
                    required
                    value={subPass}
                    onChange={(e) => setSubPass(e.target.value)}
                    placeholder="••••••"
                    className="w-full pl-3.5 pr-9 py-2.5 text-sm font-mono bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35 text-left"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSubPass((v) => !v)}
                    aria-label={showSubPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white cursor-pointer"
                  >
                    {showSubPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2 text-sm text-white/70 hover:text-white rounded-lg hover:bg-white/[0.06] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 text-sm font-medium brand-bg disabled:opacity-60 text-white rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  دخول وتشغيل القنوات
                </button>
              </div>
            </form>
          )}

          {tab === 'xtream' && (
            <form onSubmit={handleImportXtream} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  اسم القائمة
                </label>
                <input
                  type="text"
                  value={xtName}
                  onChange={(e) => setXtName(e.target.value)}
                  placeholder="مثال: اشتراكي المنزلي"
                  className="w-full px-3.5 py-2.5 text-sm bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  رابط الخادم (Host / URL)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={xtServer}
                  onChange={(e) => setXtServer(e.target.value)}
                  placeholder="http://example.com:8080"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35 text-left"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">
                    اسم المستخدم
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={xtUser}
                    onChange={(e) => setXtUser(e.target.value)}
                    placeholder="username"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35 text-left"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <input
                      type={showXtPass ? 'text' : 'password'}
                      dir="ltr"
                      required
                      value={xtPass}
                      onChange={(e) => setXtPass(e.target.value)}
                      placeholder="••••••"
                      className="w-full pl-3.5 pr-9 py-2.5 text-sm font-mono bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35 text-left"
                    />
                    <button
                      type="button"
                      onClick={() => setShowXtPass((v) => !v)}
                      aria-label={showXtPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white cursor-pointer"
                    >
                      {showXtPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2 text-sm text-white/70 hover:text-white rounded-lg hover:bg-white/[0.06] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 text-sm font-medium brand-bg disabled:opacity-60 text-white rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  اتصال وإضافة
                </button>
              </div>
            </form>
          )}

          {tab === 'url' && (
            <form onSubmit={handleImportUrl} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  اسم القائمة (اختياري)
                </label>
                <input
                  type="text"
                  value={playlistName}
                  onChange={(e) => setPlaylistName(e.target.value)}
                  placeholder="مثال: قنوات الأخبار أو قائمتي"
                  className="w-full px-3.5 py-2.5 text-sm bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  رابط القائمة (M3U / M3U8)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  required
                  value={playlistUrl}
                  onChange={(e) => setPlaylistUrl(e.target.value)}
                  placeholder="https://example.com/playlist.m3u"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35 text-left"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2 text-sm text-white/70 hover:text-white rounded-lg hover:bg-white/[0.06] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 text-sm font-medium brand-bg disabled:opacity-60 text-white rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  استيراد القائمة
                </button>
              </div>
            </form>
          )}

          {tab === 'file' && (
            <form onSubmit={handleImportRaw} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  اسم القائمة (اختياري)
                </label>
                <input
                  type="text"
                  value={pasteName}
                  onChange={(e) => setPasteName(e.target.value)}
                  placeholder="مثال: قنوات الرياضة"
                  className="w-full px-3.5 py-2.5 text-sm bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-white/75">
                    محتوى M3U أو ارفع ملفاً
                  </label>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs text-white/80 hover:text-white font-medium cursor-pointer underline"
                  >
                    اختيار ملف من الجهاز
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".m3u,.m3u8,.txt"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>
                <textarea
                  dir="ltr"
                  rows={5}
                  value={rawContent}
                  onChange={(e) => setRawContent(e.target.value)}
                  placeholder={'#EXTM3U\n#EXTINF:-1,اسم القناة\nhttps://example.com/stream.m3u8'}
                  className="w-full px-3.5 py-2.5 text-xs font-mono bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35 resize-none text-left"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2 text-sm text-white/70 hover:text-white rounded-lg hover:bg-white/[0.06] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-medium brand-bg text-white rounded-lg transition-colors cursor-pointer"
                >
                  حفظ القنوات
                </button>
              </div>
            </form>
          )}

          {tab === 'single' && (
            <form onSubmit={handleAddSingle} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  اسم القناة
                </label>
                <input
                  type="text"
                  required
                  value={chName}
                  onChange={(e) => setChName(e.target.value)}
                  placeholder="مثال: قناة الأخبار"
                  className="w-full px-3.5 py-2.5 text-sm bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  رابط البث المباشر (M3U8 / MP4)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  required
                  value={chUrl}
                  onChange={(e) => setChUrl(e.target.value)}
                  placeholder="https://example.com/live/index.m3u8"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg focus:outline-none focus:border-white/35 text-left"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">
                    التصنيف
                  </label>
                  <select
                    value={chCategory}
                    onChange={(e) => setChCategory(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-black/40 text-white border border-white/[0.1] rounded-lg"
                  >
                    {['general', 'news', 'sports', 'movies', 'series', 'kids', 'documentary', 'religious', 'music', 'education'].map((k) => (
                      <option key={k} value={k}>
                        {CATEGORY_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-white/75 mb-1.5">
                    الدولة
                  </label>
                  <select
                    value={chCountry}
                    onChange={(e) => setChCountry(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-black/40 text-white border border-white/[0.1] rounded-lg"
                  >
                    {['INT', 'SA', 'EG', 'AE', 'QA', 'JO', 'KW', 'BH', 'OM', 'LB', 'PS', 'SY', 'IQ', 'YE', 'MA', 'DZ', 'TN', 'LY', 'SD'].map((code) => (
                      <option key={code} value={code}>
                        {COUNTRY_LABELS[code]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-white/75 mb-1.5">
                  رابط الشعار (اختياري)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={chLogo}
                  onChange={(e) => setChLogo(e.target.value)}
                  placeholder="https://example.com/logo.png"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-black/40 text-white placeholder-white/35 border border-white/[0.1] rounded-lg text-left"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2 text-sm text-white/70 hover:text-white rounded-lg hover:bg-white/[0.06] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-medium brand-bg text-white rounded-lg transition-colors cursor-pointer"
                >
                  إضافة القناة
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
