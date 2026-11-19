import React, { useState, useEffect } from 'react';
import {
  User,
  Mail,
  Phone,
  MapPin,
  Briefcase,
  Calendar,
  Link2,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';
import { DaftarKonselor, UserAccount } from '../../types';
import {
  signInWithGoogleCalendar,
  signOutGoogleCalendar,
  getCurrentGoogleCalendarUser,
} from '../../services/googleCalendarService';

interface KonselorAccountInfoModalProps {
  isOpen: boolean;
  konselor: DaftarKonselor | null;
  currentUser: UserAccount;
  linkedAccount?: UserAccount | null;
  canEdit: boolean;
  onClose: () => void;
  onSave: (id: string, data: Partial<DaftarKonselor>) => Promise<void>;
}

type TabKey = 'profil' | 'akun';

export const KonselorAccountInfoModal: React.FC<KonselorAccountInfoModalProps> = ({
  isOpen,
  konselor,
  currentUser,
  linkedAccount,
  canEdit,
  onClose,
  onSave,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('profil');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Google Calendar state
  const [gcalEmail, setGcalEmail] = useState<string | null>(null);
  const [isGcalLoading, setIsGcalLoading] = useState(false);

  const [formData, setFormData] = useState<Partial<DaftarKonselor>>({});

  // Initialize form data when konselor changes
  useEffect(() => {
    if (konselor) {
      setFormData({
        nama: konselor.nama || '',
        kelamin: konselor.kelamin || 'P',
        tempat_tgl_lahir: konselor.tempat_tgl_lahir || '',
        email: konselor.email || '',
        no_wa: konselor.no_wa || '',
        alamat: konselor.alamat || '',
        posisi: konselor.posisi || '',
        keahlian_spesialisasi: konselor.keahlian_spesialisasi || '',
        pengalaman: konselor.pengalaman || '',
        komitmen_bulan: konselor.komitmen_bulan,
        status_aktif: konselor.status_aktif || 'Aktif',
      });
    }
    setActiveTab('profil');
  }, [konselor]);

  // Load Google Calendar user on mount / open
  useEffect(() => {
    if (!isOpen) return;
    try {
      const user = getCurrentGoogleCalendarUser();
      setGcalEmail(user?.email || (user ? 'Akun Google Terhubung' : null));
    } catch {
      setGcalEmail(null);
    }
  }, [isOpen]);

  if (!isOpen || !konselor) return null;

  const handleFieldChange = (field: keyof DaftarKonselor, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setErrorMessage(null);
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e && e.preventDefault) e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanName = formData.nama?.trim();
    if (!cleanName) {
      setErrorMessage('Nama lengkap konselor wajib diisi.');
      return;
    }

    setIsSaving(true);
    try {
      await onSave(konselor.id, formData);
      setSuccessMessage('Data profil konselor berhasil disimpan & disinkronkan!');
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err: any) {
      console.error('Error saving konselor account info:', err);
      setErrorMessage(err.message || 'Gagal menyimpan data konselor. Silakan coba lagi.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConnectGoogle = async () => {
    setIsGcalLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const result = await signInWithGoogleCalendar();
      if (!result) {
        setErrorMessage('Login Google dibatalkan karena jendela pop-up ditutup sebelum selesai.');
        return;
      }
      const user = result.user || getCurrentGoogleCalendarUser();
      setGcalEmail(user?.email || (user ? 'Akun Google Terhubung' : null));
      setSuccessMessage('Akun Google Calendar berhasil dihubungkan!');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal menghubungkan akun Google Calendar.');
    } finally {
      setIsGcalLoading(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setIsGcalLoading(true);
    setErrorMessage(null);
    try {
      await signOutGoogleCalendar();
      setGcalEmail(null);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal memutus koneksi Google Calendar.');
    } finally {
      setIsGcalLoading(false);
    }
  };

  const avatarLetter = (konselor.nama || 'K').charAt(0).toUpperCase();

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    try {
      return new Date(dateStr).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  const inputClass =
    'w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD] text-sm';
  const labelClass = 'font-bold text-gray-700 block mb-1 text-xs';
  const sectionTitleClass = 'text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wider mb-3 flex items-center gap-1.5';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center font-extrabold text-[#3E0F8D] text-base border border-purple-200">
              {avatarLetter}
            </div>
            <div>
              <h2 className="text-base font-extrabold text-gray-900 leading-tight">{konselor.nama}</h2>
              <p className="text-xs text-[#9564DD] font-semibold">{konselor.posisi || 'Konselor BOAS'}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-100 px-6 shrink-0">
          {([
            { key: 'profil', label: 'Info Profil', icon: User },
            { key: 'akun', label: 'Akun Terhubung', icon: Link2 },
          ] as { key: TabKey; label: string; icon: React.ElementType }[]).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`flex items-center gap-1.5 px-4 py-3 text-sm font-bold border-b-2 transition-colors ${
                activeTab === key
                  ? 'border-[#3E0F8D] text-[#3E0F8D]'
                  : 'border-transparent text-gray-400 hover:text-gray-600'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* Content — scrollable */}
        <div className="flex-1 overflow-y-auto">
          {/* ─── TAB 1: Info Profil ─── */}
          {activeTab === 'profil' && (
            <form id="konselor-profile-form" onSubmit={handleSave} className="flex flex-col lg:flex-row gap-6 p-6">
              {/* Left: Main form */}
              <div className="flex-1 space-y-6">
                {errorMessage && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center space-x-2 text-rose-800 text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span className="font-semibold">{errorMessage}</span>
                  </div>
                )}

                {successMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center space-x-2 text-emerald-800 text-xs">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    <span className="font-semibold">{successMessage}</span>
                  </div>
                )}

                {/* Informasi Umum */}
                <div>
                  <p className={sectionTitleClass}>
                    <User className="w-3.5 h-3.5" /> Informasi Umum
                  </p>
                  <div className="space-y-3">
                    <div>
                      <label className={labelClass}>Nama Lengkap *</label>
                      <input
                        type="text"
                        required
                        value={formData.nama || ''}
                        onChange={(e) => handleFieldChange('nama', e.target.value)}
                        disabled={!canEdit}
                        className={inputClass}
                        placeholder="Nama lengkap konselor"
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Jenis Kelamin</label>
                      <select
                        value={formData.kelamin || 'P'}
                        onChange={(e) => handleFieldChange('kelamin', e.target.value as 'L' | 'P')}
                        disabled={!canEdit}
                        className={inputClass}
                      >
                        <option value="P">Perempuan</option>
                        <option value="L">Laki-laki</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Tempat &amp; Tanggal Lahir</label>
                      <input
                        type="text"
                        value={formData.tempat_tgl_lahir || ''}
                        onChange={(e) => handleFieldChange('tempat_tgl_lahir', e.target.value)}
                        disabled={!canEdit}
                        className={inputClass}
                        placeholder="Contoh: Jakarta, 1 Januari 1995"
                      />
                    </div>
                  </div>
                </div>

                {/* Informasi Kontak */}
                <div>
                  <p className={sectionTitleClass}>
                    <Mail className="w-3.5 h-3.5" /> Informasi Kontak
                  </p>
                  <div className="space-y-3">
                    <div>
                      <label className={labelClass}>Email *</label>
                      <input
                        type="email"
                        required
                        value={formData.email || ''}
                        onChange={(e) => handleFieldChange('email', e.target.value)}
                        disabled={!canEdit}
                        className={inputClass}
                        placeholder="nama@email.com"
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Nomor WhatsApp *</label>
                      <input
                        type="text"
                        required
                        value={formData.no_wa || ''}
                        onChange={(e) => handleFieldChange('no_wa', e.target.value)}
                        disabled={!canEdit}
                        className={inputClass}
                        placeholder="08xxxxxxxxxx"
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Alamat Domisili</label>
                      <textarea
                        rows={2}
                        value={formData.alamat || ''}
                        onChange={(e) => handleFieldChange('alamat', e.target.value)}
                        disabled={!canEdit}
                        className={inputClass}
                        placeholder="Alamat lengkap domisili"
                      />
                    </div>
                  </div>
                </div>

                {/* Informasi Profesional */}
                <div>
                  <p className={sectionTitleClass}>
                    <Briefcase className="w-3.5 h-3.5" /> Informasi Profesional
                  </p>
                  <div className="space-y-3">
                    <div>
                      <label className={labelClass}>Posisi / Jabatan</label>
                      <input
                        type="text"
                        value={formData.posisi || ''}
                        onChange={(e) => handleFieldChange('posisi', e.target.value)}
                        disabled={!canEdit}
                        className={inputClass}
                        placeholder="Contoh: Konselor BOAS"
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Bidang Keahlian</label>
                      <input
                        type="text"
                        value={formData.keahlian_spesialisasi || ''}
                        onChange={(e) => handleFieldChange('keahlian_spesialisasi', e.target.value)}
                        disabled={!canEdit}
                        className={inputClass}
                        placeholder="Contoh: Konseling Anak, Trauma"
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Pengalaman</label>
                      <textarea
                        rows={3}
                        value={formData.pengalaman || ''}
                        onChange={(e) => handleFieldChange('pengalaman', e.target.value)}
                        disabled={!canEdit}
                        className={inputClass}
                        placeholder="Riwayat pengalaman kerja / konseling"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>Komitmen (bulan)</label>
                        <input
                          type="number"
                          min={0}
                          value={formData.komitmen_bulan ?? ''}
                          onChange={(e) =>
                            handleFieldChange('komitmen_bulan', e.target.value === '' ? undefined : Number(e.target.value))
                          }
                          disabled={!canEdit}
                          className={inputClass}
                          placeholder="0"
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Status Aktif</label>
                        <select
                          value={formData.status_aktif || 'Aktif'}
                          onChange={(e) => handleFieldChange('status_aktif', e.target.value as DaftarKonselor['status_aktif'])}
                          disabled={!canEdit}
                          className={inputClass}
                        >
                          <option value="Aktif">Aktif</option>
                          <option value="Cuti">Cuti</option>
                          <option value="Nonaktif">Nonaktif</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Sidebar */}
              <div className="lg:w-64 space-y-4 shrink-0">
                {/* Avatar card */}
                <div className="bg-purple-50 rounded-2xl p-4 border border-purple-100 flex flex-col items-center text-center">
                  <div className="w-16 h-16 rounded-full bg-[#3E0F8D] flex items-center justify-center text-white font-extrabold text-2xl mb-2 shadow-md">
                    {avatarLetter}
                  </div>
                  <p className="font-extrabold text-gray-900 text-sm leading-tight">{konselor.nama}</p>
                  <p className="text-xs text-[#9564DD] font-semibold mt-0.5">{konselor.posisi || 'Konselor BOAS'}</p>
                  <span
                    className={`mt-2 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                      konselor.status_aktif === 'Aktif'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : konselor.status_aktif === 'Cuti'
                        ? 'bg-amber-100 text-amber-800 border-amber-300'
                        : 'bg-gray-200 text-gray-700 border-gray-300'
                    }`}
                  >
                    {konselor.status_aktif}
                  </span>
                </div>

                {/* Status Bergabung card */}
                <div className="bg-white rounded-2xl p-4 border border-gray-200 shadow-xs space-y-2">
                  <p className="text-xs font-extrabold text-gray-700 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#3E0F8D]" /> Status Bergabung
                  </p>
                  <div className="space-y-1.5 text-xs text-gray-600">
                    <div>
                      <span className="text-gray-400 font-semibold block">Tanggal Diterima</span>
                      <span>{formatDate(konselor.tgl_diterima)}</span>
                    </div>
                    <div>
                      <span className="text-gray-400 font-semibold block">Terdaftar Sejak</span>
                      <span>{formatDate(konselor.created_at)}</span>
                    </div>
                  </div>
                </div>

                {/* Login Info card */}
                <div className="bg-white rounded-2xl p-4 border border-gray-200 shadow-xs space-y-2">
                  <p className="text-xs font-extrabold text-gray-700 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#3E0F8D]" /> Login Info
                  </p>
                  {(() => {
                    const effectiveAccount =
                      linkedAccount !== undefined
                        ? linkedAccount
                        : konselor.account_id && String(konselor.account_id) === String(currentUser.id)
                        ? currentUser
                        : null;
                    return effectiveAccount ? (
                      <div className="text-xs text-gray-600 space-y-1">
                        <div>
                          <span className="text-gray-400 font-semibold block">Username Terhubung</span>
                          <span className="font-bold text-gray-800">@{effectiveAccount.username}</span>
                        </div>
                        <div>
                          <span className="text-gray-400 font-semibold block">Peran Akun</span>
                          <span className="font-semibold text-[#3E0F8D]">{effectiveAccount.role}</span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-amber-700 font-semibold">
                        Belum terhubung dengan akun login.
                      </p>
                    );
                  })()}
                  <p className="text-[10px] text-gray-400 leading-relaxed bg-gray-50 rounded-lg p-2 border border-gray-100">
                    Hubungi admin untuk mengubah username/password
                  </p>
                </div>
              </div>

              {/* Bottom action buttons — sticky at bottom of form (part of the form element) */}
              <div className="lg:col-span-2 hidden">
                {/* spacer – actual buttons are below the form scroll via position */}
              </div>
            </form>
          )}

          {/* ─── TAB 2: Akun Terhubung ─── */}
          {activeTab === 'akun' && (
            <div className="p-6 space-y-4">
              {errorMessage && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center space-x-2 text-rose-800 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span className="font-semibold">{errorMessage}</span>
                </div>
              )}

              {successMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center space-x-2 text-emerald-800 text-xs">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span className="font-semibold">{successMessage}</span>
                </div>
              )}

              {/* Google Calendar Card */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-5">
                <div className="flex items-start gap-4">
                  {/* Google "G" icon badge */}
                  <div className="w-10 h-10 rounded-xl bg-white border border-gray-200 shadow-xs flex items-center justify-center shrink-0">
                    <span className="text-base font-extrabold" style={{ color: '#4285F4' }}>G</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-extrabold text-gray-900 text-sm">Google Calendar</h3>
                    <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
                      Hubungkan akun Google Anda untuk memungkinkan admin mensinkronkan jadwal konseling
                      langsung ke Google Calendar Anda.
                    </p>

                    {gcalEmail ? (
                      <div className="mt-3 space-y-2">
                        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span className="text-xs font-semibold text-emerald-800 truncate">{gcalEmail}</span>
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={handleDisconnectGoogle}
                            disabled={isGcalLoading}
                            className="px-4 py-2 text-xs font-bold border border-red-200 text-red-600 rounded-xl hover:bg-red-50 transition-colors disabled:opacity-50"
                          >
                            {isGcalLoading ? 'Memutus...' : 'Putuskan'}
                          </button>
                        )}
                      </div>
                    ) : (
                      canEdit && (
                        <button
                          type="button"
                          onClick={handleConnectGoogle}
                          disabled={isGcalLoading}
                          className="mt-3 flex items-center gap-2 px-4 py-2 bg-[#3E0F8D] hover:bg-[#5C16C5] text-white text-xs font-bold rounded-xl transition-colors shadow-sm disabled:opacity-50"
                        >
                          <span className="font-extrabold text-[#E4DA72]">G</span>
                          {isGcalLoading ? 'Menghubungkan...' : 'Hubungkan Google'}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Note */}
                <div className="mt-4 bg-purple-50 rounded-xl border border-purple-100 p-3">
                  <p className="text-[11px] text-purple-800 leading-relaxed">
                    <span className="font-bold">Catatan:</span> Setelah terhubung, admin dapat menyinkronkan
                    jadwal sesi konseling langsung ke Google Calendar akun Anda.
                  </p>
                </div>
              </div>

              {!canEdit && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800 font-semibold">
                  Hanya konselor yang bersangkutan atau admin yang dapat mengubah akun terhubung.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer action buttons */}
        {activeTab === 'profil' && (
          <div className="flex items-center justify-end space-x-2 px-6 py-4 border-t border-gray-100 shrink-0 bg-white">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-200 text-gray-700 rounded-xl hover:bg-gray-50 font-semibold text-sm"
            >
              Batal
            </button>
            {canEdit && (
              <button
                type="submit"
                form="konselor-profile-form"
                onClick={() => handleSave()}
                disabled={isSaving}
                className="px-5 py-2 bg-[#3E0F8D] text-white rounded-xl font-bold hover:bg-[#5C16C5] shadow-sm text-sm disabled:opacity-50 transition-colors cursor-pointer flex items-center space-x-1.5"
              >
                {isSaving ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin mr-1" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Simpan Perubahan</span>
                )}
              </button>
            )}
          </div>
        )}
        {activeTab === 'akun' && (
          <div className="flex items-center justify-end px-6 py-4 border-t border-gray-100 shrink-0 bg-white">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-200 text-gray-700 rounded-xl hover:bg-gray-50 font-semibold text-sm"
            >
              Tutup
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
