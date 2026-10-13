import React, { useState } from 'react';
import { FolderArchive, AlertCircle, X, Check } from 'lucide-react';

interface ArchiveConfirmModalProps {
  isOpen: boolean;
  title: string;
  itemName: string;
  module?: 'BOAS' | 'RUTH';
  category?: string;
  onClose: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
  isLoading?: boolean;
}

export const ArchiveConfirmModal: React.FC<ArchiveConfirmModalProps> = ({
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
    await onConfirm(reason.trim() || `Diarsipkan ke Arsip ${module}`);
    setReason('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      id="archive-confirm-modal-backdrop"
    >
      <div
        className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-100 animate-in zoom-in-95 duration-200"
        id="archive-confirm-modal-box"
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-gray-100">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center border border-amber-200 shrink-0">
              <FolderArchive className="w-5 h-5 text-amber-700" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-gray-900 leading-tight">
                {title || 'Arsipkan Data'}
              </h3>
              <span className="text-[11px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                Modul {module}
              </span>
            </div>
          </div>
          <button
            id="btn-close-archive-modal"
            onClick={onClose}
            disabled={isLoading}
            className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="py-4 space-y-3">
          <p className="text-sm text-gray-700">
            Apakah Anda yakin ingin mengarsipkan{' '}
            <span className="font-bold text-gray-900 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
              {itemName}
            </span>
            ?
          </p>

          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 flex items-start space-x-2 text-xs text-amber-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <p>
              Data ini akan dipindahkan ke tab{' '}
              <span className="font-bold">Arsip {module}</span>. Data tidak
              dihapus permanen dan dapat dipulihkan kembali ke daftar aktif kapan
              saja.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Alasan Pengarsipan (Opsional):
            </label>
            <input
              id="archive-reason-input"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded-xl border border-gray-300 focus:ring-2 focus:ring-[#9564DD] focus:border-transparent outline-none"
              disabled={isLoading}
            />
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end space-x-2 pt-3 border-t border-gray-100">
          <button
            id="btn-cancel-archive"
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            id="btn-confirm-archive"
            type="button"
            onClick={handleConfirm}
            disabled={isLoading}
            className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            {isLoading ? (
              <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            <span>Ya, Arsipkan Data</span>
          </button>
        </div>
      </div>
    </div>
  );
};
