import jsPDF from 'jspdf';
import boasHeaderUrl from '../assets/images/boasheader.jpg';
import ruthHeaderUrl from '../assets/images/ruthheader.jpg';
import { AppMode } from '../types';

export const getInstitutionName = (module: AppMode): string =>
  module === 'RUTH' ? 'Yayasan Rumah Tumbuh Harapan Bandung' : 'Yayasan BOAS Peduli Generasi';

export function loadHeaderImage(module: AppMode): Promise<HTMLImageElement | null> {
  const src = module === 'RUTH' ? ruthHeaderUrl : boasHeaderUrl;
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      return resolve(null);
    }
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      resolve(img);
    }
  });
}

export function drawOfficialLetterhead(
  doc: jsPDF,
  img: HTMLImageElement | null,
  options: {
    module: AppMode;
    margin: number;
    contentWidth: number;
    startY: number;
    maxHeight?: number;
  }
): number {
  const { module, margin, contentWidth, startY, maxHeight = 48 } = options;

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    try {
      let drawWidth = contentWidth;
      let drawHeight = drawWidth * (img.naturalHeight / img.naturalWidth);

      if (drawHeight > maxHeight) {
        drawHeight = maxHeight;
        drawWidth = drawHeight * (img.naturalWidth / img.naturalHeight);
      }

      const drawX = margin + (contentWidth - drawWidth) / 2;
      doc.addImage(img, 'JPEG', drawX, startY, drawWidth, drawHeight);
      return startY + drawHeight + 5;
    } catch {
      // Fall through to text fallback if jsPDF image rendering fails
    }
  }

  // Text fallback if image cannot be decoded
  const isRuth = module === 'RUTH';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(isRuth ? 30 : 175, isRuth ? 41 : 138, isRuth ? 59 : 16);
  doc.text(
    isRuth ? 'YAYASAN RUMAH TUMBUH HARAPAN BANDUNG' : 'BOAS PEDULI GENERASI',
    margin + contentWidth / 2,
    startY + 6,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(60, 60, 60);
  doc.text(
    isRuth
      ? 'SK Kemenkumham RI Nomor AHU-380.AH.01.04 Tahun 2011 • Jl. Cihanjuang No.123B, Kab. Bandung Barat'
      : 'Keputusan Menteri Hukum RI Nomor AHU-0018468.AH.01.04.Tahun 2025 • Jl. Griya Sukamulya No. H, Bandung',
    margin + contentWidth / 2,
    startY + 12,
    { align: 'center' }
  );

  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(0.6);
  doc.line(margin, startY + 16, margin + contentWidth, startY + 16);
  return startY + 21;
}
