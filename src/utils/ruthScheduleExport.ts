import jsPDF from 'jspdf';
import { JadwalPengasuh } from '../types';
import { formatDate, maskPHI } from './formatters';
import { drawOfficialLetterhead, loadHeaderImage } from './pdfHeader';
import { calculateShiftDurationHours } from './shiftCoverage';

export interface RuthWeeklyScheduleExportOptions {
  shifts: JadwalPengasuh[];
  weekStartStr: string;
  weekEndStr: string;
  downloadedBy?: string;
  downloadedRole?: string;
  isMaskedPHI?: boolean;
  retentionNote?: string;
}

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function getDayNameID(dateStr?: string): string {
  if (!dateStr) return '-';
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '-';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? '-' : DAY_NAMES_ID[d.getDay()];
}

function getSortedShifts(shifts: JadwalPengasuh[]): JadwalPengasuh[] {
  return [...(shifts || [])].sort((a, b) => {
    const dateCmp = String(a.tanggal || '').localeCompare(String(b.tanggal || ''));
    if (dateCmp !== 0) return dateCmp;
    const tA = a.shift_jam_manual || a.jam_shift || a.shift || '';
    const tB = b.shift_jam_manual || b.jam_shift || b.shift || '';
    return tA.localeCompare(tB);
  });
}

