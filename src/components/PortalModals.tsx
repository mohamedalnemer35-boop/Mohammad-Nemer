import { ExternalLink, Maximize, MessageCircle, Send, Server, ShieldCheck, Star, Trash2, X } from 'lucide-react';
import type { CustomPlaylist, MaxPlayPanelConfig, PlayerSettings } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  settings: PlayerSettings;
  onUpdate: (next: PlayerSettings) => void;
  onClearHistory: () => void;
  onClearFavorites: () => void;
  onClose: () => void;
}

export function SettingsModal({
  isOpen,
  settings,
  onUpdate,
  onClearHistory,
  onClearFavorites,
  onClose,
}: SettingsModalProps) {
  if (!isOpen) return null;

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-[#12090B] border border-[#EF4444]/25 rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <h2 id="settings-modal-title" className="font-display text-lg font-bold text-white">
            الإعدادات
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Stream mode */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-white">تشغيل القنوات عبر الخادم افتراضياً</h3>
              <p className="text-xs text-white/55 mt-0.5">
                يساعد في تشغيل القنوات التي لا تدعم البث المباشر في المتصفح
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.defaultProxyMode}
              onClick={() =>
                onUpdate({ ...settings, defaultProxyMode: !settings.defaultProxyMode })
              }
              className={`w-11 h-6 rounded-full transition-colors cursor-pointer relative shrink-0 ${
                settings.defaultProxyMode ? 'bg-[#C61A1E]' : 'bg-white/15'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white transition-transform absolute top-0.5 ${
                  settings.defaultProxyMode ? 'left-0.5' : 'right-0.5'
                }`}
              />
            </button>
          </div>

          {/* Auto play */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-white">التشغيل التلقائي للقناة</h3>
              <p className="text-xs text-white/55 mt-0.5">
                بدء البث مباشرة بمجرد اختيار القناة
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoPlay}
              onClick={() => onUpdate({ ...settings, autoPlay: !settings.autoPlay })}
              className={`w-11 h-6 rounded-full transition-colors cursor-pointer relative shrink-0 ${
                settings.autoPlay ? 'bg-[#C61A1E]' : 'bg-white/15'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white transition-transform absolute top-0.5 ${
                  settings.autoPlay ? 'left-0.5' : 'right-0.5'
                }`}
              />
            </button>
          </div>

          {/* Channel numbers */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-white">إظهار أرقام القنوات</h3>
              <p className="text-xs text-white/55 mt-0.5">
                عرض الرقم التسلسلي بجانب كل قناة في القائمة الجانبية
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.showChannelNumbers}
              onClick={() =>
                onUpdate({ ...settings, showChannelNumbers: !settings.showChannelNumbers })
              }
              className={`w-11 h-6 rounded-full transition-colors cursor-pointer relative shrink-0 ${
                settings.showChannelNumbers ? 'bg-[#C61A1E]' : 'bg-white/15'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white transition-transform absolute top-0.5 ${
                  settings.showChannelNumbers ? 'left-0.5' : 'right-0.5'
                }`}
              />
            </button>
          </div>

          {/* Buffer mode */}
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-white/[0.08]">
            <div>
              <h3 className="text-sm font-semibold text-white">نمط التخزين المؤقت</h3>
              <p className="text-xs text-white/55 mt-0.5">
                وازن بين سرعة التشغيل وثبات البث
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#080405] rounded-lg border border-white/[0.08] shrink-0">
              <button
                type="button"
                onClick={() => onUpdate({ ...settings, bufferMode: 'low' })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                  settings.bufferMode === 'low'
                    ? 'bg-[#8B1216] text-white'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                سريع
              </button>
              <button
                type="button"
                onClick={() => onUpdate({ ...settings, bufferMode: 'balanced' })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                  settings.bufferMode === 'balanced'
                    ? 'bg-[#8B1216] text-white'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                مستقر
              </button>
            </div>
          </div>

          {/* Quick actions */}
          <div className="pt-4 border-t border-white/[0.08] flex flex-wrap gap-2">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="px-3.5 py-2 text-xs font-medium bg-white/[0.07] hover:bg-white/[0.12] text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Maximize className="w-3.5 h-3.5" />
              تبديل ملء الشاشة
            </button>
            <button
              type="button"
              onClick={onClearHistory}
              className="px-3.5 py-2 text-xs font-medium bg-white/[0.05] hover:bg-[#C61A1E]/25 text-white/80 hover:text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              مسح سجل المشاهدة
            </button>
            <button
              type="button"
              onClick={onClearFavorites}
              className="px-3.5 py-2 text-xs font-medium bg-white/[0.05] hover:bg-[#C61A1E]/25 text-white/80 hover:text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Star className="w-3.5 h-3.5" />
              مسح المفضلة
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface AccountModalProps {
  isOpen: boolean;
  activePlaylist: CustomPlaylist | null;
  panelConfig?: MaxPlayPanelConfig | null;
  totalChannels: number;
  favoriteCount: number;
  recentCount: number;
  customPlaylistCount: number;
  onOpenChangePlaylist: () => void;
  onOpenFavorites: () => void;
  onOpenAdmin?: () => void;
  onClose: () => void;
}

export function AccountModal({
  isOpen,
  activePlaylist,
  panelConfig = null,
  totalChannels,
  favoriteCount,
  recentCount,
  customPlaylistCount,
  onOpenChangePlaylist,
  onOpenFavorites,
  onOpenAdmin,
  onClose,
}: AccountModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#12090B] border border-[#EF4444]/25 rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <h2 id="account-modal-title" className="font-display text-lg font-bold text-white">
            حالة الحساب والقائمة
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-white/[0.07]">
              <span className="text-white/60">القائمة النشطة</span>
              <span className="font-semibold text-white truncate max-w-[200px]">
                {activePlaylist ? activePlaylist.name : 'الدليل العربي المفتوح'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-white/[0.07]">
              <span className="text-white/60">النوع</span>
              <span className="text-white">
                {activePlaylist?.type === 'xtream'
                  ? 'Xtream Codes'
                  : activePlaylist
                    ? 'قائمة M3U مخصصة'
                    : 'بث مفتوح مجاني'}
              </span>
            </div>
            {activePlaylist?.username && (
              <div className="flex items-center justify-between py-2 border-b border-white/[0.07]">
                <span className="text-white/60">اسم المستخدم</span>
                <span className="font-mono-num text-white">{activePlaylist.username}</span>
              </div>
            )}
            <div className="flex items-center justify-between py-2 border-b border-white/[0.07]">
              <span className="text-white/60">الحالة</span>
              <span className="text-emerald-400 font-medium">
                {activePlaylist?.status === 'Active' || !activePlaylist
                  ? 'نشط'
                  : activePlaylist.status}
              </span>
            </div>
            {activePlaylist?.expiresAt && (
              <div className="flex items-center justify-between py-2 border-b border-white/[0.07]">
                <span className="text-white/60">تاريخ الانتهاء</span>
                <span className="font-mono-num text-white">{activePlaylist.expiresAt}</span>
              </div>
            )}
            {activePlaylist?.maxConnections && (
              <div className="flex items-center justify-between py-2 border-b border-white/[0.07]">
                <span className="text-white/60">أقصى عدد اتصالات</span>
                <span className="font-mono-num text-white">{activePlaylist.maxConnections}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="p-3 bg-[#080405] rounded-xl border border-white/[0.07]">
              <span className="block font-mono-num text-xl font-bold text-white">
                {totalChannels}
              </span>
              <span className="text-xs text-white/55">إجمالي القنوات</span>
            </div>
            <div className="p-3 bg-[#080405] rounded-xl border border-white/[0.07]">
              <span className="block font-mono-num text-xl font-bold text-white">
                {favoriteCount}
              </span>
              <span className="text-xs text-white/55">المفضلة</span>
            </div>
            <div className="p-3 bg-[#080405] rounded-xl border border-white/[0.07]">
              <span className="block font-mono-num text-xl font-bold text-white">
                {recentCount}
              </span>
              <span className="text-xs text-white/55">شاهدت مؤخراً</span>
            </div>
            <div className="p-3 bg-[#080405] rounded-xl border border-white/[0.07]">
              <span className="block font-mono-num text-xl font-bold text-white">
                {customPlaylistCount}
              </span>
              <span className="text-xs text-white/55">قوائم مضافة</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenChangePlaylist();
              }}
              className="flex-1 py-2.5 px-4 text-sm font-medium brand-bg text-white rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Server className="w-4 h-4" />
              دخول بحساب أو تغيير القائمة
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFavorites();
              }}
              className="py-2.5 px-4 text-sm font-medium bg-white/[0.07] hover:bg-white/[0.12] text-white rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <Star className="w-4 h-4" />
              المفضلة
            </button>
            {panelConfig && (panelConfig.supportWhatsapp || panelConfig.supportTelegram || panelConfig.panelUrl) && (
              <div className="w-full pt-3 mt-1 border-t border-white/[0.08] space-y-2">
                {panelConfig.supportName && (
                  <p className="text-xs text-white/60 text-center">
                    {panelConfig.supportName}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {panelConfig.supportWhatsapp && /^https?:\/\//i.test(panelConfig.supportWhatsapp) && (
                    <a
                      href={panelConfig.supportWhatsapp}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2 px-3 text-xs font-medium bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-200 border border-emerald-500/30 rounded-lg inline-flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      واتساب الدعم
                    </a>
                  )}
                  {panelConfig.supportTelegram && /^https?:\/\//i.test(panelConfig.supportTelegram) && (
                    <a
                      href={panelConfig.supportTelegram}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2 px-3 text-xs font-medium bg-sky-600/20 hover:bg-sky-600/30 text-sky-200 border border-sky-500/30 rounded-lg inline-flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      تيليجرام الدعم
                    </a>
                  )}
                </div>
                {panelConfig.panelUrl && /^https?:\/\//i.test(panelConfig.panelUrl) && (
                  <a
                    href={panelConfig.panelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 text-xs font-medium bg-white/[0.07] hover:bg-white/[0.12] text-white border border-white/15 rounded-lg inline-flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    فتح لوحة MaxPlay Ultra ({new URL(panelConfig.panelUrl).hostname})
                  </a>
                )}
              </div>
            )}
            {onOpenAdmin && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
                className="w-full py-2.5 px-4 text-xs font-medium bg-white/[0.04] hover:bg-white/[0.09] text-white/75 hover:text-white border border-white/10 rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                إدارة اللوحة الداخلية المدمجة
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
