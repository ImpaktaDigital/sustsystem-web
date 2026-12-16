import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import { formatDocument } from '../lib/shared/documents';
import { BLACK, Canvas, drawTable, GRAY, hex, LINE, nf, PT, rowHeights, TABLE_CHROME_H, type PlantSpec, type Table } from './buildPlantPdf';
import { niceInterval, paperProjection, STANDARD_SCALES, type Frame } from './layout';
import { loadPlantLogo } from './logo';

/**
 * Base dos relatórios técnicos que acompanham as plantas (A4 retrato): cabeçalho com a logo, quadro de identificação,
 * texto corrido com quebra de página automática, quadros, figuras com norte e escala gráfica, referências normativas,
 * assinatura do responsável técnico com campo de ART e rodapé numerado. Layout conforme a NBR 14724 (margens, títulos
 * numerados, legendas de quadros e figuras).
 */

export const W = 210;
export const H = 297;
export const MX = 20; // margem lateral
export const TOP = 16;
export const BOTTOM = 281; // acima do rodapé
export const CW = W - 2 * MX;
export const FRAME = { width: W, height: H } as Frame;
export const WHITE = rgb(1, 1, 1);

export const formatDate = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
export const longDate = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
export const revLabel = (r: number) => `R${String(r).padStart(2, '0')}`;
export const pct = (v: number) => `${nf(v, 1)}%`;
export const ha = (v: number) => nf(v, 4);

export const reportFileName = (spec: Pick<PlantSpec, 'revision' | 'enterprise' | 'draft'>, kind: string) => {
  const slug = spec.enterprise.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return `${slug}-${kind}-${spec.draft ? 'previa' : revLabel(spec.revision)}.pdf`;
};

/** Menor escala padrão em que a extensão (m) cabe na moldura (mm) com folga. */
export function reportScale(widthM: number, heightM: number, boxW: number, boxH: number, padding = 1.25) {
  const need = Math.max((widthM * 1000 * padding) / boxW, (heightM * 1000 * padding) / boxH);
  return STANDARD_SCALES.find((s) => s >= need) ?? STANDARD_SCALES[STANDARD_SCALES.length - 1];
}

/** Texto corrido com quebra de página automática. */
export class Writer {
  pages: PDFPage[] = [];
  c!: Canvas;
  y = TOP;
  private figures = 0;
  private tables = 0;
  constructor(readonly doc: PDFDocument, readonly font: PDFFont, readonly bold: PDFFont, readonly header: string, readonly accent: RGB) {
    this.addPage();
  }

  addPage() {
    const page = this.doc.addPage([W * PT, H * PT]);
    this.pages.push(page);
    this.c = new Canvas(page, FRAME, this.font, this.bold);
    this.y = TOP;
    if (this.pages.length > 1) {
      this.c.text(this.header, MX, 10, 7, { color: GRAY, maxWidth: CW });
      this.c.line(MX, 13.5, W - MX, 13.5, { color: LINE, width: 0.2 });
      this.y = 19;
    }
  }

  /** Garante espaço vertical (mm); senão começa outra página. */
  ensure(h: number) {
    if (this.y + h > BOTTOM) this.addPage();
  }

  /** Próximo número de figura / quadro (numeração contínua do documento). */
  nextFigure() { return ++this.figures; }
  nextTable() { return ++this.tables; }

  /** Título de seção; `keepWith` (mm) reserva o espaço do que vem logo abaixo (ex.: figura), para o título não ficar sozinho no pé da página. */
  heading(s: string, keepWith = 8) {
    this.ensure(10 + keepWith);
    this.y += 3;
    this.c.text(s, MX, this.y, 10, { bold: true, color: this.accent });
    this.y += 6.5;
  }

  subheading(s: string) {
    this.ensure(14);
    this.y += 1;
    this.c.text(s, MX, this.y, 8.5, { bold: true, maxWidth: CW });
    this.y += 5;
  }

  paragraph(s: string, o: { size?: number; color?: RGB; indent?: number; bold?: boolean } = {}) {
    const size = o.size ?? 8.5;
    const lh = (size / PT) * 1.4;
    const x = MX + (o.indent ?? 0);
    for (const line of this.c.wrap(s, size, CW - (o.indent ?? 0), o.bold)) {
      this.ensure(lh);
      this.c.text(line, x, this.y, size, { color: o.color, bold: o.bold });
      this.y += lh;
    }
    this.y += 1.6;
  }

