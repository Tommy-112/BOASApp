import React, { useState } from 'react';
import { 
  UserPlus, 
  Search, 
  Edit3, 
  Archive, 
  ShieldCheck, 
  FileText, 
  Phone, 
  Mail, 
  MapPin, 
  Briefcase, 
  Clock, 
  CheckCircle2, 
  X,
  AlertCircle,
  DownloadCloud,
  RefreshCw,
  AlertTriangle,
  ArrowRight,
  Trash2
} from 'lucide-react';
import { CalonKonselor } from '../../types';
import { maskPHI, maskPhone, maskEmail } from '../../utils/formatters';
import { ArchiveConfirmModal } from '../common/ArchiveConfirmModal';
import { DeleteConfirmModal } from '../common/DeleteConfirmModal';
import { SearchFilterBar, FilterColumn, FilterSelect, FilterChip } from '../common/SearchFilterBar';

interface CalonKonselorViewProps {
  data: CalonKonselor[];
  onAdd: (item: Omit<CalonKonselor, 'id' | 'data_hash' | 'created_at' | 'updated_at'>) => Promise<void>;
  onEdit: (id: string, item: Partial<CalonKonselor>) => Promise<void>;
  onDelete: (id: string, reason?: string) => Promise<void>;
  onPermanentDelete?: (id: string, reason?: string) => Promise<void>;
  isMaskedPHI: boolean;
  canEdit: boolean;
  canDelete?: boolean;
}

