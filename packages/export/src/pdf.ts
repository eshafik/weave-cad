/**
 * PDF export: the fabric image, plus a SPEC SHEET.
 *
 * A picture of cloth is not what a mill or a tutor actually needs. They need the
 * numbers that would let someone else reproduce it: the weave, the shafts, the
 * yarn counts, the sett, the weight. So the PDF carries both -- and the spec
 * sheet is generated from the engine, not typed in, so it cannot disagree with
 * the picture next to it.
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  type Fabric,
  type WeaveMatrix,
  type Yarn,
  analyseDraft,
  analyseFabric,
  fabricRepeat,
} from '@textile/engine';

export interface PdfOptions {
  title: string;
  /** The rendered cloth, as PNG bytes. */
  imagePng: Uint8Array;
  /** Physical size the image represents, so the PDF prints at true scale. */
  imageMm: { width: number; height: number };
  author?: string;
  includeSpecSheet?: boolean;
}

const A4 = { width: 595.28, height: 841.89 }; // points
const MM_TO_PT = 72 / 25.4;

export async function exportPdf(
  weave: WeaveMatrix,
  fabric: Fabric,
  warpYarn: Yarn,
  weftYarn: Yarn,
  options: PdfOptions,
): Promise<Blob> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(options.title);
  if (options.author) pdf.setAuthor(options.author);
  pdf.setCreator('Technurah Weave CAD');

  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const png = await pdf.embedPng(options.imagePng);

  // --- page 1: the cloth, printed at TRUE SCALE where it fits ---------------
  const page = pdf.addPage([A4.width, A4.height]);
  const margin = 40;
  const maxW = A4.width - margin * 2;
  const maxH = A4.height - margin * 2 - 60;

  const trueW = options.imageMm.width * MM_TO_PT;
  const trueH = options.imageMm.height * MM_TO_PT;
  // Only shrink to fit -- never enlarge, because a cloth printed larger than life
  // would misrepresent the sett to anyone holding a ruler against it.
  const scale = Math.min(1, maxW / trueW, maxH / trueH);
  const w = trueW * scale;
  const h = trueH * scale;

  page.drawImage(png, {
    x: (A4.width - w) / 2,
    y: A4.height - margin - 40 - h,
    width: w,
    height: h,
  });

  page.drawText(options.title, {
    x: margin,
    y: A4.height - margin - 14,
    size: 16,
    font: bold,
    color: rgb(0.1, 0.1, 0.12),
  });
  page.drawText(
    scale === 1
      ? `Printed at true scale — ${fmt(options.imageMm.width)} × ${fmt(options.imageMm.height)} mm`
      : `Scaled to ${(scale * 100).toFixed(0)}% to fit the page — actual size ${fmt(options.imageMm.width)} × ${fmt(options.imageMm.height)} mm`,
    { x: margin, y: A4.height - margin - 30, size: 8, font, color: rgb(0.45, 0.45, 0.5) },
  );

  if (options.includeSpecSheet !== false) {
    addSpecSheet(pdf, font, bold, weave, fabric, warpYarn, weftYarn, options.title);
  }

  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}

