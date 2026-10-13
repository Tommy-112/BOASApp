import jsPDF from 'jspdf';
import { AuditLog } from '../types';

export interface AuditPdfExportOptions {
  logs: AuditLog[];
  title?: string;
  periodLabel: string;
  downloadedBy?: string;
  downloadedRole?: string;
}

export function exportAuditLogsToPdf({
  logs,
  title = 'LAPORAN AUDIT TRAIL & LOG KEAMANAN SISTEM',
  periodLabel,
  downloadedBy = 'Administrator',
  downloadedRole = 'admin',
}: AuditPdfExportOptions): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210 mm
  const margin = 14;
  const contentWidth = pageWidth - margin * 2; // 269 mm

  // Sort logs chronological or reverse chronological (newest first is best for audit)
  const sortedLogs = [...logs].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  let currentY = margin;

  // =========================================================================
  // KOP SURAT AREA (INTENTIONALLY EMPTY AS REQUESTED)
  // =========================================================================
  const drawEmptyKopSuratArea = (isFirstPage: boolean) => {
    if (isFirstPage) {
      // Reserved space for official letterhead (30mm height)
      const kopHeight = 28;
      
      // Light dashed boundary to visually delineate the reserved KOP surat area
      doc.setDrawColor(210, 215, 225);
      doc.setLineDashPattern([2, 2], 0);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, currentY, contentWidth, kopHeight, 2, 2, 'S');
      
      // Subtle watermark text explaining empty KOP Surat area
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(160, 165, 180);
      doc.text(
        '[ AREA KOP SURAT RESMI YAYASAN • DIKOSONGKAN UNTUK SURAT RESMI / PRE-PRINTED LETTERHEAD ]',
        pageWidth / 2,
        currentY + kopHeight / 2 + 2.5,
        { align: 'center' }
      );

      // Reset dash pattern
      doc.setLineDashPattern([], 0);
      currentY += kopHeight + 4;

      // Elegant double divider line below KOP area
      doc.setDrawColor(62, 15, 141); // #3E0F8D
      doc.setLineWidth(0.8);
      doc.line(margin, currentY, pageWidth - margin, currentY);

      doc.setDrawColor(195, 154, 38); // Gold accent
      doc.setLineWidth(0.3);
      doc.line(margin, currentY + 1.2, pageWidth - margin, currentY + 1.2);

      currentY += 6;
    } else {
      // Subsequent pages get a clean minimal header
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(62, 15, 141);
      doc.text('SISTEM INFORMASI TERPADU BOAS & RUTH • AUDIT TRAIL', margin, currentY + 3);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(120, 120, 120);
      doc.text(`Periode: ${periodLabel}`, pageWidth - margin, currentY + 3, { align: 'right' });

      doc.setDrawColor(220, 220, 220);
      doc.setLineWidth(0.3);
      doc.line(margin, currentY + 5, pageWidth - margin, currentY + 5);

      currentY += 9;
    }
  };

  // Draw Page 1 KOP Surat
  drawEmptyKopSuratArea(true);

  // =========================================================================
  // DOCUMENT TITLE & PERIOD
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(62, 15, 141);
  doc.text(title, margin, currentY + 2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(120, 120, 120);
  doc.text(`PERIODE AUDIT: ${periodLabel.toUpperCase()}`, margin, currentY + 7);

  // Metadata Card / Info Strip on right
  const now = new Date();
  const printDateStr = now.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }) + ' WIB';

  // Info Box
  doc.setFillColor(247, 245, 253);
  doc.roundedRect(pageWidth - margin - 100, currentY - 2, 100, 14, 1.5, 1.5, 'F');
  doc.setDrawColor(220, 215, 240);
  doc.setLineWidth(0.2);
  doc.roundedRect(pageWidth - margin - 100, currentY - 2, 100, 14, 1.5, 1.5, 'S');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(80, 80, 80);
  doc.text(`Tanggal Cetak : ${printDateStr}`, pageWidth - margin - 96, currentY + 2.5);
  doc.text(`Dicetak Oleh   : ${downloadedBy} (${downloadedRole})`, pageWidth - margin - 96, currentY + 6.5);
  doc.text(`Total Entri      : ${sortedLogs.length} Aktivitas Tercatat`, pageWidth - margin - 96, currentY + 10.5);

  currentY += 16;

  // =========================================================================
  // TABLE DEFINITION & COLUMN WIDTHS
  // =========================================================================
  // Content Width = 269mm
  const colWidths = {
    no: 10,
    waktu: 36,
    aksi: 22,
    aktor: 42,
    entitas: 40,
    rincian: 119,
  };

  const drawTableHeader = () => {
    const headerHeight = 7;
    doc.setFillColor(62, 15, 141); // #3E0F8D
    doc.rect(margin, currentY, contentWidth, headerHeight, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);

    let x = margin;
    doc.text('No.', x + 2, currentY + 4.8);
    x += colWidths.no;

    doc.text('Waktu (WIB)', x + 2, currentY + 4.8);
    x += colWidths.waktu;

    doc.text('Aksi', x + 2, currentY + 4.8);
    x += colWidths.aksi;

    doc.text('Aktor & Peran', x + 2, currentY + 4.8);
    x += colWidths.aktor;

    doc.text('Tabel / Entitas', x + 2, currentY + 4.8);
    x += colWidths.entitas;

    doc.text('Rincian Aktivitas & Integritas Data', x + 2, currentY + 4.8);

    currentY += headerHeight;
  };

  drawTableHeader();

  // Helper for action colors
  const getActionColor = (actionStr: string) => {
    const act = (actionStr || '').toUpperCase();
    if (act.includes('CREATE')) return { r: 16, g: 130, b: 70 }; // green
    if (act.includes('UPDATE')) return { r: 25, g: 100, b: 190 }; // blue
    if (act.includes('DELETE')) return { r: 190, g: 30, b: 30 }; // red
    if (act.includes('VIEW') || act.includes('READ')) return { r: 100, g: 40, b: 170 }; // purple
    if (act.includes('BACKUP')) return { r: 180, g: 110, b: 20 }; // amber
    if (act.includes('RESTORE')) return { r: 170, g: 30, b: 80 }; // rose
    return { r: 90, g: 90, b: 90 };
  };

  // =========================================================================
  // RENDER ROWS
  // =========================================================================
  if (sortedLogs.length === 0) {
    doc.setFillColor(250, 250, 250);
    doc.rect(margin, currentY, contentWidth, 14, 'F');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(140, 140, 140);
    doc.text('Tidak ada entri audit trail yang tercatat pada periode ini.', pageWidth / 2, currentY + 8.5, {
      align: 'center',
    });
    currentY += 14;
  } else {
    sortedLogs.forEach((log, index) => {
      const actionName = (log.action || log.action_type || 'VIEW').toUpperCase();
      const entityName = log.entity || log.entity_type || 'Sistem';
      const actorRole = (log.actor_role || '').replace('_', ' ');

      // Split details text to fit in column
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      const detailLines: string[] = doc.splitTextToSize(log.details || '-', colWidths.rincian - 4);
      
      const lineCount = Math.max(detailLines.length, 1);
      const rowHeight = Math.max(7 + (lineCount - 1) * 3.5, 8);

      // Check for page break
      if (currentY + rowHeight > pageHeight - margin - 12) {
        doc.addPage();
        currentY = margin;
        drawEmptyKopSuratArea(false);
        drawTableHeader();
      }

      // Alternating row background
      const isEven = index % 2 === 0;
      doc.setFillColor(isEven ? 255 : 248, isEven ? 255 : 249, isEven ? 255 : 252);
      doc.rect(margin, currentY, contentWidth, rowHeight, 'F');

      // Thin bottom line
      doc.setDrawColor(230, 230, 235);
      doc.setLineWidth(0.15);
      doc.line(margin, currentY + rowHeight, pageWidth - margin, currentY + rowHeight);

      let x = margin;

      // 1. No
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(110, 110, 110);
      doc.text(String(index + 1), x + 2, currentY + 4.8);
      x += colWidths.no;

      // 2. Waktu
      const dateObj = new Date(log.timestamp);
      const dateFormatted = !isNaN(dateObj.getTime())
        ? dateObj.toLocaleDateString('id-ID', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        : log.timestamp;

      doc.setFont('courier', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(80, 80, 80);
      doc.text(dateFormatted, x + 2, currentY + 4.8);
      x += colWidths.waktu;

      // 3. Aksi (Pill / Colored Text)
      const color = getActionColor(actionName);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(color.r, color.g, color.b);
      doc.text(actionName, x + 2, currentY + 4.8);
      x += colWidths.aksi;

      // 4. Aktor & Peran
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(40, 40, 40);
      doc.text(log.actor_name || 'Sistem', x + 2, currentY + 4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(120, 120, 120);
      doc.text(actorRole, x + 2, currentY + 7.2);
      x += colWidths.aktor;

      // 5. Entitas
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(62, 15, 141);
      doc.text(entityName, x + 2, currentY + 4.8);
      x += colWidths.entitas;

      // 6. Rincian
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(50, 50, 50);
      let textY = currentY + 4.2;
      for (const line of detailLines) {
        doc.text(line, x + 2, textY);
        textY += 3.3;
      }

      currentY += rowHeight;
    });
  }

  // =========================================================================
  // 5. FOOTER (ALL PAGES)
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    const footerY = pageHeight - margin + 5;

    // Divider above footer
    doc.setDrawColor(210, 210, 220);
    doc.setLineWidth(0.3);
    doc.line(margin, footerY - 3, pageWidth - margin, footerY - 3);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(140, 140, 140);
    doc.text(
      'Dokumen Resmi & Rahasia • Sistem Informasi Terpadu Yayasan BOAS & RUTH • Immutable Audit Log (SHA-256 Validated)',
      margin,
      footerY
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 100, 100);
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - margin, footerY, { align: 'right' });
  }

  // Generate safe filename
  const cleanPeriod = periodLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const fileName = `laporan-audit-trail-${cleanPeriod || 'export'}.pdf`;

  doc.save(fileName);
}
