import React, { useState } from 'react';
import {
  UserCheck,
  Search,
  Edit3,
  Archive,
  Phone,
  Mail,
  MapPin,
  Briefcase,
  UserPlus,
  X,
  CheckCircle2,
  AlertCircle,
  Link2
} from 'lucide-react';
import { DaftarKonselor, UserAccount } from '../../types';
import { maskPHI, maskPhone, maskEmail } from '../../utils/formatters';
import { ArchiveConfirmModal } from '../common/ArchiveConfirmModal';
import { SearchFilterBar, FilterColumn, FilterSelect, FilterChip } from '../common/SearchFilterBar';
import { KonselorAccountInfoModal } from './KonselorAccountInfoModal';
import { CreateLinkedAccountModal, CreateLinkedAccountPayload, LinkedAccountTarget } from './CreateLinkedAccountModal';

interface DaftarKonselorViewProps {
  data: DaftarKonselor[];
  onAdd: (item: Omit<DaftarKonselor, 'id' | 'created_at' | 'updated_at'>) => Promise<void>;
  onEdit: (id: string, item: Partial<DaftarKonselor>) => Promise<void>;
  onDelete: (id: string, reason?: string) => Promise<void>;
  isMaskedPHI: boolean;
  canEdit: boolean;
  currentUser: UserAccount;
  onAccountInfoSave: (id: string, data: Partial<DaftarKonselor>) => Promise<void>;
  availableUsers?: UserAccount[];
  canCreateAccount?: boolean;
  onCreateLinkedAccount?: (payload: CreateLinkedAccountPayload) => Promise<void>;
}