function addSpecSheet(
  pdf: PDFDocument,
  font: Awaited<ReturnType<PDFDocument['embedFont']>>,
  bold: Awaited<ReturnType<PDFDocument['embedFont']>>,
  weave: WeaveMatrix,
  fabric: Fabric,
  warpYarn: Yarn,
  weftYarn: Yarn,
  title: string,
): void {
  const page = pdf.addPage([A4.width, A4.height]);
  const margin = 40;
  let y = A4.height - margin;

  // Every number here is computed by the engine. Nothing is typed in, so the
  // spec sheet cannot drift from the cloth it describes.
  const draft = analyseDraft(weave);
  const analysis = analyseFabric(fabric, weave, warpYarn, weftYarn);
  const repeat = fabricRepeat(weave, fabric);

  page.drawText('Fabric specification', {
    x: margin,
    y: y - 14,
    size: 16,
    font: bold,
    color: rgb(0.1, 0.1, 0.12),
  });
  y -= 34;
  page.drawText(title, { x: margin, y, size: 10, font, color: rgb(0.45, 0.45, 0.5) });
  y -= 26;

  const section = (heading: string, rows: [string, string][]) => {
    page.drawText(heading.toUpperCase(), {
      x: margin,
      y,
      size: 8,
      font: bold,
      color: rgb(0.55, 0.45, 0.15),
    });
    y -= 14;

    for (const [label, value] of rows) {
      page.drawText(label, { x: margin, y, size: 10, font, color: rgb(0.35, 0.35, 0.4) });
      page.drawText(value, { x: margin + 200, y, size: 10, font: bold, color: rgb(0.1, 0.1, 0.12) });
      y -= 15;
    }
    y -= 12;
  };

  section('Structure', [
    ['Weave repeat', `${weave.width} ends × ${weave.height} picks`],
    ['Fabric repeat (with colour)', `${repeat.width} × ${repeat.height}`],
    ['Shafts required', String(draft.shafts)],
    ['Treadles', String(draft.treadles)],
    ['Threading', draft.straightDraw ? 'Straight draw' : 'Pointed / custom'],
    ['Loom', draft.loom === 'jacquard' ? 'Jacquard' : draft.loom === 'plain' ? 'Plain (2 shafts)' : 'Shaft loom'],
    ['Longest float', `warp ${analysis.floats.warp}, weft ${analysis.floats.weft}`],
  ]);

  section('Sett', [
    ['Ends per inch', String(fabric.warp.epi)],
    ['Picks per inch', String(fabric.weft.ppi)],
    ['Warp spacing', `${analysis.warpSpacingMm.toFixed(3)} mm`],
    ['Weft spacing', `${analysis.weftSpacingMm.toFixed(3)} mm`],
  ]);

  section('Yarn', [
    ['Warp', `${warpYarn.name} — ${warpYarn.count.value} ${warpYarn.count.system}, ${warpYarn.material}`],
    ['Warp diameter', `${analysis.warpDiameterMm.toFixed(3)} mm`],
    ['Warp twist', `${warpYarn.twist.tpi} tpi ${warpYarn.twist.direction}`],
    ['Weft', `${weftYarn.name} — ${weftYarn.count.value} ${weftYarn.count.system}, ${weftYarn.material}`],
    ['Weft diameter', `${analysis.weftDiameterMm.toFixed(3)} mm`],
  ]);

  section('Cloth', [
    ['Weight', `${analysis.weight.gsm.toFixed(0)} g/m² (${analysis.weight.ozPerSqYd.toFixed(1)} oz/yd²)`],
    ['Cover factor', `${analysis.cover.cloth.toFixed(1)} of 28`],
    ['Estimated crimp', `warp ${(analysis.crimp.warp * 100).toFixed(1)}%, weft ${(analysis.crimp.weft * 100).toFixed(1)}%`],
  ]);

  if (analysis.warnings.length > 0) {
    page.drawText('WARNINGS', { x: margin, y, size: 8, font: bold, color: rgb(0.8, 0.35, 0.2) });
    y -= 14;
    for (const warning of analysis.warnings) {
      for (const line of wrap(warning, 80)) {
        page.drawText(line, { x: margin, y, size: 9, font, color: rgb(0.7, 0.3, 0.18) });
        y -= 12;
      }
      y -= 4;
    }
  }

  page.drawText(
    'Weight, cover and crimp are engineering estimates from the structure and yarn counts, not measurements of woven cloth.',
    { x: margin, y: margin, size: 7, font, color: rgb(0.6, 0.6, 0.65) },
  );
}

function fmt(n: number): string {
  return n.toFixed(1);
}

function wrap(text: string, width: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > width) {
      lines.push(line.trim());
      line = word;
    } else {
      line += ' ' + word;
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}