  bullet(s: string, marker = '•') {
    const size = 8.5;
    const lh = (size / PT) * 1.4;
    const indent = marker.length > 1 ? 7 : 5;
    this.c.wrap(s, size, CW - indent).forEach((line, i) => {
      this.ensure(lh);
      if (i === 0) this.c.text(marker, MX + 1, this.y, size, { bold: marker.length > 1 });
      this.c.text(line, MX + indent, this.y, size);
      this.y += lh;
    });
    this.y += 0.8;
  }

  /** Quadro com quebra entre páginas; linhas com colunas `wrap` crescem para caber o texto. Devolve o y do início das linhas da última parte. */
  table(t: Table, fs = 7) {
    const hs = rowHeights(this.c, t, CW, fs);
    let start = 0;
    let first = true;
    let rowsTop = this.y;
    while (start < t.rows.length || first) {
      let fit = 0;
      for (let acc = this.y + TABLE_CHROME_H; start + fit < t.rows.length && acc + hs[start + fit] <= BOTTOM; fit++) acc += hs[start + fit];
      if (fit < Math.min(3, t.rows.length - start) && this.y > TOP + 10) { this.addPage(); continue; }
      const chunk = t.rows.slice(start, start + Math.max(fit, 1));
      rowsTop = this.y + TABLE_CHROME_H - 1;
      this.y += drawTable(this.c, first ? t : { ...t, title: `${t.title} (continuação)` }, MX, this.y, CW, chunk, fs) + 2;
      start += chunk.length;
      first = false;
      if (start < t.rows.length) this.addPage();
    }
    return rowsTop;
  }

  /** Pares rótulo/valor em quadro de duas colunas (identificação, síntese). */
  keyValues(rows: Array<[string, string]>, labelW = 42): void {
    const top = this.y;
    for (const [label, value] of rows) {
      const parts = this.c.wrap(value, 8.5, CW - labelW - 3);
      const rowH = Math.max(1, parts.length) * 4.1 + 1.6;
      if (this.y + rowH > BOTTOM) {
        this.c.rect(MX, top, CW, this.y - top, { stroke: LINE, width: 0.2 });
        this.addPage();
        return this.keyValues(rows.slice(rows.findIndex(([l]) => l === label)), labelW);
      }
      this.c.rect(MX, this.y, labelW, rowH, { fill: rgb(0.95, 0.95, 0.95) });
      this.c.text(label, MX + 1.5, this.y + 1.3, 7.5, { bold: true, color: GRAY, maxWidth: labelW - 2 });
      parts.forEach((p, i) => this.c.text(p, MX + labelW + 2, this.y + 1.2 + i * 4.1, 8.5));
      this.c.line(MX, this.y + rowH, W - MX, this.y + rowH, { color: LINE, width: 0.15 });
      this.y += rowH;
    }
    this.c.rect(MX, top, CW, this.y - top, { stroke: LINE, width: 0.2 });
    this.y += 3;
  }

  caption(s: string) {
    this.paragraph(s, { size: 7.5, color: GRAY });
  }
}

/** Documento, fontes, logo e escritor prontos, com o cabeçalho da primeira página desenhado. */
export async function startReport(spec: PlantSpec, o: { title: string; titleLines: string[]; accent: RGB }) {
  const doc = await PDFDocument.create();
  doc.setTitle(`${o.title} — ${spec.enterprise.name} — ${spec.draft ? 'prévia' : revLabel(spec.revision)}`);
  doc.setAuthor(spec.responsibleCrea ? `${spec.responsibleName} — ${spec.responsibleCrea}` : spec.responsibleName);
  doc.setSubject(`${spec.title} — ${spec.enterprise.name}`);
  doc.setCreator('SustSystem');
  doc.setLanguage('pt-BR');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logoBytes = spec.logo ? await loadPlantLogo(spec.logo.url) : null;
  const logo: PDFImage | null = logoBytes ? await doc.embedPng(logoBytes) : null;
  const wr = new Writer(doc, font, bold, `${o.title} — ${spec.enterprise.name}`, o.accent);
  const c = wr.c;
  if (logo) {
    if (spec.logo?.background) c.rect(W - MX - 40, TOP - 4, 40, 16, { fill: hex(spec.logo.background) });
    c.image(logo, W - MX - 39, TOP - 3, 38, 14);
  }
  c.text(spec.organizationName, MX, TOP, 11, { bold: true, maxWidth: CW - (logo ? 46 : 0) });
  c.text('Documento técnico', MX, TOP + 5.5, 8, { color: GRAY });
  c.line(MX, TOP + 14, W - MX, TOP + 14, { color: o.accent, width: 0.6 });
  o.titleLines.forEach((l, i) => c.text(l, W / 2, TOP + 21 + i * 7, 14, { bold: true, align: 'center', maxWidth: CW }));
  const sub = TOP + 21 + o.titleLines.length * 7 + 1;
  c.text(`${spec.enterprise.name}${spec.enterprise.code ? ` (${spec.enterprise.code})` : ''}`, W / 2, sub, 9.5, { align: 'center', maxWidth: CW, color: GRAY });
  wr.y = sub + 8;
  return { doc, wr, font, bold };
}

