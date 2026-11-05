import React, { useState, useEffect, useMemo } from 'react';
import {
  MessageCircle,
  X,
  Copy,
  Check,
  User,
  Phone,
  Calendar,
  Search,
  ArrowLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Users
} from 'lucide-react';
import { DataPengasuh, JadwalPengasuh } from '../../types';

interface KirimJadwalWAModalProps {
  isOpen: boolean;
  onClose: () => void;
  dataPengasuh: DataPengasuh[];
  jadwalPengasuh: JadwalPengasuh[];
  weekDays: Date[];
  weekLabel?: string;
}

// Clean helper to prevent doubled shift label and duplicate time strings
export const formatCleanShift = (rawShift?: string, rawTime?: string): string => {
  const combined = `${rawShift || ''} ${rawTime || ''}`.trim();
  if (!combined) {
    return 'Shift Jaga (07:00 - 15:00)';
  }

  // 1. Extract first time range like "15:00 - 23:00" or "07:00-15:00"
  const timePattern = /\d{1,2}[:.]\d{2}\s*[-–—]\s*\d{1,2}[:.]\d{2}/;
  const timeMatch = combined.match(timePattern);
  const timeRange = timeMatch ? timeMatch[0].trim().replace(/\s*[-–—]\s*/, ' - ') : '';

  // 2. Remove all occurrences of time ranges and parentheses
  const stripped = combined
    .replace(new RegExp(timePattern.source, 'g'), ' ')
    .replace(/[()]/g, ' ')
    .trim();

  // 3. Deduplicate words case-insensitively (e.g. "Siang Siang" -> "Siang")
  const words = stripped.split(/\s+/).filter(Boolean);
  const uniqueWords: string[] = [];
  words.forEach((w) => {
    if (!uniqueWords.some((existing) => existing.toLowerCase() === w.toLowerCase())) {
      uniqueWords.push(w);
    }
  });

  const shiftName = uniqueWords.join(' ').trim();

  if (shiftName && timeRange) {
    return `${shiftName} (${timeRange})`;
  }
  if (shiftName) {
    return shiftName;
  }
  if (timeRange) {
    return timeRange;
  }
  return 'Shift Jaga';
};

