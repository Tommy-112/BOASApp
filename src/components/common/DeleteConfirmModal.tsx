import React, { useState } from 'react';
import { Trash2, AlertTriangle, X } from 'lucide-react';

interface DeleteConfirmModalProps {
  isOpen: boolean;
  title: string;
  itemName: string;
  module?: 'BOAS' | 'RUTH';
  category?: string;
  onClose: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
  isLoading?: boolean;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  isOpen,
  title,
  itemName,
  module = 'BOAS',
  category: _category,
  onClose,
  onConfirm,
  isLoading = false,
}) => {
  const [reason, setReason] = useState('');

  if (!isOpen) return null;

  const handleConfirm = async () => {
    await onConfirm(reason.trim() || `Dihapus permanen oleh Admin ${module}`);
    setReason('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      id="delete-confirm-modal-backdrop"
    >
      <div
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-100 animate-in zoom-in-95 duration-200"
        id="delete-confirm-modal-box"
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center border border-rose-200/70 shrink-0">
              <Trash2 className="w-4 h-4 text-rose-700" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900 leading-tight">
                {title || 'Hapus Permanen Data'}
              </h3>
              <span className="text-[10px] font-medium text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200/60">
                Admin {module} Only
              </span>
            </div>
          </div>
          <button
            id="btn-close-delete-modal"
            onClick={onClose}
            disabled={isLoading}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="py-4 space-y-3">
          <p className="text-sm text-slate-700">
            Apakah Anda yakin ingin <strong className="text-rose-700 font-semibold">menghapus permanen</strong>{' '}
            <span className="font-semibold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
              {itemName}
            </span>
            ?
          </p>

          <div className="p-3 bg-rose-50/70 rounded-xl border border-rose-200/70 flex items-start space-x-2 text-xs text-rose-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <p className="leading-relaxed">
              <strong>Peringatan Penting:</strong> Tindakan ini akan menghapus data secara permanen langsung dari basis data dan <strong>TIDAK</strong> akan disimpan di tab Arsip {module}. Data yang telah dihapus tidak dapat dipulihkan.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Alasan Penghapusan Permanen (Opsional):
            </label>
            <input
              id="delete-permanent-reason-input"
              type="text"
              placeholder="Contoh: Kesalahan input / Permintaan hapus data..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 outline-none text-slate-800 placeholder-slate-400"
              disabled={isLoading}
            />
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
          <button
            id="btn-cancel-delete"
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            id="btn-confirm-permanent-delete"
            type="button"
            onClick={handleConfirm}
            disabled={isLoading}
            className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition-colors flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>{isLoading ? 'Menghapus...' : 'Hapus Permanen'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
