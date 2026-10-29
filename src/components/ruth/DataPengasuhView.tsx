import React, { useState } from 'react';
import { 
  Users, 
  Search, 
  Plus, 
  Edit3, 
  Archive, 
  ShieldCheck, 
  Phone, 
  Mail, 
  X,
  AlertCircle,
  Clock,
  Baby,
  Trash2
} from 'lucide-react';
import { DataPengasuh, JadwalPengasuh } from '../../types';
import { maskPHI, maskPhone, maskEmail } from '../../utils/formatters';
import { computePengasuhHoursSummary } from '../../utils/shiftCoverage';
import { ArchiveConfirmModal } from '../common/ArchiveConfirmModal';
import { DeleteConfirmModal } from '../common/DeleteConfirmModal';
import { SearchFilterBar, FilterColumn, FilterSelect, FilterChip } from '../common/SearchFilterBar';

interface DataPengasuhViewProps {
  data: DataPengasuh[];
  jadwalList?: JadwalPengasuh[];
  onAdd: (item: Omit<DataPengasuh, 'id' | 'data_hash' | 'created_at' | 'updated_at'>) => Promise<void>;
  onEdit: (id: string, item: Partial<DataPengasuh>) => Promise<void>;
  onDelete: (id: string, reason?: string) => Promise<void>;
  onPermanentDelete?: (id: string, reason?: string) => Promise<void>;
  isMaskedPHI: boolean;
  canEdit: boolean;
  canDelete?: boolean;
}