export const KirimJadwalWAModal: React.FC<KirimJadwalWAModalProps> = ({
  isOpen,
  onClose,
  dataPengasuh,
  jadwalPengasuh,
  weekDays,
  weekLabel,
}) => {
  // Navigation tabs: 'list' (choose pengasuh first) | 'send' (preview & send WA message)
  const [currentTab, setCurrentTab] = useState<'list' | 'send'>('list');
  const [selectedPengasuhId, setSelectedPengasuhId] = useState<string>('');
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [messageText, setMessageText] = useState<string>('');
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterShiftOnly, setFilterShiftOnly] = useState<boolean>(false);

  const dayNames = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

  // Helper to format Date to YYYY-MM-DD
  const formatDateISO = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // Helper format human date
  const formatHumanDate = (d: Date) => {
    return d.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  // Reset to list view and clear search whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setCurrentTab('list');
      setSearchQuery('');
      setFilterShiftOnly(false);
      setIsCopied(false);
    }
  }, [isOpen]);

  const weekDateStrings = useMemo(() => {
    return weekDays.map((d) => formatDateISO(d));
  }, [weekDays]);

  // Compute shift count for each caregiver this week
  const caregiverShiftStats = useMemo(() => {
    const statsMap = new Map<string, number>();
    dataPengasuh.forEach((p) => {
      const pName = p.nama.trim().toLowerCase();
      const shifts = jadwalPengasuh.filter((j) => {
        const matchName = (j.nama_pengasuh || j.pengasuh || '').trim().toLowerCase() === pName;
        return matchName && weekDateStrings.includes(j.tanggal);
      });
      statsMap.set(p.id, shifts.length);
    });
    return statsMap;
  }, [dataPengasuh, jadwalPengasuh, weekDateStrings]);

  // Filtered list of pengasuh for the list view
  const filteredPengasuh = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dataPengasuh.filter((p) => {
      const matchQuery =
        !q ||
        p.nama.toLowerCase().includes(q) ||
        (p.no_wa && p.no_wa.includes(q)) ||
        (p.tipe && p.tipe.toLowerCase().includes(q));

      if (!matchQuery) return false;

      if (filterShiftOnly) {
        const shifts = caregiverShiftStats.get(p.id) || 0;
        return shifts > 0;
      }

      return true;
    });
  }, [dataPengasuh, searchQuery, filterShiftOnly, caregiverShiftStats]);

  // Generate WhatsApp message draft for the selected pengasuh
  const generateMessageDraft = (pengasuh: DataPengasuh) => {
    const pName = pengasuh.nama.trim().toLowerCase();
    const caregiverShifts = jadwalPengasuh.filter((j) => {
      const matchName = (j.nama_pengasuh || j.pengasuh || '').trim().toLowerCase() === pName;
      return matchName && weekDateStrings.includes(j.tanggal);
    });

    const startDateStr = weekDays[0] ? formatHumanDate(weekDays[0]) : '';
    const endDateStr = weekDays[6] ? formatHumanDate(weekDays[6]) : '';
    const periodText = weekLabel || `${startDateStr} s/d ${endDateStr}`;

    let totalShifts = 0;
    const lines: string[] = [];

    weekDays.forEach((dayDate) => {
      const dateIso = formatDateISO(dayDate);
      const dayName = dayNames[(dayDate.getDay() + 6) % 7];
      const humanDate = dayDate.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
      const shiftsOnDay = caregiverShifts.filter((s) => s.tanggal === dateIso);

      if (shiftsOnDay.length > 0) {
        shiftsOnDay.forEach((shift) => {
          totalShifts++;

          // Format clean shift label without duplicating hours or shift name
          const formattedShiftLabel = formatCleanShift(
            shift.shift,
            shift.jam_shift || shift.shift_jam_manual
          );

          let shiftLine = `*${dayName}, ${humanDate}*: ${formattedShiftLabel}`;

          // Bayi yang diasuh (remove duplicates)
          const babiesList = Array.from(new Set([shift.bayi_1, shift.bayi_2, shift.bayi_3].filter(Boolean))) as string[];
          const babiesText = babiesList.length > 0 ? babiesList.join(', ') : '-';
          shiftLine += `\n   - Bayi: ${babiesText}`;

          // Catatan - default '-' bila tidak ada atau tidak diperlukan (tanpa emoji)
          const noteText =
            shift.catatan && shift.catatan.trim() && shift.catatan.trim() !== '-'
              ? shift.catatan.trim()
              : '-';
          shiftLine += `\n   - Catatan: ${noteText}`;

          lines.push(shiftLine);
        });
      } else {
        lines.push(`*${dayName}, ${humanDate}*: Libur / Off`);
      }
    });

    const breakdownText = lines.join('\n\n');

    return (
      `Halo Kak *${pengasuh.nama}*,\n\n` +
      `Berikut adalah rundown jadwal shift pengasuhan Anda di *Yayasan RUTH* untuk minggu ini:\n\n` +
      `*Periode:* ${periodText}\n\n` +
      `*Rincian Jadwal:*\n\n` +
      `${breakdownText}\n\n` +
      `*Total Shift:* ${totalShifts} hari dinas\n\n` +
      `Mohon konfirmasi jika ada penyesuaian, izin, atau pergantian shift kepada koordinator. Terima kasih atas dedikasi dan kasihnya dalam merawat adik-adik bayi.\n\n` +
      `---\n` +
      `_Pesan ini dibuat secara otomatis oleh Sistem Operasional Yayasan RUTH._`
    );
  };

  // When user clicks a pengasuh card from the list view
  const handleSelectPengasuh = (pengasuh: DataPengasuh) => {
    setSelectedPengasuhId(pengasuh.id);
    setPhoneNumber(pengasuh.no_wa || '');
    const draft = generateMessageDraft(pengasuh);
    setMessageText(draft);
    setCurrentTab('send');
  };

  if (!isOpen) return null;

  const currentPengasuh = dataPengasuh.find((p) => p.id === selectedPengasuhId);

  // Sanitize phone number for wa.me format
  const sanitizePhoneForWhatsApp = (raw: string) => {
    let cleaned = raw.replace(/[^0-9]/g, '');
    if (cleaned.startsWith('0')) {
      cleaned = '62' + cleaned.substring(1);
    }
    return cleaned;
  };

  const handleOpenWhatsApp = () => {
    const cleanPhone = sanitizePhoneForWhatsApp(phoneNumber);
    const encodedText = encodeURIComponent(messageText);

    if (cleanPhone) {
      window.open(`https://wa.me/${cleanPhone}?text=${encodedText}`, '_blank');
    } else {
      window.open(`https://wa.me/?text=${encodedText}`, '_blank');
    }
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
    } catch {
      // Fallback copy using textarea selection
      const textArea = document.createElement('textarea');
      textArea.value = messageText;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-gray-100 flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-600 via-teal-700 to-emerald-800 text-white px-6 py-4 flex items-center justify-between shrink-0 shadow-sm">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-inner">
              <MessageCircle className="w-5 h-5 text-emerald-100" />
            </div>
            <div>
              <h2 className="text-base font-black tracking-tight text-white flex items-center space-x-2">
                <span>Kirim Rundown Jadwal via WhatsApp</span>
                <span className="text-[10px] bg-emerald-500/50 text-white uppercase px-2 py-0.5 rounded-full font-bold">
                  RUTH Caregiver
                </span>
              </h2>
              <p className="text-xs text-emerald-100/90 font-medium mt-0.5">
                {weekLabel ? `Periode: ${weekLabel}` : 'Jadwal Mingguan Pengasuhan Bayi'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            title="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Indicator Sub-header */}
        <div className="bg-gray-50 border-b border-gray-200 px-6 py-2.5 flex items-center justify-between text-xs shrink-0">
          <div className="flex items-center space-x-2">
            <span
              className={`px-2.5 py-1 rounded-lg font-bold transition-all ${
                currentTab === 'list'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'bg-gray-200 text-gray-600 hover:bg-gray-300 cursor-pointer'
              }`}
              onClick={() => setCurrentTab('list')}
            >
              1. Pilih Pengasuh
            </span>
            <span className="text-gray-400">/</span>
            <span
              className={`px-2.5 py-1 rounded-lg font-bold transition-all ${
                currentTab === 'send'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : selectedPengasuhId
                  ? 'bg-gray-200 text-gray-600 hover:bg-gray-300 cursor-pointer'
                  : 'text-gray-400 cursor-not-allowed'
              }`}
              onClick={() => {
                if (selectedPengasuhId) setCurrentTab('send');
              }}
            >
              2. Review & Kirim Pesan
            </span>
          </div>

          {currentTab === 'send' && (
            <button
              type="button"
              onClick={() => setCurrentTab('list')}
              className="text-emerald-700 hover:text-emerald-900 font-bold flex items-center space-x-1 hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Ganti Pengasuh</span>
            </button>
          )}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* TAB 1: LIST VIEW OF ALL CAREGIVERS */}
          {currentTab === 'list' && (
            <div className="space-y-4">
              {/* Search & Filter Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama pengasuh atau nomor WA..."
                    className="w-full text-xs py-2 pl-9 pr-3 bg-gray-50 border border-gray-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-2 text-gray-400 hover:text-gray-600 text-xs"
                    >
                      &times;
                    </button>
                  )}
                </div>

                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setFilterShiftOnly(!filterShiftOnly)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      filterShiftOnly
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {filterShiftOnly ? '✨ Hanya yang Ada Shift' : 'Semua Pengasuh'}
                  </button>
                </div>
              </div>

              {/* Caregivers List */}
              {filteredPengasuh.length === 0 ? (
                <div className="p-8 text-center bg-gray-50 rounded-2xl border border-gray-100">
                  <Users className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                  <p className="text-xs font-bold text-gray-700">Tidak ada data pengasuh yang cocok</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    Coba ganti kata kunci pencarian atau matikan filter.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5">
                  {filteredPengasuh.map((pengasuh) => {
                    const shiftsCount = caregiverShiftStats.get(pengasuh.id) || 0;
                    const isSelected = selectedPengasuhId === pengasuh.id;

                    return (
                      <div
                        key={pengasuh.id}
                        onClick={() => handleSelectPengasuh(pengasuh)}
                        className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 group ${
                          isSelected
                            ? 'bg-emerald-50/70 border-emerald-300 shadow-2xs ring-1 ring-emerald-400'
                            : 'bg-white border-gray-200 hover:border-emerald-300 hover:bg-emerald-50/30 shadow-2xs'
                        }`}
                      >
                        <div className="flex items-center space-x-3 min-w-0">
                          {/* Avatar Initials Badge */}
                          <div className="w-10 h-10 rounded-xl bg-purple-100 text-[#3E0F8D] font-extrabold flex items-center justify-center shrink-0 border border-purple-200">
                            {pengasuh.nama.substring(0, 2).toUpperCase()}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center space-x-2">
                              <h3 className="text-xs font-bold text-gray-900 group-hover:text-emerald-900 truncate">
                                {pengasuh.nama}
                              </h3>
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
                                  pengasuh.status === 'Aktif'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-gray-100 text-gray-600 border-gray-200'
                                }`}
                              >
                                {pengasuh.status || 'Aktif'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[11px] text-gray-500">
                              <span className="flex items-center space-x-1">
                                <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
                                <span>{pengasuh.no_wa || 'Belum ada nomor WA'}</span>
                              </span>
                              <span>•</span>
                              <span>Tipe: {pengasuh.tipe || 'Tetap'}</span>
                            </div>
                          </div>
                        </div>

                        {/* Right Actions: Shift badge & choose button */}
                        <div className="flex items-center space-x-2.5 shrink-0">
                          <span
                            className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                              shiftsCount > 0
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : 'bg-gray-100 text-gray-500 border-gray-200'
                            }`}
                          >
                            {shiftsCount > 0 ? `${shiftsCount} Shift Minggu Ini` : 'Libur Minggu Ini'}
                          </span>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectPengasuh(pengasuh);
                            }}
                            className="px-3 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs flex items-center space-x-1 cursor-pointer transition-colors"
                          >
                            <span>Pilih</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SEND MESSAGE TAB FOR SELECTED CAREGIVER */}
          {currentTab === 'send' && currentPengasuh && (
            <div className="space-y-4">
              {/* Recipient Profile Card */}
              <div className="bg-emerald-50/60 p-4 rounded-xl border border-emerald-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white font-extrabold flex items-center justify-center shrink-0">
                    {currentPengasuh.nama.substring(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-gray-900">{currentPengasuh.nama}</h3>
                    <p className="text-[11px] text-gray-500">
                      Tipe: {currentPengasuh.tipe || 'Tetap'} • Status: {currentPengasuh.status || 'Aktif'}
                    </p>
                  </div>
                </div>

                {/* Editable WhatsApp Phone Number */}
                <div className="w-full sm:w-64">
                  <label className="block text-[11px] font-bold text-gray-700 mb-1 flex items-center space-x-1">
                    <Phone className="w-3 h-3 text-emerald-600" />
                    <span>Nomor WhatsApp Tujuan:</span>
                  </label>
                  <input
                    type="text"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="Contoh: 08123456789 atau 628123..."
                    className="w-full text-xs font-mono py-1.5 px-2.5 bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                  />
                </div>
              </div>

              {/* Rundown Textarea Preview */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-gray-700 flex items-center space-x-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Draf Pesan WhatsApp (Dapat Diedit Sebelum Dikirim)</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 flex items-center space-x-1 hover:underline cursor-pointer"
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{isCopied ? 'Tersalin ke Clipboard!' : 'Salin Teks'}</span>
                  </button>
                </div>

                <textarea
                  rows={12}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  className="w-full text-xs font-mono p-3.5 bg-gray-50 border border-gray-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 text-gray-800 leading-relaxed shadow-inner"
                  placeholder="Membuat draf rundown jadwal mingguan..."
                />
              </div>

              {/* Notice Info */}
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200/80 text-[11px] text-amber-800 flex items-start space-x-2">
                <span className="text-amber-500 font-bold shrink-0">💡</span>
                <p>
                  Anda dapat menyunting teks rundown di atas secara bebas sebelum mengirim. Klik tombol{' '}
                  <span className="font-bold">Buka WhatsApp</span> untuk otomatis membuka aplikasi WhatsApp dengan draf
                  pesan ini terisi.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="bg-gray-50 border-t border-gray-200 px-6 py-3.5 flex items-center justify-between shrink-0">
          {currentTab === 'list' ? (
            <>
              <p className="text-[11px] text-gray-500">
                Pilih salah satu nama pengasuh untuk menghasilkan draf pesan WhatsApp.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-gray-700 bg-white border border-gray-300 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer shadow-2xs"
              >
                Tutup
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setCurrentTab('list')}
                className="px-3.5 py-2 text-xs font-bold text-gray-700 bg-white border border-gray-300 hover:bg-gray-100 rounded-xl transition-colors flex items-center space-x-1.5 cursor-pointer shadow-2xs"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-gray-500" />
                <span>Pilih Pengasuh Lain</span>
              </button>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="px-3.5 py-2 text-xs font-bold text-gray-700 bg-white border border-gray-300 hover:bg-gray-100 rounded-xl transition-colors flex items-center space-x-1.5 cursor-pointer shadow-2xs"
                >
                  {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-gray-500" />}
                  <span>{isCopied ? 'Tersalin' : 'Salin Pesan'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenWhatsApp}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors shadow-xs flex items-center space-x-2 cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Buka WhatsApp</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
