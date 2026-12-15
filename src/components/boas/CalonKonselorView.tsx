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
  Trash2,
  RefreshCw,
  Link2
} from 'lucide-react';
import { CalonKonselor, DaftarKonselor, UserAccount } from '../../types';
import { maskPHI, maskPhone, maskEmail } from '../../utils/formatters';
import { ArchiveConfirmModal } from '../common/ArchiveConfirmModal';
import { DeleteConfirmModal } from '../common/DeleteConfirmModal';
import { SearchFilterBar, FilterColumn, FilterSelect, FilterChip } from '../common/SearchFilterBar';
import { GoogleFormIntegrationModal } from './GoogleFormIntegrationModal';
import { CreateLinkedAccountModal, CreateLinkedAccountPayload, LinkedAccountTarget } from './CreateLinkedAccountModal';

interface CalonKonselorViewProps {
  data: CalonKonselor[];
  onAdd: (item: Omit<CalonKonselor, 'id' | 'data_hash' | 'created_at' | 'updated_at'>) => Promise<{ calon?: CalonKonselor; konselor?: DaftarKonselor | null } | void>;
  onEdit: (id: string, item: Partial<CalonKonselor>) => Promise<{ calon?: CalonKonselor; konselor?: DaftarKonselor | null } | void>;
  onDelete: (id: string, reason?: string) => Promise<void>;
  onPermanentDelete?: (id: string, reason?: string) => Promise<void>;
  isMaskedPHI: boolean;
  canEdit: boolean;
  canDelete?: boolean;
  daftarKonselor?: DaftarKonselor[];
  availableUsers?: UserAccount[];
  canCreateAccount?: boolean;
  isHeadAdmin?: boolean;
  onCreateLinkedAccount?: (payload: CreateLinkedAccountPayload) => Promise<void>;
  onRefreshData?: () => Promise<void>;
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
  daftarKonselor = [],
  availableUsers = [],
  canCreateAccount = false,
  isHeadAdmin = false,
  onCreateLinkedAccount,
  onRefreshData,
}) => {
  const [archiveTarget, setArchiveTarget] = useState<{ id: string; nama: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; nama: string } | null>(null);
  const [isDeletingPermanent, setIsDeletingPermanent] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<string>('latest');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isGFormModalOpen, setIsGFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CalonKonselor | null>(null);
  const [accountTarget, setAccountTarget] = useState<LinkedAccountTarget | null>(null);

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

  const openAddModal = () => {
    setEditingItem(null);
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

  const findLinkedCounselorAndAccount = (calon: CalonKonselor) => {
    const counselor = daftarKonselor.find(
      (k) =>
        k.asal_calon_id === calon.id ||
        (k.nama && calon.nama && k.nama.trim().toLowerCase() === calon.nama.trim().toLowerCase())
    );
    const account = counselor?.account_id
      ? availableUsers.find((u) => String(u.id) === String(counselor.account_id)) || null
      : null;
    return { counselor, account };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nama.trim()) return;

    const wasAlreadyAccepted = editingItem?.status_seleksi === 'Lolos Seleksi';
    const result = editingItem
      ? await onEdit(editingItem.id, formData)
      : await onAdd(formData);
    setIsModalOpen(false);

    if (
      formData.status_seleksi === 'Lolos Seleksi' &&
      !wasAlreadyAccepted &&
      canCreateAccount &&
      onCreateLinkedAccount
    ) {
      const savedCalon = (result && 'calon' in result && result.calon) ? result.calon : editingItem;
      const savedKonselor = (result && 'konselor' in result) ? result.konselor : undefined;
      const alreadyHasAccount = Boolean(
        savedKonselor?.account_id &&
        availableUsers.some((u) => String(u.id) === String(savedKonselor.account_id))
      );
      if (!alreadyHasAccount) {
        setAccountTarget({
          asal_calon_id: savedCalon?.id,
          konselor_id: savedKonselor?.id,
          nama: formData.nama,
          email: formData.email,
          no_wa: formData.no_wa,
          kelamin: formData.kelamin,
          tempat_tgl_lahir: formData.tempat_tgl_lahir,
          alamat: formData.alamat,
          posisi: formData.posisi,
          pengalaman: formData.pengalaman,
        });
      }
    }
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

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            {canEdit && (
              <>
                <button
                  id="btn-sync-gform-calon"
                  onClick={() => setIsGFormModalOpen(true)}
                  className="flex items-center justify-center space-x-2 bg-[#E4DA72] hover:bg-[#d8ce60] text-[#3E0F8D] px-4 py-2.5 rounded-xl text-sm font-extrabold shadow-sm transition-all w-full sm:w-auto cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Tarik Data GForm</span>
                </button>
                <button
                  id="btn-add-calon-konselor"
                  onClick={openAddModal}
                  className="flex items-center justify-center space-x-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm transition-all w-full sm:w-auto cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-[#E4DA72]" />
                  <span>Input Data Calon Konselor</span>
                </button>
              </>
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
            <div className="mt-4 pt-2 border-t border-gray-100 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-gray-400 text-[10px]">ID: {c.id}</span>
              {c.status_seleksi === 'Lolos Seleksi' && (() => {
                const { counselor, account } = findLinkedCounselorAndAccount(c);
                if (account) {
                  return (
                    <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 inline-flex items-center space-x-1">
                      <Link2 className="w-3 h-3" />
                      <span>Akun: @{account.username}</span>
                    </span>
                  );
                }
                if (canCreateAccount && onCreateLinkedAccount) {
                  return (
                    <button
                      type="button"
                      id={`calon-create-account-${c.id}`}
                      onClick={() =>
                        setAccountTarget({
                          asal_calon_id: c.id,
                          konselor_id: counselor?.id,
                          nama: c.nama,
                          email: c.email,
                          no_wa: c.no_wa,
                          kelamin: c.kelamin,
                          tempat_tgl_lahir: c.tempat_tgl_lahir,
                          alamat: c.alamat,
                          posisi: c.posisi,
                          pengalaman: c.pengalaman,
                          komitmen_bulan: c.komitmen_bulan,
                        })
                      }
                      className="text-[11px] font-bold text-white bg-[#3E0F8D] hover:bg-[#28095E] px-2.5 py-1 rounded-lg inline-flex items-center space-x-1 cursor-pointer transition-colors"
                    >
                      <UserPlus className="w-3 h-3 text-[#E4DA72]" />
                      <span>Buat Akun Konselor</span>
                    </button>
                  );
                }
                return null;
              })()}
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

            {/* MANUAL FORM INPUT UI */}
            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
              {!editingItem && (
                <div className="p-3.5 bg-purple-50/70 rounded-xl border border-purple-200 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-extrabold text-[#3E0F8D] uppercase tracking-wide">
                      Impor dari Google Form / Sheets?
                    </p>
                    <p className="text-[11px] text-purple-800 mt-0.5">
                      Upload file CSV hasil Google Form atau hubungkan link Google Sheets Live CSV.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsModalOpen(false);
                      setIsGFormModalOpen(true);
                    }}
                    className="shrink-0 flex items-center space-x-1.5 px-3 py-2 bg-[#E4DA72] hover:bg-[#d8ce60] text-[#3E0F8D] rounded-xl text-xs font-extrabold shadow-xs cursor-pointer transition-all"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Upload CSV / Link Sheets</span>
                  </button>
                </div>
              )}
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

      <GoogleFormIntegrationModal
        isOpen={isGFormModalOpen}
        onClose={() => setIsGFormModalOpen(false)}
        mode="calon_konselor"
        onImportCalonToDatabase={async (records) => {
          for (const rec of records) {
            await onAdd(rec);
          }
        }}
        onSyncComplete={onRefreshData}
      />

      {onCreateLinkedAccount && (
        <CreateLinkedAccountModal
          isOpen={accountTarget !== null}
          target={accountTarget}
          isHeadAdmin={isHeadAdmin}
          onClose={() => setAccountTarget(null)}
          onSubmit={onCreateLinkedAccount}
        />
      )}
    </div>
  );
};