export const DataPengasuhView: React.FC<DataPengasuhViewProps> = ({
  data,
  jadwalList = [],
  onAdd,
  onEdit,
  onDelete,
  onPermanentDelete,
  isMaskedPHI,
  canEdit,
  canDelete = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterTipe, setFilterTipe] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<string>('name_asc');

  // Modal State
  const [archiveTarget, setArchiveTarget] = useState<{ id: string; nama: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; nama: string } | null>(null);
  const [isDeletingPermanent, setIsDeletingPermanent] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DataPengasuh | null>(null);
  const [formData, setFormData] = useState({
    nama: '',
    tipe: 'Tetap' as DataPengasuh['tipe'],
    status: 'Aktif' as DataPengasuh['status'],
    email: '',
    no_wa: '',
  });

  const openAddModal = () => {
    setEditingItem(null);
    setFormData({
      nama: '',
      tipe: 'Tetap',
      status: 'Aktif',
      email: '',
      no_wa: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: DataPengasuh) => {
    setEditingItem(item);
    setFormData({
      nama: item.nama,
      tipe: item.tipe,
      status: item.status,
      email: item.email,
      no_wa: item.no_wa,
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nama.trim()) return;

    const payload = {
      ...formData,
    };

    if (editingItem) {
      await onEdit(editingItem.id, payload);
    } else {
      await onAdd(payload as any);
    }
    setIsModalOpen(false);
  };

  const filteredData = React.useMemo(() => {
    return (data || [])
      .filter((p) => {
        if (!p) return false;
        const term = (searchTerm || '').toLowerCase();
        const nama = (p.nama || '').toLowerCase();
        const email = (p.email || '').toLowerCase();
        const noWa = (p.no_wa || '').toLowerCase();

        const matchesSearch =
          nama.includes(term) ||
          email.includes(term) ||
          noWa.includes(term);
        const matchesStatus = filterStatus === 'ALL' || p.status === filterStatus;
        const matchesTipe = filterTipe === 'ALL' || p.tipe === filterTipe;
        return matchesSearch && matchesStatus && matchesTipe;
      })
      .sort((a, b) => {
        if (sortBy === 'name_asc') return a.nama.localeCompare(b.nama);
        if (sortBy === 'name_desc') return b.nama.localeCompare(a.nama);
        return 0;
      });
  }, [data, searchTerm, filterStatus, filterTipe, sortBy]);

  const activeFiltersCount = [
    filterStatus !== 'ALL',
    filterTipe !== 'ALL',
    sortBy !== 'name_asc',
  ].filter(Boolean).length;

  const handleResetFilters = () => {
    setFilterStatus('ALL');
    setFilterTipe('ALL');
    setSortBy('name_asc');
  };

  const activeFilterChips: FilterChip[] = [];
  if (filterStatus !== 'ALL') activeFilterChips.push({ key: 'status', label: `Status: ${filterStatus}`, onRemove: () => setFilterStatus('ALL') });
  if (filterTipe !== 'ALL') activeFilterChips.push({ key: 'tipe', label: `Tipe: ${filterTipe}`, onRemove: () => setFilterTipe('ALL') });
  if (sortBy !== 'name_asc') activeFilterChips.push({ key: 'sort', label: `Urutan Kustom`, onRemove: () => setSortBy('name_asc') });

  const getStatusBadge = (status: DataPengasuh['status']) => {
    switch (status) {
      case 'Aktif':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'Cuti':
        return 'bg-amber-100 text-amber-800 border-amber-300';
      case 'Nonaktif':
        return 'bg-gray-100 text-gray-700 border-gray-300';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl shadow-xs border border-gray-200">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-xl font-extrabold text-[#3E0F8D]">Data Pengasuh RUTH</h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-100 text-[#3E0F8D] font-bold border border-purple-200">
                {filteredData.length} Pengasuh
              </span>
            </div>
            <p className="text-sm text-gray-500 mt-1">
              Skematik Alur RUTH: Masukan & Kelola Data Pengasuh Bayi
            </p>
          </div>

          <div className="flex items-center space-x-3 w-full sm:w-auto">
            {canEdit && (
              <button
                id="btn-add-pengasuh"
                onClick={openAddModal}
                className="flex items-center justify-center space-x-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-sm transition-all w-full sm:w-auto cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#E4DA72]" />
                <span>Masukan Data Pengasuh</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="mt-5 pt-4 border-t border-gray-100">
          <SearchFilterBar
            searchId="search-pengasuh-input"
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            searchPlaceholder="Cari nama pengasuh, email, no WhatsApp..."
            activeFiltersCount={activeFiltersCount}
            onResetFilters={handleResetFilters}
            activeFilterChips={activeFilterChips}
            title="Filter Pencarian Data Pengasuh"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              <FilterColumn title="STATUS KERJA">
                <FilterSelect
                  id="filter-pengasuh-status-select"
                  label="Status Kerja"
                  value={filterStatus}
                  onChange={setFilterStatus}
                  options={[
                    { label: 'Semua Status', value: 'ALL' },
                    { label: 'Aktif Bekerja', value: 'Aktif' },
                    { label: 'Cuti Sementara', value: 'Cuti' },
                    { label: 'Nonaktif', value: 'Nonaktif' },
                  ]}
                />
              </FilterColumn>

              <FilterColumn title="TIPE PENGASUH">
                <FilterSelect
                  label="Tipe Penugasan"
                  value={filterTipe}
                  onChange={setFilterTipe}
                  options={[
                    { label: 'Semua Tipe', value: 'ALL' },
                    { label: 'Tetap', value: 'Tetap' },
                    { label: 'Volunteer', value: 'Volunteer' },
                    { label: 'Shift', value: 'Shift' },
                  ]}
                />
              </FilterColumn>

              <FilterColumn title="URUTKAN DATA">
                <FilterSelect
                  label="Urutkan Berdasarkan"
                  value={sortBy}
                  onChange={setSortBy}
                  options={[
                    { label: 'Nama Pengasuh (A - Z)', value: 'name_asc' },
                    { label: 'Nama Pengasuh (Z - A)', value: 'name_desc' },
                  ]}
                />
              </FilterColumn>
            </div>
          </SearchFilterBar>
        </div>
      </div>

      {/* Grid of Caregiver Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredData.map((p) => {
          const hrsSummary = computePengasuhHoursSummary(p, jadwalList);
          return (
          <div
            key={p.id}
            id={`pengasuh-card-${p.id}`}
            className="bg-white p-5 rounded-2xl shadow-xs border border-slate-200 hover:border-slate-300 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-purple-100 text-[#3E0F8D] font-extrabold flex items-center justify-center text-sm border border-purple-200 shrink-0">
                    {p.nama.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-gray-900 text-sm sm:text-base leading-tight truncate">
                      {maskPHI(p.nama, isMaskedPHI)}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="text-xs font-semibold text-[#9564DD] bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                        {p.tipe}
                      </span>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${getStatusBadge(p.status)}`}>
                        {p.status}
                      </span>
                    </div>
                  </div>
                </div>

                {canEdit && (
                  <div className="flex items-center space-x-1 shrink-0 self-end sm:self-start">
                    <button
                      id={`edit-pengasuh-${p.id}`}
                      onClick={() => openEditModal(p)}
                      title="Edit Data Pengasuh"
                      className="p-1.5 text-gray-500 hover:text-[#3E0F8D] hover:bg-purple-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      id={`archive-pengasuh-${p.id}`}
                      onClick={() => setArchiveTarget({ id: p.id, nama: p.nama })}
                      title="Arsipkan Pengasuh"
                      className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                    {canDelete && (
                      <button
                        id={`delete-pengasuh-${p.id}`}
                        onClick={() => setDeleteTarget({ id: p.id, nama: p.nama })}
                        title="Hapus Permanen Data Pengasuh (Admin RUTH Only)"
                        className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Total Jam Mengasuh Bayi Box (Automatic from Schedule) */}
              <div className="mt-4 p-3 bg-purple-50/70 rounded-xl border border-purple-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-[#3E0F8D] flex items-center space-x-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#3E0F8D]" />
                    <span>Total Jam Mengasuh Bayi:</span>
                  </span>
                  <span className="text-sm font-black text-[#3E0F8D] bg-white px-2.5 py-0.5 rounded-lg border border-purple-200 shadow-2xs font-mono">
                    {hrsSummary.scheduledHours} Jam
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-gray-600 pt-1 border-t border-purple-200/60">
                  <span>
                    Otomatis Jadwal: <strong className="text-[#3E0F8D]">{hrsSummary.scheduledHours} Jam</strong> ({hrsSummary.shiftsCount} Shift)
                  </span>
                </div>

                {hrsSummary.babiesCared.length > 0 && (
                  <div className="flex items-center space-x-1 text-[10px] text-gray-500 pt-0.5">
                    <Baby className="w-3 h-3 text-[#9564DD] shrink-0" />
                    <span className="truncate">
                      Bayi diasuh: {hrsSummary.babiesCared.map((b) => maskPHI(b, isMaskedPHI)).join(', ')}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-3 space-y-2 text-xs text-gray-600 border-t border-gray-100 pt-3">
                <div className="flex items-center space-x-2">
                  <Mail className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="text-gray-900 truncate">{maskEmail(p.email, isMaskedPHI)}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <Phone className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span className="text-gray-900">{maskPhone(p.no_wa, isMaskedPHI)}</span>
                </div>
              </div>
            </div>

            {/* Card Footer */}
            <div className="mt-4 pt-2 border-t border-gray-100 flex items-center justify-between text-[11px]">
              <span className="text-gray-400 text-[10px]">ID: {p.id}</span>
              <span className="text-[10px] text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full font-semibold">Aktif Terdaftar</span>
            </div>
          </div>
          );
        })}
      </div>

      {filteredData.length === 0 && (
        <div className="bg-white rounded-2xl p-12 text-center border border-gray-200">
          <AlertCircle className="w-12 h-12 text-gray-400 mx-auto mb-3" />
          <p className="text-base font-bold text-gray-700">Tidak ada pengasuh yang cocok</p>
        </div>
      )}

      {/* Modal Input / Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-6 py-4 bg-[#3E0F8D] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2">
                <Users className="w-5 h-5 text-[#E4DA72]" />
                <h3 className="font-bold text-base">
                  {editingItem ? 'Edit Data Pengasuh' : 'Masukan Data Pengasuh'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-purple-200 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Nama Pengasuh *</label>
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
                  <label className="block text-xs font-bold text-gray-700 mb-1">Tipe Pengasuh *</label>
                  <select
                    value={formData.tipe}
                    onChange={(e) => setFormData({ ...formData, tipe: e.target.value as any })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  >
                    <option value="Tetap">Tetap</option>
                    <option value="Volunteer">Volunteer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Status Keaktifan *</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-[#9564DD] focus:outline-none"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Cuti">Cuti</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-gray-300 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#3E0F8D] hover:bg-[#28095E] text-white rounded-xl text-sm font-semibold shadow-sm transition-all cursor-pointer"
                >
                  {editingItem ? 'Simpan Perubahan' : 'Input ke Database RUTH'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive Warning Box Modal */}
      {archiveTarget && (
        <ArchiveConfirmModal
          isOpen={true}
          title="Arsipkan Data Pengasuh"
          itemName={archiveTarget.nama}
          module="RUTH"
          category="Data Pengasuh"
          onClose={() => setArchiveTarget(null)}
          onConfirm={async (reason) => {
            await onDelete(archiveTarget.id, reason);
            setArchiveTarget(null);
          }}
        />
      )}

      {/* Delete Permanent Confirmation Modal (Admin Only) */}
      {deleteTarget && (
        <DeleteConfirmModal
          isOpen={true}
          title="Hapus Permanen Data Pengasuh"
          itemName={deleteTarget.nama}
          module="RUTH"
          category="Data Pengasuh"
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