export const addressOf = (e: PlantSpec['enterprise']) =>
  [[e.street, e.number].filter(Boolean).join(', '), e.district, [e.city, e.state].filter(Boolean).join('/')].filter(Boolean).join(' — ');

/** Linhas padrão do quadro de identificação. */
export function identRows(spec: PlantSpec, extra: Array<[string, string]> = []): Array<[string, string]> {
  return [
    ['Empreendimento', spec.enterprise.name + (spec.enterprise.code ? ` (${spec.enterprise.code})` : '')],
    ['Cliente / interessado', `${spec.client.tradeName || spec.client.name}${spec.client.document ? ` — ${formatDocument(spec.client.document)}` : ''}`],
    ['Localização', addressOf(spec.enterprise) || '—'],
    ...(spec.enterprise.carNumber ? [['CAR', spec.enterprise.carNumber] as [string, string]] : []),
    ...(spec.enterprise.propertyRegistration ? [['Matrícula', spec.enterprise.propertyRegistration] as [string, string]] : []),
    ...extra,
    ['Planta de referência', `${spec.title} ${spec.draft ? '(prévia, não emitida)' : `${revLabel(spec.revision)}, emitida em ${formatDate(spec.issueDate)}`} — folha ${spec.sheetSize}, escala 1:${spec.scaleDenominator.toLocaleString('pt-BR')}`],
    ['Sistema de referência', `SIRGAS 2000 — projeção UTM, fuso ${spec.zone}${spec.hemisphere} (EPSG:${spec.epsg})`],
    ['Responsável técnico', spec.responsibleCrea ? `${spec.responsibleName} — ${spec.responsibleCrea}` : spec.responsibleName],
  ];
}

/** Rosa dos ventos simples (norte da quadrícula) no canto superior direito da figura. */
export function drawFigureNorth(c: Canvas, box: { x: number; y: number; w: number }) {
  const x = box.x + box.w - 6.5;
  const y = box.y + 3;
  c.rect(x - 3.5, y, 7, 10, { fill: WHITE, opacity: 0.85 });
  c.path(`M ${x} ${y + 1.2} L ${x + 2.1} ${y + 7.4} L ${x} ${y + 6} Z`, { fill: BLACK });
  c.path(`M ${x} ${y + 1.2} L ${x - 2.1} ${y + 7.4} L ${x} ${y + 6} Z`, { fill: WHITE, stroke: BLACK, width: 0.15 });
  c.text('N', x, y + 7.6, 6, { bold: true, align: 'center' });
}

/** Escala gráfica (barra alternada) no canto inferior esquerdo da figura, coerente com a escala numérica. */
export function drawFigureScaleBar(c: Canvas, box: { x: number; y: number; w: number; h: number }, scale: number) {
  const totalM = niceInterval((box.w * 0.25 * scale) / 1000);
  const lenMm = (totalM * 1000) / scale;
  const unit = totalM >= 1000 ? 'km' : 'm';
  const fmt = (v: number) => (unit === 'km' ? nf(v / 1000, v % 1000 ? 1 : 0) : nf(v, v % 1 ? 1 : 0));
  const x = box.x + 4;
  const y = box.y + box.h - 10;
  c.rect(x - 2, y - 2.6, lenMm + 12, 9.4, { fill: WHITE, opacity: 0.88 });
  for (let i = 0; i < 4; i++) c.rect(x + (i * lenMm) / 4, y + 1.6, lenMm / 4, 1.1, { fill: i % 2 ? WHITE : BLACK, stroke: BLACK, width: 0.12 });
  [0, 2, 4].forEach((i) => c.text(fmt((totalM * i) / 4), x + (i * lenMm) / 4, y - 1.4, 5.5, { align: 'center' }));
  c.text(unit, x + lenMm + 2, y + 1.3, 6);
  c.text(`Escala 1:${scale.toLocaleString('pt-BR')}`, x, y + 3.6, 6, { bold: true });
}

