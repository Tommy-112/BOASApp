import jsPDF from 'jspdf';
import { ArchivedItem, AppMode } from '../types';

export interface ArchivePdfExportOptions {
  items: ArchivedItem[];
  module: AppMode;
  periodLabel: string;
  downloadedBy?: string;
  downloadedRole?: string;
}

export function exportArchivedItemsToPdf({
  items,
  module,
  periodLabel,
  downloadedBy = 'Administrator',
  downloadedRole = 'Head Admin',
}: ArchivePdfExportOptions): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210 mm
  const margin = 14;
  const contentWidth = pageWidth - margin * 2; // 269 mm

  const sortedItems = [...items].sort(
    (a, b) => new Date(b.archived_at || 0).getTime() - new Date(a.archived_at || 0).getTime()
  );

  let currentY = margin;

  const drawEmptyKopSuratArea = (isFirstPage: boolean) => {
    if (isFirstPage) {
      const kopHeight = 28;
      doc.setDrawColor(210, 215, 225);
      doc.setLineDashPattern([2, 2], 0);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, currentY, contentWidth, kopHeight, 2, 2, 'S');

      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(160, 165, 180);
      doc.text(
        '[ AREA KOP SURAT RESMI YAYASAN • DIKOSONGKAN UNTUK SURAT RESMI / PRE-PRINTED LETTERHEAD ]',
        pageWidth / 2,
        currentY + kopHeight / 2 + 2.5,
        { align: 'center' }
      );

      doc.setLineDashPattern([], 0);
      currentY += kopHeight + 4;

      doc.setDrawColor(62, 15, 141);
      doc.setLineWidth(0.8);
      doc.line(margin, currentY, pageWidth - margin, currentY);

      doc.setDrawColor(195, 154, 38);
      doc.setLineWidth(0.3);
      doc.line(margin, currentY + 1.2, pageWidth - margin, currentY + 1.2);

      currentY += 6;
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(62, 15, 141);
      doc.text(`SISTEM INFORMASI TERPADU BOAS & RUTH • ARSIP AUDIT ${module}`, margin, currentY + 3);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(120, 120, 120);
      doc.text(`Periode: ${periodLabel}`, pageWidth - margin, currentY + 3, { align: 'right' });

      doc.setDrawColor(220, 220, 220);
      doc.setLineWidth(0.3);
      doc.line(margin, currentY + 5, pageWidth - margin, currentY + 5);

      currentY += 9;
    }
  };

  drawEmptyKopSuratArea(true);

  // Title & Metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(62, 15, 141);
  doc.text(`LAPORAN AUDIT & INVENTARISASI ARSIP BERKAS ${module}`, margin, currentY + 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(120, 120, 120);
  doc.text(`PERIODE ARSIP: ${periodLabel.toUpperCase()}`, margin, currentY + 7);

  const now = new Date();
  const printDateStr =
    now.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB';

  doc.setFillColor(247, 245, 253);
  doc.roundedRect(pageWidth - margin - 100, currentY - 2, 100, 14, 1.5, 1.5, 'F');
  doc.setDrawColor(220, 215, 240);
  doc.setLineWidth(0.2);
  doc.roundedRect(pageWidth - margin - 100, currentY - 2, 100, 14, 1.5, 1.5, 'S');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(80, 80, 80);
  doc.text(`Tanggal Unduh : ${printDateStr}`, pageWidth - margin - 96, currentY + 2.5);
  doc.text(`Diunduh Oleh   : ${downloadedBy} (${downloadedRole})`, pageWidth - margin - 96, currentY + 6.5);
  doc.text(`Total Berkas   : ${sortedItems.length} Data Diarsipkan`, pageWidth - margin - 96, currentY + 10.5);

  currentY += 16;

  // Table Columns (Total width = 269mm)
  // No: 10, ID: 22, Kategori: 32, Judul/Nama: 55, Rincian: 55, Alasan: 45, Waktu & Aktor: 50
  const cols = [
    { header: 'No', width: 10 },
    { header: 'ID Berkas', width: 22 },
    { header: 'Kategori', width: 34 },
    { header: 'Judul / Nama Berkas', width: 55 },
    { header: 'Rincian / Subtitle', width: 52 },
    { header: 'Alasan Diarsipkan', width: 46 },
    { header: 'Waktu & Pengarsip', width: 50 },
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

  if (sortedItems.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(140, 140, 140);
    doc.text('Tidak ada data arsip yang tercatat pada periode ini.', pageWidth / 2, currentY + 10, {
      align: 'center',
    });
  } else {
    sortedItems.forEach((item, index) => {
      const isEven = index % 2 === 0;
      const rowBg = isEven ? [255, 255, 255] : [249, 250, 252];

      const itemDate = item.archived_at
        ? new Date(item.archived_at).toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : '-';
      const actorText = `${itemDate}\nOleh: ${item.archived_by || 'Sistem'}`;

      const titleLines = doc.splitTextToSize(item.title || '-', 51);
      const subLines = doc.splitTextToSize(item.subtitle || '-', 48);
      const reasonLines = doc.splitTextToSize(item.reason || '-', 42);
      const actorLines = doc.splitTextToSize(actorText, 46);

      const maxLines = Math.max(
        titleLines.length,
        subLines.length,
        reasonLines.length,
        actorLines.length,
        1
      );
      const rowHeight = Math.max(maxLines * 3.8 + 3, 7.5);

      if (currentY + rowHeight > pageHeight - margin - 10) {
        doc.addPage();
        currentY = margin;
        drawEmptyKopSuratArea(false);
        drawTableHeader();
      }

      doc.setFillColor(rowBg[0], rowBg[1], rowBg[2]);
      doc.rect(margin, currentY, contentWidth, rowHeight, 'F');

      doc.setDrawColor(230, 233, 240);
      doc.setLineWidth(0.15);
      doc.line(margin, currentY + rowHeight, pageWidth - margin, currentY + rowHeight);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(70, 70, 70);

      let x = margin;

      // Col 1: No
      doc.text(String(index + 1), x + 2, currentY + 4.5);
      x += cols[0].width;

      // Col 2: ID
      doc.setFont('courier', 'normal');
      doc.setFontSize(6.5);
      doc.text(item.original_id || item.id, x + 2, currentY + 4.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      x += cols[1].width;

      // Col 3: Kategori
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(62, 15, 141);
      doc.text(item.category || '-', x + 2, currentY + 4.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(70, 70, 70);
      x += cols[2].width;

      // Col 4: Judul
      doc.text(titleLines, x + 2, currentY + 4.5);
      x += cols[3].width;

      // Col 5: Subtitle
      doc.text(subLines, x + 2, currentY + 4.5);
      x += cols[4].width;

      // Col 6: Reason
      doc.text(reasonLines, x + 2, currentY + 4.5);
      x += cols[5].width;

      // Col 7: Actor & Time
      doc.text(actorLines, x + 2, currentY + 4.5);

      currentY += rowHeight;
    });
  }

  // Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(150, 150, 150);
    doc.text(
      `Laporan Resmi Inventarisasi Arsip • Sistem Informasi Terpadu Yayasan BOAS & RUTH • Halaman ${i} dari ${totalPages}`,
      pageWidth / 2,
      pageHeight - 7,
      { align: 'center' }
    );
  }

  const cleanPeriod = periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const fileName = `laporan-arsip-${module.toLowerCase()}-${cleanPeriod || 'export'}.pdf`;
  doc.save(fileName);
}