export const DaftarKonselorView: React.FC<DaftarKonselorViewProps> = ({
  data,
  onAdd,
  onEdit,
  onDelete,
  isMaskedPHI,
  canEdit,
  currentUser,
  onAccountInfoSave,
  availableUsers = [],
  canCreateAccount = false,
  onCreateLinkedAccount,
}) => {
  const [archiveTarget, setArchiveTarget] = useState<{ id: string; nama: string } | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<string>('name_asc');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DaftarKonselor | null>(null);

  // Account Info Modal State
  const [accountInfoTarget, setAccountInfoTarget] = useState<DaftarKonselor | null>(null);
  const [createAccountTarget, setCreateAccountTarget] = useState<LinkedAccountTarget | null>(null);

  const [formData, setFormData] = useState({
    nama: '',
    kelamin: 'P' as 'L' | 'P',
    tempat_tgl_lahir: '',
    no_wa: '',
    email: '',
    alamat: '',
    posisi: '',
    keahlian_spesialisasi: '',
    status_aktif: 'Aktif' as DaftarKonselor['status_aktif'],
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
      keahlian_spesialisasi: '',
      status_aktif: 'Aktif',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: DaftarKonselor) => {
    setEditingItem(item);
    setFormData({
      nama: item.nama,
      kelamin: item.kelamin,
      tempat_tgl_lahir: item.tempat_tgl_lahir || '',
      no_wa: item.no_wa,
      email: item.email,
      alamat: item.alamat || '',
      posisi: item.posisi || 'Konselor BOAS',
      keahlian_spesialisasi: item.keahlian_spesialisasi || '',
      status_aktif: item.status_aktif,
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
        const linkedAcc = c.account_id
          ? availableUsers.find((u) => String(u.id) === String(c.account_id))
          : null;
        if (linkedAcc && (linkedAcc.role === 'counselor_ruth' || linkedAcc.role === 'ruth_coordinator' || linkedAcc.role === 'security_auditor')) {
          return false;
        }
        const matchesSearch =
          c.nama.toLowerCase().includes(searchTerm.toLowerCase()) ||
          (c.posisi || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          (c.keahlian_spesialisasi || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          c.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
          c.no_wa.includes(searchTerm);

        const matchesStatus = filterStatus === 'ALL' || c.status_aktif === filterStatus;
        return matchesSearch && matchesStatus;
      })
      .sort((a, b) => {
        if (sortBy === 'name_asc') return a.nama.localeCompare(b.nama);
        if (sortBy === 'name_desc') return b.nama.localeCompare(a.nama);
        if (sortBy === 'latest') return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        return 0;
      });
  }, [data, availableUsers, searchTerm, filterStatus, sortBy]);

  const activeFiltersCount = [
    filterStatus !== 'ALL',
    sortBy !== 'name_asc',
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setFilterStatus('ALL');
    setSortBy('name_asc');
  };

  const activeFilterChips: FilterChip[] = [];
  if (filterStatus !== 'ALL') activeFilterChips.push({ key: 'status', label: `Status: ${filterStatus}`, onRemove: () => setFilterStatus('ALL') });
  if (sortBy !== 'name_asc') activeFilterChips.push({ key: 'sort', label: `Urutan Kustom`, onRemove: () => setSortBy('name_asc') });

  const findLinkedAccount = (konselor: DaftarKonselor): UserAccount | null => {
    if (!konselor.account_id) return null;
    return availableUsers.find((u) => String(u.id) === String(konselor.account_id)) || null;
  };

  // Determine if current user can edit a specific konselor's account info
  const getCanEditAccountInfo = (konselor: DaftarKonselor): boolean => {
    if (currentUser.role === 'admin' || currentUser.role === 'counselor_boas') return true;
    if (konselor.account_id && String(konselor.account_id) === String(currentUser.id)) return true;
    if (currentUser.email && konselor.email && currentUser.email === konselor.email) return true;
    if (currentUser.name && konselor.nama && currentUser.name === konselor.nama) return true;
    return false;
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-white p-5 rounded-2xl shadow-xs border border-gray-200">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-xl font-extrabold text-[#3E0F8D]">Daftar Konselor Resmi</h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D] font-bold border border-purple-200">
                {filteredData.length} Konselor Aktif
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-1">
              Data Seluruh Konselor &amp; Psikolog Resmi Yayasan BOAS (Otomatis Bertambah dari Calon Lolos Seleksi)
            </p>
          </div>

          <div className="flex items-center space-x-3 w-full sm:w-auto">
            {canEdit && (
              <button
                id="btn-add-daftar-konselor"
                onClick={openAddModal}
                className="flex items-center justify-center space-x-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm transition-all w-full sm:w-auto cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-[#E4DA72]" />
                <span>Tambah Konselor</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <SearchFilterBar
            searchId="search-konselor-input"
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            searchPlaceholder="Cari nama konselor, bidang spesialisasi, email..."
            activeFiltersCount={activeFiltersCount}
            onResetFilters={handleResetFilters}
            activeFilterChips={activeFilterChips}
            title="Filter Pencarian Konselor"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              <FilterColumn title="STATUS KERJA">
                <FilterSelect
                  id="filter-konselor-status-select"
                  label="Status Keaktifan"
                  value={filterStatus}
                  onChange={setFilterStatus}
                  options={[
                    { label: 'Semua Status', value: 'ALL' },
                    { label: 'Aktif Bertugas', value: 'Aktif' },
                    { label: 'Cuti Sementara', value: 'Cuti' },
                    { label: 'Nonaktif', value: 'Nonaktif' },
                  ]}
                />
              </FilterColumn>

              <FilterColumn title="URUTKAN DATA">
                <FilterSelect
                  label="Urutkan Berdasarkan"
                  value={sortBy}
                  onChange={setSortBy}
                  options={[
                    { label: 'Nama Konselor (A - Z)', value: 'name_asc' },
                    { label: 'Nama Konselor (Z - A)', value: 'name_desc' },
                    { label: 'Terbaru Ditambahkan', value: 'latest' },
                  ]}
                />
              </FilterColumn>
            </div>
          </SearchFilterBar>
        </div>
      </div>

      {/* Grid of Counselor Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredData.map((c) => (
          <div
            key={c.id}
            id={`konselor-card-${c.id}`}
            className="bg-white p-5 rounded-2xl shadow-xs border border-gray-200 hover:border-[#9564DD] transition-all flex flex-col justify-between cursor-pointer"
            onDoubleClick={() => setAccountInfoTarget(c)}
            title="Klik dua kali untuk melihat info akun"
          >
            <div>
              <div className="flex items-start justify-between">
                <div className="flex items-start space-x-3">
                  <div className="w-10 h-10 rounded-xl bg-purple-100 text-[#3E0F8D] font-bold flex items-center justify-center text-sm shrink-0 border border-purple-200">
                    <UserCheck className="w-5 h-5 text-[#3E0F8D]" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-900 text-base leading-tight">
                      {maskPHI(c.nama, isMaskedPHI)}
                    </h3>
                    <p className="text-xs text-[#9564DD] font-semibold mt-0.5">
                      {c.posisi || 'Konselor BOAS'}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                          c.status_aktif === 'Aktif'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : c.status_aktif === 'Cuti'
                            ? 'bg-amber-100 text-amber-800 border-amber-300'
                            : 'bg-gray-200 text-gray-700 border-gray-300'
                        }`}
                      >
                        Status: {c.status_aktif}
                      </span>
                      {c.asal_calon_id && (
                        <span className="text-[10px] text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                          ✓ Lolos Rekrutmen
                        </span>
                      )}
                      {(() => {
                        const linkedAcc = findLinkedAccount(c);
                        if (linkedAcc) {
                          return (
                            <span className="text-[10px] font-bold text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-200 inline-flex items-center space-x-1">
                              <Link2 className="w-2.5 h-2.5" />
                              <span>@{linkedAcc.username}</span>
                            </span>
                          );
                        }
                        if (canCreateAccount && onCreateLinkedAccount) {
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCreateAccountTarget({
                                  konselor_id: c.id,
                                  asal_calon_id: c.asal_calon_id,
                                  nama: c.nama,
                                  email: c.email,
                                  no_wa: c.no_wa,
                                  kelamin: c.kelamin,
                                  tempat_tgl_lahir: c.tempat_tgl_lahir,
                                  alamat: c.alamat,
                                  posisi: c.posisi,
                                  keahlian_spesialisasi: c.keahlian_spesialisasi,
                                  pengalaman: c.pengalaman,
                                  komitmen_bulan: c.komitmen_bulan,
                                });
                              }}
                              className="text-[10px] font-bold text-[#3E0F8D] bg-purple-50 hover:bg-purple-100 px-2 py-0.5 rounded-full border border-purple-200 inline-flex items-center space-x-1 cursor-pointer transition-colors"
                            >
                              <UserPlus className="w-2.5 h-2.5" />
                              <span>Buat Akun</span>
                            </button>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  </div>
                </div>

                {canEdit && (
                  <div className="flex items-center space-x-1">
                    <button
                      id={`edit-konselor-${c.id}`}
                      onClick={(e) => { e.stopPropagation(); openEditModal(c); }}
                      className="p-1.5 text-gray-400 hover:text-[#3E0F8D] hover:bg-purple-50 rounded-lg transition-colors"
                      title="Edit Data Konselor"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      id={`delete-konselor-${c.id}`}
                      onClick={(e) => { e.stopPropagation(); setArchiveTarget({ id: c.id, nama: c.nama }); }}
                      className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                      title="Arsipkan Data Konselor"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Counselor Details */}
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-gray-600 border-t border-gray-100 pt-3">
                <div className="flex items-center space-x-2">
                  <Phone className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="truncate">{maskPhone(c.no_wa, isMaskedPHI)}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <Mail className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="truncate">{maskEmail(c.email, isMaskedPHI)}</span>
                </div>
                {c.alamat && (
                  <div className="flex items-center space-x-2 sm:col-span-2">
                    <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span className="truncate">{maskPHI(c.alamat, isMaskedPHI)}</span>
                  </div>
                )}
                {c.keahlian_spesialisasi && (
                  <div className="flex items-center space-x-2 sm:col-span-2 bg-purple-50/60 p-2 rounded-lg border border-purple-100">
                    <Briefcase className="w-3.5 h-3.5 text-[#3E0F8D] shrink-0" />
                    <span className="text-[#3E0F8D] font-medium truncate">
                      Keahlian: {c.keahlian_spesialisasi}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}

        {filteredData.length === 0 && (
          <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-gray-200">
            <UserCheck className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-semibold">Belum ada data konselor resmi</p>
            <p className="text-xs text-gray-400 mt-1">
              Data konselor akan otomatis bertambah ketika Calon Konselor diset "Lolos Seleksi", atau klik "Tambah Konselor"
            </p>
          </div>
        )}
      </div>

      {/* Modal Form Tambah / Edit Konselor */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-purple-100 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-gray-900">
                  {editingItem ? 'Edit Data Konselor' : 'Tambah Konselor Baru'}
                </h3>
                <p className="text-xs text-gray-500">
                  Isi data lengkap konselor resmi yayasan
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Nama Lengkap Konselor *</label>
                <input
                  type="text"
                  required
                  value={formData.nama}
                  onChange={(e) => setFormData({ ...formData, nama: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Jenis Kelamin</label>
                  <select
                    value={formData.kelamin}
                    onChange={(e) => setFormData({ ...formData, kelamin: e.target.value as 'L' | 'P' })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                  >
                    <option value="P">Perempuan</option>
                    <option value="L">Laki-laki</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Status Aktif</label>
                  <select
                    value={formData.status_aktif}
                    onChange={(e) => setFormData({ ...formData, status_aktif: e.target.value as any })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Cuti">Cuti</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Nomor WhatsApp *</label>
                  <input
                    type="text"
                    required
                    value={formData.no_wa}
                    onChange={(e) => setFormData({ ...formData, no_wa: e.target.value })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                  />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Posisi / Spesialisasi Jabatan</label>
                <input
                  type="text"
                  value={formData.posisi}
                  onChange={(e) => setFormData({ ...formData, posisi: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                />
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Bidang Keahlian Spesifik</label>
                <input
                  type="text"
                  value={formData.keahlian_spesialisasi}
                  onChange={(e) => setFormData({ ...formData, keahlian_spesialisasi: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                />
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Alamat Domisili</label>
                <textarea
                  rows={2}
                  value={formData.alamat}
                  onChange={(e) => setFormData({ ...formData, alamat: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#9564DD]"
                />
              </div>

              <div className="pt-3 border-t border-gray-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-gray-200 text-gray-700 rounded-xl hover:bg-gray-50 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#3E0F8D] text-white rounded-xl font-bold hover:bg-[#5C16C5] shadow-sm"
                >
                  {editingItem ? 'Simpan Perubahan' : 'Tambah Konselor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Account Info Modal (double-click) */}
      <KonselorAccountInfoModal
        isOpen={accountInfoTarget !== null}
        konselor={accountInfoTarget}
        currentUser={currentUser}
        linkedAccount={accountInfoTarget ? findLinkedAccount(accountInfoTarget) : null}
        canEdit={accountInfoTarget ? getCanEditAccountInfo(accountInfoTarget) : false}
        onClose={() => setAccountInfoTarget(null)}
        onSave={onAccountInfoSave}
      />

      {onCreateLinkedAccount && (
        <CreateLinkedAccountModal
          isOpen={createAccountTarget !== null}
          target={createAccountTarget}
          isHeadAdmin={currentUser.role === 'admin'}
          onClose={() => setCreateAccountTarget(null)}
          onSubmit={onCreateLinkedAccount}
        />
      )}

      {/* Archive Modal */}
      {archiveTarget && (
        <ArchiveConfirmModal
          isOpen={true}
          title="Arsipkan Data Konselor"
          itemName={archiveTarget.nama}
          category="Daftar Konselor"
          onClose={() => setArchiveTarget(null)}
          onConfirm={async (reason) => {
            await onDelete(archiveTarget.id, reason);
            setArchiveTarget(null);
          }}
        />
      )}
    </div>
  );
};