export const CalonKonselorView: React.FC<CalonKonselorViewProps> = ({
  data,
  onAdd,
  onEdit,
  onDelete,
  onPermanentDelete,
  isMaskedPHI,
  canEdit,
  canDelete = false,
}) => {
  const [archiveTarget, setArchiveTarget] = useState<{ id: string; nama: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; nama: string } | null>(null);
  const [isDeletingPermanent, setIsDeletingPermanent] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<string>('latest');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CalonKonselor | null>(null);
  const [inputMethod, setInputMethod] = useState<'manual' | 'gform'>('manual');
  
  // Fetching state & notification (success / failure feedback)
  const [isFetchingGForm, setIsFetchingGForm] = useState(false);
  const [fetchNotification, setFetchNotification] = useState<{
    type: 'success' | 'error';
    title: string;
    message: string;
    data?: any;
  } | null>(null);

  const [formData, setFormData] = useState({
    nama: '',
    kelamin: 'P' as 'L' | 'P',
    tempat_tgl_lahir: '',
    no_wa: '',
    email: '',
    alamat: '',
    posisi: 'Psikolog Klinis Dewasa',
    pengalaman: '',
    file_cv_komitmen_bulan: 'CV_Konselor.pdf (Komitmen 12 Bulan)',
    status_seleksi: 'Screening Dokumen' as CalonKonselor['status_seleksi'],
  });

  /**
   * =============================================================================
   * GOOGLE FORMS INTEGRATION HOOK
   * =============================================================================
   * Fungsi di bawah ini memfasilitasi penarikan live data respon pelamar calon konselor
   * dari Google Form / Google Sheets dan memberikan umpan balik notifikasi (berhasil / gagal).
   * =============================================================================
   */
  const handleFetchGForm = async (simulateError: boolean = false) => {
    setIsFetchingGForm(true);
    setFetchNotification(null);

    try {
      const res = await fetch('/api/boas/calon-konselor/gform-fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simulateError }),
      });

      const result = await res.json();

      if (res.ok && result.success) {
        setFetchNotification({
          type: 'success',
          title: 'Berhasil Menarik Data Calon Konselor dari Google Form!',
          message: result.message || '1 berkas formulir rekrutmen calon konselor berhasil disinkronkan ke database BOAS.',
          data: result.calon,
        });

        if (result.calon) {
          await onAdd({
            nama: result.calon.nama,
            kelamin: result.calon.kelamin,
            tempat_tgl_lahir: result.calon.tempat_tgl_lahir,
            no_wa: result.calon.no_wa,
            email: result.calon.email,
            alamat: result.calon.alamat,
            posisi: result.calon.posisi,
            pengalaman: result.calon.pengalaman,
            file_cv_komitmen_bulan: result.calon.file_cv_komitmen_bulan,
            status_seleksi: result.calon.status_seleksi,
          });
        }
      } else {
        setFetchNotification({
          type: 'error',
          title: 'Gagal Menarik Data dari Google Form',
          message: result.error || 'Server Google Form tidak merespons. Pastikan endpoint webhook rekrutmen atau izin Google Sheets aktif.',
        });
      }
    } catch (err: any) {
      setFetchNotification({
        type: 'error',
        title: 'Gagal Menarik Data dari Google Form',
        message: 'Koneksi jaringan terputus atau URL Google Form tidak dapat dijangkau (Network Error).',
      });
    } finally {
      setIsFetchingGForm(false);
    }
  };

  const openAddModal = () => {
    setEditingItem(null);
    setInputMethod('manual');
    setFetchNotification(null);
    setFormData({
      nama: '',
      kelamin: 'P',
      tempat_tgl_lahir: '',
      no_wa: '',
      email: '',
      alamat: '',
      posisi: '',
      pengalaman: '',
      file_cv_komitmen_bulan: '',
      status_seleksi: 'Screening Dokumen',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: CalonKonselor) => {
    setEditingItem(item);
    setInputMethod('manual');
    setFetchNotification(null);
    setFormData({
      nama: item.nama,
      kelamin: item.kelamin,
      tempat_tgl_lahir: item.tempat_tgl_lahir,
      no_wa: item.no_wa,
      email: item.email,
      alamat: item.alamat,
      posisi: item.posisi,
      pengalaman: item.pengalaman,
      file_cv_komitmen_bulan: item.file_cv_komitmen_bulan,
      status_seleksi: item.status_seleksi,
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nama.trim()) return;

    if (editingItem) {
      await onEdit(editingItem.id, formData);
    } else {
      await onAdd(formData);
    }
    setIsModalOpen(false);
  };

  const filteredData = React.useMemo(() => {
    return (data || [])
      .filter((c) => {
        if (!c) return false;
        const term = (searchTerm || '').toLowerCase();
        const nama = (c.nama || '').toLowerCase();
        const posisi = (c.posisi || '').toLowerCase();
        const email = (c.email || '').toLowerCase();
        const noWa = (c.no_wa || '').toLowerCase();

        const matchesSearch =
          nama.includes(term) ||
          posisi.includes(term) ||
          email.includes(term) ||
          noWa.includes(term);
        const matchesStatus = filterStatus === 'ALL' || c.status_seleksi === filterStatus;
        return matchesSearch && matchesStatus;
      })
      .sort((a, b) => {
        if (sortBy === 'latest') return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        if (sortBy === 'name_asc') return a.nama.localeCompare(b.nama);
        if (sortBy === 'name_desc') return b.nama.localeCompare(a.nama);
        return 0;
      });
  }, [data, searchTerm, filterStatus, sortBy]);

  const activeFiltersCount = [
    filterStatus !== 'ALL',
    sortBy !== 'latest',
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setFilterStatus('ALL');
    setSortBy('latest');
  };

  const activeFilterChips: FilterChip[] = [];
  if (filterStatus !== 'ALL') activeFilterChips.push({ key: 'status', label: `Tahap: ${filterStatus}`, onRemove: () => setFilterStatus('ALL') });
  if (sortBy !== 'latest') activeFilterChips.push({ key: 'sort', label: `Urutan Kustom`, onRemove: () => setSortBy('latest') });

  const getSeleksiBadge = (status: CalonKonselor['status_seleksi']) => {
    switch (status) {
      case 'Screening Dokumen':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'Interview':
        return 'bg-amber-100 text-amber-800 border-amber-300';
      case 'Lolos Seleksi':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300 font-bold';
      case 'Ditolak':
        return 'bg-gray-200 text-gray-700 border-gray-300';
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl shadow-xs border border-gray-200">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-xl font-extrabold text-[#3E0F8D]">Data Calon Konselor</h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D] font-bold border border-purple-200">
                {filteredData.length} Pelamar
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-1">
              Calon Konselor Yang Sudah Daftar
            </p>
          </div>

          <div className="flex items-center space-x-3 w-full sm:w-auto">
            {canEdit && (
              <button
                id="btn-add-calon-konselor"
                onClick={openAddModal}
                className="flex items-center justify-center space-x-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm transition-all w-full sm:w-auto cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-[#E4DA72]" />
                <span>Input Data Calon Konselor</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <SearchFilterBar
            searchId="search-calon-input"
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            searchPlaceholder="Cari nama calon konselor, spesialisasi, email..."
            activeFiltersCount={activeFiltersCount}
            onResetFilters={handleResetFilters}
            activeFilterChips={activeFilterChips}
            title="Filter Pencarian Calon Konselor"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              <FilterColumn title="TAHAP SELEKSI">
                <FilterSelect
                  id="filter-seleksi-select"
                  label="Status Tahap Seleksi"
                  value={filterStatus}
                  onChange={setFilterStatus}
                  options={[
                    { label: 'Semua Tahap Seleksi', value: 'ALL' },
                    { label: 'Screening Dokumen', value: 'Screening Dokumen' },
                    { label: 'Interview', value: 'Interview' },
                    { label: 'Lolos Seleksi', value: 'Lolos Seleksi' },
                    { label: 'Ditolak', value: 'Ditolak' },
                  ]}
                />
              </FilterColumn>

              <FilterColumn title="URUTKAN DATA">
                <FilterSelect
                  label="Urutkan Berdasarkan"
                  value={sortBy}
                  onChange={setSortBy}
                  options={[
                    { label: 'Terbaru Mendaftar', value: 'latest' },
                    { label: 'Nama Pelamar (A - Z)', value: 'name_asc' },
                    { label: 'Nama Pelamar (Z - A)', value: 'name_desc' },
                  ]}
                />
              </FilterColumn>
            </div>
          </SearchFilterBar>
        </div>
      </div>

      {/* Cards List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredData.map((c) => (
          <div
            key={c.id}
            id={`calon-card-${c.id}`}
            className="bg-white p-5 rounded-2xl shadow-xs border border-slate-200 hover:border-slate-300 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start space-x-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 font-semibold flex items-center justify-center text-xs shrink-0 border border-slate-200/80">
                    {c.kelamin === 'L' ? 'L' : 'P'}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-gray-900 text-base leading-tight truncate">
                      {maskPHI(c.nama, isMaskedPHI)}
                    </h3>
                    <p className="text-xs text-[#9564DD] font-semibold mt-0.5">{c.posisi}</p>
                    <div className="mt-1.5">
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${getSeleksiBadge(c.status_seleksi)}`}>
                        Status: {c.status_seleksi}
                      </span>
                    </div>
                  </div>
                </div>

                {canEdit && (
                  <div className="flex items-center space-x-1 shrink-0 self-end sm:self-start">
                    <button
                      id={`edit-calon-${c.id}`}
                      onClick={() => openEditModal(c)}
                      title="Edit Data Calon Konselor"
                      className="p-1.5 text-gray-500 hover:text-[#3E0F8D] hover:bg-purple-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      id={`archive-calon-${c.id}`}
                      onClick={() => setArchiveTarget({ id: c.id, nama: c.nama })}
                      title="Arsipkan Calon Konselor"
                      className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                    {canDelete && (
                      <button
                        id={`delete-calon-${c.id}`}
                        onClick={() => setDeleteTarget({ id: c.id, nama: c.nama })}
                        title="Hapus Permanen Calon Konselor (Admin BOAS Only)"
                        className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Data Detail Fields */}
              <div className="mt-4 space-y-2 text-xs text-gray-600 border-t border-gray-100 pt-3">
                <div className="flex items-center space-x-2">
                  <Briefcase className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="font-medium text-gray-500">Pengalaman:</span>
                  <span className="text-gray-900 font-medium">{c.pengalaman}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <FileText className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="font-medium text-gray-500">CV & Komitmen:</span>
                  <span className="text-[#3E0F8D] font-bold bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                    {c.file_cv_komitmen_bulan}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div className="flex items-center space-x-1.5">
                    <Phone className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span className="text-gray-900">{maskPhone(c.no_wa, isMaskedPHI)}</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <Mail className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span className="text-gray-900 truncate">{maskEmail(c.email, isMaskedPHI)}</span>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="font-medium text-gray-500">TTL & Alamat:</span>
                  <span className="text-gray-900 truncate">{c.tempat_tgl_lahir} • {maskPHI(c.alamat, isMaskedPHI)}</span>
                </div>
              </div>
            </div>

            {/* Card Footer */}
            <div className="mt-4 pt-2 border-t border-gray-100 flex items-center justify-between text-[11px]">
              <span className="text-gray-400 text-[10px]">ID: {c.id}</span>
              <span className="text-[10px] text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full font-semibold">Tersimpan Aman</span>
            </div>
          </div>
        ))}
      </div>

      {filteredData.length === 0 && (
        <div className="bg-white rounded-2xl p-12 text-center border border-gray-200">
          <AlertCircle className="w-12 h-12 text-gray-400 mx-auto mb-3" />
          <p className="text-base font-bold text-gray-700">Tidak ada pelamar calon konselor yang cocok</p>
        </div>
      )}

      {/* Modal Input & Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-[#3E0F8D] text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <UserPlus className="w-5 h-5 text-[#E4DA72]" />
                <h3 className="font-bold text-base">
                  {editingItem ? 'Edit Data Calon Konselor' : 'Input Data Calon Konselor'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-purple-200 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!editingItem && (
              <div className="p-4 bg-purple-50/90 border-b border-purple-200">
                <label className="block text-xs font-black text-[#3E0F8D] uppercase tracking-wider mb-1.5">
                  Pilih Metode Input Calon Konselor:
                </label>
                <select
                  id="select-calon-input-method"
                  value={inputMethod}
                  onChange={(e) => {
                    const val = e.target.value as 'manual' | 'gform';
                    setInputMethod(val);
                    setFetchNotification(null);
                  }}
                  className="w-full px-3.5 py-2.5 bg-white border-2 border-purple-300 rounded-xl text-xs font-extrabold text-gray-800 shadow-xs focus:ring-2 focus:ring-[#9564DD] focus:outline-none cursor-pointer"
                >
                  <option value="manual">1. Input Manual (Tampilkan Formulir Calon Konselor)</option>
                  <option value="gform">2. Fetch from GForm (Tarik Data dari Google Form)</option>
                </select>
                <p className="text-[11px] text-purple-700 mt-1.5 font-medium">
                  {inputMethod === 'manual' 
                    ? 'Mode aktif: Formulir input manual ditampilkan di bawah untuk pengisian data calon konselor baru.'
                    : 'Mode aktif: Formulir manual disembunyikan. Menampilkan panel penarikan data Google Form pendaftaran calon konselor.'}
                </p>
              </div>
            )}

            {/* MANUAL FORM INPUT UI */}
            {(inputMethod === 'manual' || editingItem) && (
              <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Nama Lengkap & Gelar *</label>
                  <input
                    type="text"
                    required
                    value={formData.nama}
                    onChange={(e) => setFormData({ ...formData, nama: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Jenis Kelamin *</label>
                    <select
                      value={formData.kelamin}
                      onChange={(e) => setFormData({ ...formData, kelamin: e.target.value as 'L' | 'P' })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    >
                      <option value="P">Perempuan (P)</option>
                      <option value="L">Laki-laki (L)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Tempat & Tanggal Lahir *</label>
                    <input
                      type="text"
                      required
                      value={formData.tempat_tgl_lahir}
                      onChange={(e) => setFormData({ ...formData, tempat_tgl_lahir: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">No. WhatsApp *</label>
                    <input
                      type="text"
                      required
                      value={formData.no_wa}
                      onChange={(e) => setFormData({ ...formData, no_wa: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Alamat Domisili *</label>
                  <input
                    type="text"
                    required
                    value={formData.alamat}
                    onChange={(e) => setFormData({ ...formData, alamat: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Posisi / Spesialisasi *</label>
                    <input
                      type="text"
                      required
                      value={formData.posisi}
                      onChange={(e) => setFormData({ ...formData, posisi: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Pengalaman *</label>
                    <input
                      type="text"
                      required
                      value={formData.pengalaman}
                      onChange={(e) => setFormData({ ...formData, pengalaman: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">File CV & Komitmen Bulan *</label>
                    <input
                      type="text"
                      required
                      value={formData.file_cv_komitmen_bulan}
                      onChange={(e) => setFormData({ ...formData, file_cv_komitmen_bulan: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Status Seleksi *</label>
                    <select
                      value={formData.status_seleksi}
                      onChange={(e) => setFormData({ ...formData, status_seleksi: e.target.value as any })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                    >
                      <option value="Screening Dokumen">Screening Dokumen</option>
                      <option value="Interview">Interview</option>
                      <option value="Lolos Seleksi">Lolos Seleksi</option>
                      <option value="Ditolak">Ditolak</option>
                    </select>
                  </div>
                </div>

                <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 text-xs text-purple-900 flex items-start space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-[#3E0F8D] shrink-0 mt-0.5" />
                  <p>
                    Data calon konselor disimpan dengan aman ke Database BOAS.
                  </p>
                </div>

                <div className="flex items-center justify-end space-x-3 pt-3 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 border border-gray-300 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-xl text-sm font-semibold shadow-sm transition-all"
                  >
                    {editingItem ? 'Simpan Perubahan' : 'Input ke Database BOAS'}
                  </button>
                </div>
              </form>
            )}

            {/* FETCH FROM GFORM UI WITH NOTIFICATION (SUCCESS / FAILURE) */}
            {inputMethod === 'gform' && !editingItem && (
              <div className="p-6 overflow-y-auto space-y-5">
                <div className="bg-purple-50 border border-purple-200 rounded-2xl p-5">
                  <div className="flex items-start space-x-3">
                    <div className="p-2.5 bg-[#3E0F8D] text-white rounded-xl shadow-xs">
                      <DownloadCloud className="w-6 h-6" />
                    </div>
                    <div className="flex-1">
                      <h4 className="text-sm font-extrabold text-[#3E0F8D]">
                        Sinkronisasi Rekrutmen Google Form Konselor
                      </h4>
                      <p className="text-xs text-purple-900/80 mt-1 leading-relaxed">
                        Tarik berkas pendaftaran calon konselor masuk terbaru secara otomatis dari Google Forms / Google Sheets ke database calon konselor BOAS.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <button
                      type="button"
                      id="btn-trigger-gform-calon-fetch"
                      onClick={() => handleFetchGForm(false)}
                      disabled={isFetchingGForm}
                      className="flex-1 flex items-center justify-center space-x-2 px-4 py-2.5 bg-[#3E0F8D] hover:bg-[#28095E] disabled:bg-purple-400 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                    >
                      <RefreshCw className={`w-4 h-4 ${isFetchingGForm ? 'animate-spin' : ''}`} />
                      <span>{isFetchingGForm ? 'Sedang Menarik Data...' : 'Tarik Data dari Google Form'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleFetchGForm(true)}
                      disabled={isFetchingGForm}
                      title="Uji coba menampilkan notifikasi kegagalan jika koneksi Google Form bermasalah"
                      className="px-3 py-2.5 bg-white hover:bg-red-50 text-red-600 border border-red-200 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                    >
                      Uji Notifikasi Gagal
                    </button>
                  </div>
                </div>

                {/* NOTIFICATION FEEDBACK DISPLAY */}
                {isFetchingGForm && (
                  <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl flex items-center space-x-3 animate-pulse">
                    <RefreshCw className="w-5 h-5 text-blue-600 animate-spin shrink-0" />
                    <div>
                      <p className="text-xs font-bold text-blue-900">Menghubungi Google Form API...</p>
                      <p className="text-[11px] text-blue-700">
                        Memproses sinkronisasi respon formulir calon konselor ke database.
                      </p>
                    </div>
                  </div>
                )}

                {/* SUCCESS NOTIFICATION */}
                {!isFetchingGForm && fetchNotification?.type === 'success' && (
                  <div className="p-4 bg-emerald-50 border-2 border-emerald-300 rounded-2xl space-y-3">
                    <div className="flex items-start space-x-2.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <h5 className="text-xs font-black text-emerald-900 uppercase tracking-wide">
                          {fetchNotification.title}
                        </h5>
                        <p className="text-xs text-emerald-800 mt-0.5">
                          {fetchNotification.message}
                        </p>
                      </div>
                    </div>

                    {fetchNotification.data && (
                      <div className="bg-white p-3.5 rounded-xl border border-emerald-200 space-y-1.5 text-xs text-gray-700">
                        <div className="flex justify-between border-b border-gray-100 pb-1">
                          <span className="font-semibold text-gray-500">Nama Calon:</span>
                          <span className="font-extrabold text-[#3E0F8D]">{fetchNotification.data.nama}</span>
                        </div>
                        <div className="flex justify-between border-b border-gray-100 pb-1">
                          <span className="font-semibold text-gray-500">Posisi:</span>
                          <span className="font-bold text-gray-800">{fetchNotification.data.posisi}</span>
                        </div>
                        <div className="flex justify-between border-b border-gray-100 pb-1">
                          <span className="font-semibold text-gray-500">Email:</span>
                          <span className="font-mono text-gray-800">{fetchNotification.data.email}</span>
                        </div>
                        <div className="flex justify-between border-b border-gray-100 pb-1">
                          <span className="font-semibold text-gray-500">Pengalaman:</span>
                          <span className="text-gray-800">{fetchNotification.data.pengalaman}</span>
                        </div>
                        <div className="flex justify-between pt-1">
                          <span className="font-semibold text-gray-500">Status Seleksi:</span>
                          <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                            {fetchNotification.data.status_seleksi}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => setIsModalOpen(false)}
                        className="flex items-center space-x-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer"
                      >
                        <span>Selesai & Lihat di Tabel Calon Konselor</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* ERROR NOTIFICATION */}
                {!isFetchingGForm && fetchNotification?.type === 'error' && (
                  <div className="p-4 bg-red-50 border-2 border-red-300 rounded-2xl space-y-2">
                    <div className="flex items-start space-x-2.5">
                      <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <h5 className="text-xs font-black text-red-900 uppercase tracking-wide">
                          {fetchNotification.title}
                        </h5>
                        <p className="text-xs text-red-700 mt-1 leading-relaxed font-medium">
                          {fetchNotification.message}
                        </p>
                      </div>
                    </div>
                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleFetchGForm(false)}
                        className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg transition-all cursor-pointer"
                      >
                        Coba Tarik Ulang
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end pt-3 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 border border-gray-300 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* In-App Confirmation Modal for Archiving */}
      <ArchiveConfirmModal
        isOpen={!!archiveTarget}
        title="Arsipkan Calon Konselor"
        itemName={archiveTarget?.nama || ''}
        module="BOAS"
        category="Calon Konselor"
        onClose={() => setArchiveTarget(null)}
        onConfirm={async (reason) => {
          if (archiveTarget) {
            await onDelete(archiveTarget.id, reason);
            setArchiveTarget(null);
          }
        }}
      />

      {/* Delete Permanent Confirmation Modal (Admin BOAS Only) */}
      {deleteTarget && (
        <DeleteConfirmModal
          isOpen={true}
          title="Hapus Permanen Calon Konselor"
          itemName={deleteTarget.nama}
          module="BOAS"
          category="Calon Konselor"
          onClose={() => setDeleteTarget(null)}
          onConfirm={async (reason) => {
            if (onPermanentDelete) {
              setIsDeletingPermanent(true);
              try {
                await onPermanentDelete(deleteTarget.id, reason);
              } finally {
                setIsDeletingPermanent(false);
                setDeleteTarget(null);
              }
            }
          }}
          isLoading={isDeletingPermanent}
        />
      )}
    </div>
  );
};