/** Figura com imagem de fundo: reserva o espaço, desenha a imagem e devolve a moldura e a projeção. */
export function placeFigure(wr: Writer, img: PDFImage, center: [number, number], scale: number, h: number) {
  wr.ensure(h + 16);
  const box = { x: MX, y: wr.y, w: CW, h };
  const proj = paperProjection(center, scale, box);
  wr.c.page.drawImage(img, { x: box.x * PT, y: (H - box.y - box.h) * PT, width: box.w * PT, height: box.h * PT });
  return { box, proj, c: wr.c };
}

/** Normas e atos de referência comuns às peças técnicas cartográficas. */
export const BASE_REFERENCES = [
  'Lei Federal nº 5.194/1966 — regula o exercício das profissões de engenheiro e engenheiro agrônomo.',
  'Lei Federal nº 6.496/1977 — institui a Anotação de Responsabilidade Técnica (ART) na prestação de serviços de engenharia.',
  'Resolução do Presidente do IBGE nº 1/2005 — estabelece o SIRGAS 2000 como sistema geodésico de referência oficial do Brasil.',
  'ABNT NBR 10068 — Folha de desenho: leiaute e dimensões; ABNT NBR 10582 — Apresentação da folha para desenho técnico.',
  'ABNT NBR 8196 — Desenho técnico: emprego de escalas.',
];

/** Seção de assinatura: local e data, linha de assinatura, nome, CREA e campo para o número da ART. */
export function signature(wr: Writer, spec: PlantSpec, n: number) {
  wr.ensure(62);
  wr.heading(`${n}. RESPONSABILIDADE TÉCNICA`);
  wr.paragraph('As informações deste documento foram elaboradas sob responsabilidade do profissional abaixo identificado, nos limites das fontes e métodos descritos, com Anotação de Responsabilidade Técnica (ART) registrada no CREA conforme a Lei Federal nº 6.496/1977.');
  const place = spec.enterprise.city ? `${spec.enterprise.city}${spec.enterprise.state ? `/${spec.enterprise.state}` : ''}, ` : '';
  wr.paragraph(`${place}${longDate(spec.issueDate)}.`);
  wr.y += 16;
  const c = wr.c;
  c.line(W / 2 - 45, wr.y, W / 2 + 45, wr.y, { width: 0.25 });
  c.text(spec.responsibleName, W / 2, wr.y + 2, 9, { bold: true, align: 'center', maxWidth: 100 });
  if (spec.responsibleCrea) c.text(spec.responsibleCrea, W / 2, wr.y + 6.5, 8.5, { align: 'center' });
  c.text('Responsável técnico', W / 2, wr.y + (spec.responsibleCrea ? 11 : 6.5), 8, { align: 'center', color: GRAY });
  wr.y += spec.responsibleCrea ? 17 : 12.5;
  c.text('ART nº ____________________________', W / 2, wr.y, 8.5, { align: 'center' });
  wr.y += 6;
}

/** Rodapé, marca d'água de prévia e numeração "Página x de y" em todas as páginas. */
export async function finish(wr: Writer, spec: PlantSpec, docTitle: string) {
  const total = wr.pages.length;
  wr.pages.forEach((page, i) => {
    const pc = new Canvas(page, FRAME, wr.font, wr.bold);
    pc.line(MX, 285, W - MX, 285, { color: LINE, width: 0.2 });
    pc.text(`${spec.organizationName} · ${docTitle} · ${spec.title} ${spec.draft ? '(prévia)' : revLabel(spec.revision)} · ${formatDate(spec.issueDate)}`, MX, 287, 6.5, { color: GRAY, maxWidth: CW - 30 });
    pc.text(`Página ${i + 1} de ${total}`, W - MX, 287, 6.5, { color: GRAY, align: 'right' });
    if (spec.draft) {
      const size = 44;
      const len = pc.width('PRÉVIA — NÃO EMITIDA', size, true);
      const angle = Math.atan2(H, W);
      pc.text('PRÉVIA — NÃO EMITIDA', W / 2 - (len / 2) * Math.cos(angle), H / 2 + (len / 2) * Math.sin(angle), size, {
        bold: true, color: rgb(0.85, 0.2, 0.2), rotate: (angle * 180) / Math.PI, opacity: 0.18,
      });
    }
  });
  return wr.doc.save();
}