export async function exportRuthWeeklyScheduleToPdf({
  shifts,
  weekStartStr,
  weekEndStr,
  downloadedBy = 'Admin RUTH',
  downloadedRole = 'admin',
  isMaskedPHI = false,
  retentionNote,
}: RuthWeeklyScheduleExportOptions): Promise<void> {
  const headerImg = await loadHeaderImage('RUTH');

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210 mm
  const margin = 14;
  const contentWidth = pageWidth - margin * 2; // 269 mm

  const sortedShifts = getSortedShifts(shifts);
  const periodLabel = `${formatDate(weekStartStr)} s/d ${formatDate(weekEndStr)}`;

  let currentY = 8;

  const drawHeader = (isFirstPage: boolean) => {
    if (isFirstPage) {
      currentY = drawOfficialLetterhead(doc, headerImg, {
        module: 'RUTH',
        margin,
        contentWidth,
        startY: currentY,
        maxHeight: 46,
      });
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(62, 15, 141);
      doc.text('YAYASAN RUMAH TUMBUH HARAPAN BANDUNG • JADWAL SHIFT PENGASUH', margin, currentY + 3);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(120, 120, 120);
      doc.text(`Periode: ${periodLabel}`, pageWidth - margin, currentY + 3, { align: 'right' });

      doc.setDrawColor(220, 220, 220);
      doc.setLineWidth(0.3);
      doc.line(margin, currentY + 5, pageWidth - margin, currentY + 5);

      currentY += 9;
    }
  };

  drawHeader(true);

  // Title & Metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(62, 15, 141);
  doc.text('LAPORAN JADWAL SHIFT PENGASUH MINGGUAN (RUTH)', margin, currentY + 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(110, 110, 110);
  doc.text(`PERIODE MINGGUAN: ${periodLabel.toUpperCase()}`, margin, currentY + 7);

  if (retentionNote) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(180, 83, 9);
    doc.text(retentionNote, margin, currentY + 11.5);
  }

  const now = new Date();
  const printDateStr =
    now.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB';

  const uniqueCaregivers = new Set(
    sortedShifts.map((s) => (s.nama_pengasuh || s.pengasuh || '').trim()).filter(Boolean)
  ).size;

  doc.setFillColor(247, 245, 253);
  doc.roundedRect(pageWidth - margin - 104, currentY - 2, 104, 15, 1.5, 1.5, 'F');
  doc.setDrawColor(220, 215, 240);
  doc.setLineWidth(0.2);
  doc.roundedRect(pageWidth - margin - 104, currentY - 2, 104, 15, 1.5, 1.5, 'S');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(80, 80, 80);
  doc.text(`Tanggal Unduh : ${printDateStr}`, pageWidth - margin - 100, currentY + 2.5);
  doc.text(`Diunduh Oleh   : ${downloadedBy} (${downloadedRole})`, pageWidth - margin - 100, currentY + 6.5);
  doc.text(`Ringkasan      : ${sortedShifts.length} Jadwal Shift • ${uniqueCaregivers} Pengasuh`, pageWidth - margin - 100, currentY + 10.5);

  currentY += 17;

  // Table Columns (Total width = 269mm)
  const cols = [
    { header: 'No', width: 10 },
    { header: 'Hari & Tanggal', width: 38 },
    { header: 'Nama Pengasuh', width: 46 },
    { header: 'Jam Shift & Durasi', width: 36 },
    { header: 'Status', width: 24 },
    { header: 'Bayi Asuhan (Maks. 3)', width: 65 },
    { header: 'Catatan', width: 50 },
  ];

  const drawTableHeader = () => {
    doc.setFillColor(62, 15, 141);
    doc.rect(margin, currentY, contentWidth, 7, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);

    let x = margin;
    cols.forEach((col) => {
      doc.text(col.header, x + 2, currentY + 4.8);
      x += col.width;
    });

    currentY += 7;
  };

  drawTableHeader();

  if (sortedShifts.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(140, 140, 140);
    doc.text('Tidak ada jadwal shift tercatat pada periode minggu ini.', pageWidth / 2, currentY + 10, {
      align: 'center',
    });
  } else {
    sortedShifts.forEach((shift, index) => {
      const isEven = index % 2 === 0;
      const rowBg = isEven ? [255, 255, 255] : [249, 250, 252];

      const dateText = `${getDayNameID(shift.tanggal)},\n${formatDate(shift.tanggal)}`;
      const caregiverName = maskPHI(shift.nama_pengasuh || shift.pengasuh || '-', isMaskedPHI);
      const caregiverText = shift.tipe_pengasuh ? `${caregiverName}\n(${shift.tipe_pengasuh})` : caregiverName;

      const shiftRange = shift.shift_jam_manual || shift.jam_shift || shift.shift || '00:00 - 09:00';
      const hrs = calculateShiftDurationHours(shiftRange, shift.durasi_jam);
      const shiftText = `${shiftRange}\n(${hrs} Jam)`;

      const statusText = shift.status || 'Hadir';
      const babies = [shift.bayi_1, shift.bayi_2, shift.bayi_3]
        .filter((b): b is string => Boolean(b && b.trim()))
        .map((b, i) => `${i + 1}. ${maskPHI(b.trim(), isMaskedPHI)}`);
      const babiesText = babies.length > 0 ? babies.join(', ') : '-';
      const noteText = maskPHI(shift.catatan && shift.catatan.trim() ? shift.catatan.trim() : '-', isMaskedPHI);

      const dateLines = doc.splitTextToSize(dateText, cols[1].width - 4);
      const caregiverLines = doc.splitTextToSize(caregiverText, cols[2].width - 4);
      const shiftLines = doc.splitTextToSize(shiftText, cols[3].width - 4);
      const statusLines = doc.splitTextToSize(statusText, cols[4].width - 4);
      const babiesLines = doc.splitTextToSize(babiesText, cols[5].width - 4);
      const noteLines = doc.splitTextToSize(noteText, cols[6].width - 4);

      const maxLines = Math.max(
        dateLines.length,
        caregiverLines.length,
        shiftLines.length,
        statusLines.length,
        babiesLines.length,
        noteLines.length,
        1
      );
      const rowHeight = Math.max(8, maxLines * 3.8 + 4);

      if (currentY + rowHeight > pageHeight - 16) {
        doc.addPage();
        currentY = 12;
        drawHeader(false);
        drawTableHeader();
      }

      doc.setFillColor(rowBg[0], rowBg[1], rowBg[2]);
      doc.rect(margin, currentY, contentWidth, rowHeight, 'F');

      doc.setDrawColor(232, 234, 240);
      doc.setLineWidth(0.2);
      doc.line(margin, currentY + rowHeight, margin + contentWidth, currentY + rowHeight);

      let x = margin;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(60, 60, 60);
      doc.text(String(index + 1), x + 2, currentY + 4.8);
      x += cols[0].width;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 30, 30);
      doc.text(dateLines, x + 2, currentY + 4.8);
      x += cols[1].width;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(62, 15, 141);
      doc.text(caregiverLines, x + 2, currentY + 4.8);
      x += cols[2].width;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(40, 40, 40);
      doc.text(shiftLines, x + 2, currentY + 4.8);
      x += cols[3].width;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(40, 40, 40);
      doc.text(statusLines, x + 2, currentY + 4.8);
      x += cols[4].width;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(40, 40, 40);
      doc.text(babiesLines, x + 2, currentY + 4.8);
      x += cols[5].width;

      doc.setTextColor(80, 80, 80);
      doc.text(noteLines, x + 2, currentY + 4.8);

      currentY += rowHeight;
    });
  }

  // Page footer numbering
  const pageCount = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(140, 140, 140);
    doc.text(
      `Halaman ${i} dari ${pageCount} • Arsip Jadwal Shift RUTH (${periodLabel}) • Sistem Auto-Hapus 1 Bulan`,
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' }
    );
  }

  doc.save(`jadwal-shift-ruth-${weekStartStr}_sd_${weekEndStr}.pdf`);
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportRuthWeeklyScheduleToCsv({
  shifts,
  weekStartStr,
  weekEndStr,
  isMaskedPHI = false,
}: Pick<RuthWeeklyScheduleExportOptions, 'shifts' | 'weekStartStr' | 'weekEndStr' | 'isMaskedPHI'>): void {
  const sortedShifts = getSortedShifts(shifts);
  const headers = [
    'Tanggal',
    'Hari',
    'Nama Pengasuh',
    'Tipe Pengasuh',
    'Jam Shift',
    'Durasi (Jam)',
    'Status',
    'Bayi 1',
    'Bayi 2',
    'Bayi 3',
    'Catatan',
  ];

  const rows = sortedShifts.map((s) => {
    const shiftRange = s.shift_jam_manual || s.jam_shift || s.shift || '00:00 - 09:00';
    const hrs = calculateShiftDurationHours(shiftRange, s.durasi_jam);
    return [
      s.tanggal || '',
      getDayNameID(s.tanggal),
      maskPHI(s.nama_pengasuh || s.pengasuh || '', isMaskedPHI),
      s.tipe_pengasuh || 'Tetap',
      shiftRange,
      hrs,
      s.status || 'Hadir',
      s.bayi_1 ? maskPHI(s.bayi_1, isMaskedPHI) : '',
      s.bayi_2 ? maskPHI(s.bayi_2, isMaskedPHI) : '',
      s.bayi_3 ? maskPHI(s.bayi_3, isMaskedPHI) : '',
      maskPHI(s.catatan && s.catatan.trim() ? s.catatan.trim() : '-', isMaskedPHI),
    ].map(escapeCsvCell);
  });

  const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `jadwal-shift-ruth-${weekStartStr}_sd_${weekEndStr}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
