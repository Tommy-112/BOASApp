import React, { useState, useEffect } from 'react';
import { UserPlus, Eye, EyeOff, Link2, CheckCircle2, X } from 'lucide-react';
import { AppMode, UserRole } from '../../types';

export interface LinkedAccountTarget {
  nama: string;
  email?: string;
  no_wa?: string;
  kelamin?: 'L' | 'P';
  tempat_tgl_lahir?: string;
  alamat?: string;
  posisi?: string;
  keahlian_spesialisasi?: string;
  pengalaman?: string;
  komitmen_bulan?: number;
  asal_calon_id?: string;
  konselor_id?: string;
}

export interface CreateLinkedAccountPayload {
  name: string;
  username: string;
  password: string;
  role: UserRole;
  account_type: string;
  mode: AppMode;
  email: string;
  konselor_id?: string;
  asal_calon_id?: string;
  counselor_data: {
    nama: string;
    kelamin: 'L' | 'P';
    tempat_tgl_lahir: string;
    no_wa: string;
    email: string;
    alamat: string;
    posisi: string;
    keahlian_spesialisasi: string;
    pengalaman: string;
    komitmen_bulan?: number;
  };
}

interface CreateLinkedAccountModalProps {
  isOpen: boolean;
  target: LinkedAccountTarget | null;
  isHeadAdmin?: boolean;
  onClose: () => void;
  onSubmit: (payload: CreateLinkedAccountPayload) => Promise<void>;
}

const suggestUsername = (fullName: string): string => {
  const cleaned = (fullName || '')
    .replace(/^(kak|ibu|bapak|bp|dr\.?|psikolog)\s+/i, '')
    .split(',')[0]
    .trim()
    .split(/\s+/)[0]
    ?.replace(/[^a-zA-Z0-9]/g, '');
  if (!cleaned) return '';
  return `Kak${cleaned.charAt(0).toUpperCase()}${cleaned.slice(1)}`;
};

const generateRandomPassword = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  let res = '';
  for (let i = 0; i < 8; i++) {
    res += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return res + '1!';
};

export const CreateLinkedAccountModal: React.FC<CreateLinkedAccountModalProps> = ({
  isOpen,
  target,
  isHeadAdmin = false,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('boas_counselor');
  const [email, setEmail] = useState('');
  const [noWa, setNoWa] = useState('');
  const [posisi, setPosisi] = useState('');
  const [keahlian, setKeahlian] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && target) {
      setName(target.nama || '');
      setUsername(suggestUsername(target.nama || ''));
      setPassword(generateRandomPassword());
      setShowPassword(true);
      setRole('boas_counselor');
      setEmail(target.email || '');
      setNoWa(target.no_wa || '');
      setPosisi(target.posisi || 'Konselor BOAS');
      setKeahlian(target.keahlian_spesialisasi || '');
      setError(null);
    }
  }, [isOpen, target]);

  if (!isOpen || !target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !name.trim() || password.trim().length < 6) {
      setError('Nama, username, dan password (minimal 6 karakter) wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        username: username.trim().replace(/\s+/g, ''),
        password: password.trim(),
        role,
        account_type: role === 'admin' || role === 'counselor_boas' || role === 'counselor_ruth' ? 'admin' : 'counselor',
        mode: role === 'counselor_ruth' || role === 'ruth_coordinator' ? 'RUTH' : 'BOAS',
        email: email.trim(),
        konselor_id: target.konselor_id,
        asal_calon_id: target.asal_calon_id,
        counselor_data: {
          nama: name.trim(),
          kelamin: target.kelamin || 'P',
          tempat_tgl_lahir: target.tempat_tgl_lahir || '',
          no_wa: noWa.trim(),
          email: email.trim(),
          alamat: target.alamat || '',
          posisi: posisi.trim() || 'Konselor BOAS',
          keahlian_spesialisasi: keahlian.trim(),
          pengalaman: target.pengalaman || '',
          komitmen_bulan: target.komitmen_bulan,
        },
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Gagal membuat akun terhubung.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-purple-200 max-h-[90vh] overflow-y-auto space-y-4">
        <div className="flex items-start justify-between pb-3 border-b border-gray-100">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                Buat &amp; Hubungkan Akun Konselor
              </h3>
              <p className="text-xs text-gray-500">
                Buat kredensial login yang langsung terhubung ke profil Daftar Konselor
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 p-1 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-start space-x-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>
            Konselor <strong>{target.nama}</strong> telah diterima. Lengkapi username &amp; password di bawah ini untuk mengaktifkan akun login yang langsung tertaut dengan data konselornya.
          </span>
        </div>

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="font-bold text-gray-700 block mb-1">Nama Lengkap *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-gray-700 block mb-1">Username Login *</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                placeholder="Contoh: KakBudi"
                className="w-full px-3 py-2 border border-gray-300 rounded-xl font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-gray-700">Password *</label>
                <button
                  type="button"
                  onClick={() => setPassword(generateRandomPassword())}
                  className="text-[11px] text-[#3E0F8D] hover:underline font-bold cursor-pointer"
                >
                  Acak
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full pl-3 pr-9 py-2 border border-gray-300 rounded-xl font-mono focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 px-2.5 flex items-center text-gray-400 hover:text-gray-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="font-bold text-gray-700 block mb-1">Peran &amp; Hak Akses *</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 border border-gray-300 rounded-xl bg-white focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
            >
              <option value="boas_counselor">Konselor BOAS (Dashboard &amp; Laporan Sesi Konseling)</option>
              {isHeadAdmin && (
                <>
                  <option value="counselor">Konselor Terpadu (BOAS &amp; RUTH)</option>
                  <option value="counselor_boas">Admin BOAS</option>
                </>
              )}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-gray-700 block mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@rumahruth.or.id"
                className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
              />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Nomor WhatsApp</label>
              <input
                type="text"
                value={noWa}
                onChange={(e) => setNoWa(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-gray-700 block mb-1">Posisi / Jabatan</label>
              <input
                type="text"
                value={posisi}
                onChange={(e) => setPosisi(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
              />
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Bidang Keahlian</label>
              <input
                type="text"
                value={keahlian}
                onChange={(e) => setKeahlian(e.target.value)}
                placeholder="Contoh: Konseling Remaja, Keluarga"
                className="w-full px-3 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end space-x-2 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl cursor-pointer"
            >
              Nanti Saja
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-[#3E0F8D] hover:bg-[#28095E] rounded-xl shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Link2 className="w-3.5 h-3.5 text-[#E4DA72]" />
              <span>{isSubmitting ? 'Membuat Akun...' : 'Buat Akun & Hubungkan'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
