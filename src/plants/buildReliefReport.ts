import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { segment, type LngLat } from '../lib/geodesy';
import { toUtm } from '../lib/crs';
import { formatDocument } from '../lib/shared/documents';
import { BLACK, Canvas, drawContours, drawTable, GRAY, hex, LINE, nf, PT, rampColor, tableHeight, type PlantSpec, type Table } from './buildPlantPdf';
import { paperProjection, STANDARD_SCALES, type Frame } from './layout';
import { loadPlantLogo } from './logo';
import { renderBasemap } from './renderMap';
import {
  APP_MIN_DEG, autoInterval, contours, degToPct, fetchElevationGrid, RELIEF_SOURCE, reliefOfAreas, RESTRICTED_MIN_DEG, type AreaRelief,
} from './relief';

/**
 * Relatório técnico de caracterização do relevo (A4 retrato) das áreas de uma planta de relevo: altitudes, declividade
 * (método de Horn), classes de relevo da EMBRAPA, orientação das vertentes e faixas com restrição pela Lei 12.651/2012.
 * Os números saem do mesmo cálculo do quadro de relevo da planta.
 */

const W = 210;
const H = 297;
const MX = 20; // margem lateral
const TOP = 16;
const BOTTOM = 281; // acima do rodapé
const CW = W - 2 * MX;
const FRAME = { width: W, height: H } as Frame;
const WHITE = rgb(1, 1, 1);
const ACCENT = rgb(0.52, 0.33, 0.16);

const formatDate = (iso: string) => iso.split('-').reverse().join('/');
const longDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const revLabel = (r: number) => `R${String(r).padStart(2, '0')}`;
const pct = (v: number) => `${nf(v, 1)}%`;
const ha = (v: number) => nf(v, 4);

/** Menor escala padrão em que a extensão (m) cabe na moldura (mm) com folga. */
function reportScale(widthM: number, heightM: number, boxW: number, boxH: number) {
  const need = Math.max((widthM * 1000 * 1.25) / boxW, (heightM * 1000 * 1.25) / boxH);
  return STANDARD_SCALES.find((s) => s >= need) ?? STANDARD_SCALES[STANDARD_SCALES.length - 1];
}

export function reliefReportFileName(spec: Pick<PlantSpec, 'revision' | 'enterprise' | 'draft'>) {
  const slug = spec.enterprise.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return `${slug}-relatorio-relevo-${spec.draft ? 'previa' : revLabel(spec.revision)}.pdf`;
}

/** Texto corrido com quebra de página automática. */
class Writer {
  pages: PDFPage[] = [];
  c!: Canvas;
  y = TOP;
  constructor(readonly doc: PDFDocument, readonly font: PDFFont, readonly bold: PDFFont, readonly header: string) {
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

  heading(s: string) {
    this.ensure(14);
    this.y += 3;
    this.c.text(s, MX, this.y, 10, { bold: true, color: ACCENT });
    this.y += 6.5;
  }

  subheading(s: string) {
    this.ensure(10);
    this.y += 1;
    this.c.text(s, MX, this.y, 8.5, { bold: true });
    this.y += 5;
  }

  paragraph(s: string, o: { size?: number; color?: typeof BLACK; indent?: number; bold?: boolean } = {}) {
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

  bullet(s: string) {
    const size = 8.5;
    const lh = (size / PT) * 1.4;
    this.c.wrap(s, size, CW - 5).forEach((line, i) => {
      this.ensure(lh);
      if (i === 0) this.c.text('•', MX + 1, this.y, size);
      this.c.text(line, MX + 5, this.y, size);
      this.y += lh;
    });
    this.y += 0.8;
  }

  table(t: Table, fs = 7) {
    // Quadros longos são divididos entre páginas
    let rows = t.rows;
    let first = true;
    while (rows.length || first) {
      const fit = Math.max(1, Math.floor((BOTTOM - this.y - tableHeight(t, 0)) / 3.6));
      if (fit < Math.min(3, rows.length || 1)) { this.addPage(); continue; }
      const chunk = rows.slice(0, fit);
      this.y += drawTable(this.c, first ? t : { ...t, title: `${t.title} (continuação)` }, MX, this.y, CW, chunk, fs) + 2;
      rows = rows.slice(fit);
      first = false;
      if (rows.length) this.addPage();
    }
  }
}

/** Gera o PDF do relatório. `onProgress` recebe mensagens para exibir ao usuário. */
export async function buildReliefReport(spec: PlantSpec, onProgress?: (msg: string) => void): Promise<Uint8Array> {
  const areas = [...spec.areas].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  if (!areas.length) throw new Error('A planta não tem áreas para caracterizar o relevo.');

  onProgress?.('Calculando altitudes e declividade das áreas…');
  const reliefs = await reliefOfAreas(areas);

  // Figura: moldura com todas as áreas, na menor escala padrão que as contém
  const pts = areas.flatMap((a) => a.geometry.coordinates[0] as LngLat[]);
  const [w, s, e, n] = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
  const center: LngLat = [(w + e) / 2, (s + n) / 2];
  const widthM = segment([w, center[1]], [e, center[1]]).distanceM;
  const heightM = segment([center[0], s], [center[0], n]).distanceM;
  const box = { x: MX, y: 0, w: CW, h: 112 };
  const scale = reportScale(widthM, heightM, box.w, box.h);
  const local = paperProjection(center, scale, { x: 0, y: 0, w: box.w, h: box.h });
  const corners = [local.unproject([0, 0]), local.unproject([box.w, box.h])];
  onProgress?.('Carregando as altitudes do terreno…');
  const grid = await fetchElevationGrid([corners[0][0], corners[1][1], corners[1][0], corners[0][1]]);
  const interval = spec.relief?.interval ?? autoInterval(grid.min, grid.max);
  const hypsometric = spec.relief?.hypsometric ?? true;
  onProgress?.('Traçando as curvas de nível…');
  const lines = contours(grid, interval);
  onProgress?.('Carregando o mapa do relevo…');
  const dpi = 170;
  const map = await renderBasemap({
    center, zoom: local.zoomForDpi(dpi), widthMm: box.w, heightMm: box.h, dpi, basemap: 'streets',
    relief: { min: grid.min, max: grid.max, hypsometric },
  });

  onProgress?.('Montando o relatório…');
  const doc = await PDFDocument.create();
  const docTitle = 'Relatório técnico de caracterização do relevo';
  doc.setTitle(`${docTitle} — ${spec.enterprise.name} — ${revLabel(spec.revision)}`);
  doc.setAuthor(spec.responsibleCrea ? `${spec.responsibleName} — ${spec.responsibleCrea}` : spec.responsibleName);
  doc.setCreator('SustSystem');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mapImage = await doc.embedJpg(map.jpeg);
  const logoBytes = spec.logo ? await loadPlantLogo(spec.logo.url) : null;
  const logo: PDFImage | null = logoBytes ? await doc.embedPng(logoBytes) : null;

  const wr = new Writer(doc, font, bold, `${docTitle} — ${spec.enterprise.name}`);
  let c = wr.c;

  // ── Cabeçalho ──
  if (logo) {
    if (spec.logo?.background) c.rect(W - MX - 40, TOP - 4, 40, 16, { fill: hex(spec.logo.background) });
    c.image(logo, W - MX - 39, TOP - 3, 38, 14);
  }
  c.text(spec.organizationName, MX, TOP, 11, { bold: true, maxWidth: CW - (logo ? 46 : 0) });
  c.text('Documento técnico', MX, TOP + 5.5, 8, { color: GRAY });
  c.line(MX, TOP + 14, W - MX, TOP + 14, { color: ACCENT, width: 0.6 });
  c.text('RELATÓRIO TÉCNICO DE', W / 2, TOP + 21, 14, { bold: true, align: 'center' });
  c.text('CARACTERIZAÇÃO DO RELEVO', W / 2, TOP + 28, 14, { bold: true, align: 'center' });
  c.text(`${spec.enterprise.name}${spec.enterprise.code ? ` (${spec.enterprise.code})` : ''}`, W / 2, TOP + 36, 9.5, { align: 'center', maxWidth: CW, color: GRAY });
  wr.y = TOP + 44;

  // ── Identificação ──
  const address = [[spec.enterprise.street, spec.enterprise.number].filter(Boolean).join(', '), spec.enterprise.district, [spec.enterprise.city, spec.enterprise.state].filter(Boolean).join('/')]
    .filter(Boolean).join(' — ');
  const [ce, cn] = toUtm(center, spec.zone, spec.hemisphere);
  const ident: Array<[string, string]> = [
    ['Empreendimento', spec.enterprise.name + (spec.enterprise.code ? ` (${spec.enterprise.code})` : '')],
    ['Cliente', `${spec.client.tradeName || spec.client.name}${spec.client.document ? ` — ${formatDocument(spec.client.document)}` : ''}`],
    ['Localização', address || '—'],
    ...(spec.enterprise.carNumber ? [['CAR', spec.enterprise.carNumber] as [string, string]] : []),
    ...(spec.enterprise.propertyRegistration ? [['Matrícula', spec.enterprise.propertyRegistration] as [string, string]] : []),
    ['Coordenadas centrais', `E ${nf(ce, 0)} m · N ${nf(cn, 0)} m — SIRGAS 2000 / UTM ${spec.zone}${spec.hemisphere} (EPSG:${spec.epsg})`],
    ['Planta de referência', `${spec.title} ${spec.draft ? '(prévia, não emitida)' : `${revLabel(spec.revision)}, emitida em ${formatDate(spec.issueDate)}`}`],
    ['Responsável técnico', spec.responsibleCrea ? `${spec.responsibleName} — ${spec.responsibleCrea}` : spec.responsibleName],
  ];
  const labelW = 38;
  const identTop = wr.y;
  for (const [label, value] of ident) {
    const parts = c.wrap(value, 8.5, CW - labelW - 3);
    const rowH = Math.max(1, parts.length) * 4.1 + 1.6;
    c.rect(MX, wr.y, labelW, rowH, { fill: rgb(0.95, 0.95, 0.95) });
    c.text(label, MX + 1.5, wr.y + 1.3, 7.5, { bold: true, color: GRAY });
    parts.forEach((p, i) => c.text(p, MX + labelW + 2, wr.y + 1.2 + i * 4.1, 8.5));
    c.line(MX, wr.y + rowH, W - MX, wr.y + rowH, { color: LINE, width: 0.15 });
    wr.y += rowH;
  }
  c.rect(MX, identTop, CW, wr.y - identTop, { stroke: LINE, width: 0.2 });
  wr.y += 3;

  // ── 1. Objetivo ──
  wr.heading('1. OBJETIVO');
  wr.paragraph(
    `Caracterizar o relevo ${areas.length > 1 ? `das ${areas.length} áreas` : 'da área'} do empreendimento ${spec.enterprise.name} — altitudes, declividade, classes de relevo e orientação das vertentes — e identificar as porções com restrição de uso em função da declividade previstas na Lei Federal nº 12.651/2012 (Código Florestal), como subsídio ao planejamento do uso do solo e aos processos de licenciamento e regularização ambiental.`,
  );

  // ── 2. Figura ──
  wr.heading('2. MAPA DO RELEVO');
  wr.ensure(box.h + 22);
  box.y = wr.y;
  c = wr.c;
  const proj = paperProjection(center, scale, box);
  c.page.drawImage(mapImage, { x: box.x * PT, y: (H - box.y - box.h) * PT, width: box.w * PT, height: box.h * PT });
  c.clipTo(box.x, box.y, box.w, box.h, () => {
    drawContours(c, lines, proj, 7);
    for (const a of areas) {
      const d = a.geometry.coordinates.map((ring) => `M ${ring.map((p) => proj.project(p as LngLat).map((v) => v.toFixed(3)).join(' ')).join(' L ')} Z`).join(' ');
      c.path(d, { stroke: WHITE, width: 0.9, strokeOpacity: 0.8 });
      c.path(d, { stroke: hex(a.color), width: 0.45 });
    }
    for (const a of areas) {
      const ring = (a.geometry.coordinates[0] as LngLat[]).map((p) => proj.project(p));
      const cx = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
      const cy = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
      c.label(a.name, cx, cy - 1.5, 6.5, { bold: true, align: 'center' });
    }
  });
  // Norte e escala
  c.rect(box.x + box.w - 10, box.y + 3, 7, 10, { fill: WHITE, opacity: 0.85 });
  c.path(`M ${box.x + box.w - 6.5} ${box.y + 4.2} L ${box.x + box.w - 4.4} ${box.y + 10.4} L ${box.x + box.w - 6.5} ${box.y + 9} Z`, { fill: BLACK });
  c.path(`M ${box.x + box.w - 6.5} ${box.y + 4.2} L ${box.x + box.w - 8.6} ${box.y + 10.4} L ${box.x + box.w - 6.5} ${box.y + 9} Z`, { fill: WHITE, stroke: BLACK, width: 0.15 });
  c.text('N', box.x + box.w - 6.5, box.y + 10.6, 6, { bold: true, align: 'center' });
  c.rect(box.x, box.y, box.w, box.h, { stroke: BLACK, width: 0.3 });
  wr.y = box.y + box.h + 2;
  // Legenda da figura
  const ly = wr.y;
  if (hypsometric) {
    const barW = 50;
    for (let i = 0; i < 40; i++) c.rect(MX + (barW * i) / 40, ly, barW / 40 + 0.05, 2.8, { fill: rampColor(i / 39), opacity: 0.85 });
    c.rect(MX, ly, barW, 2.8, { stroke: GRAY, width: 0.15 });
    c.text(`${nf(grid.min, 0)} m`, MX, ly + 3.8, 6.5);
    c.text(`${nf(grid.max, 0)} m`, MX + barW, ly + 3.8, 6.5, { align: 'right' });
    c.text('Altitude', MX + barW / 2, ly + 3.8, 6.5, { align: 'center', color: GRAY });
  }
  const lx = MX + (hypsometric ? 58 : 0);
  c.line(lx, ly + 1, lx + 6, ly + 1, { color: ACCENT, width: 0.3 });
  c.text(`Curva mestra (a cada ${nf(interval * 5, 0)} m)`, lx + 8, ly, 6.5);
  c.line(lx, ly + 5, lx + 6, ly + 5, { color: ACCENT, width: 0.12 });
  c.text(`Curva de nível (equidistância ${nf(interval, 0)} m)`, lx + 8, ly + 4, 6.5);
  c.line(lx + 62, ly + 1, lx + 68, ly + 1, { color: hex(areas[0].color), width: 0.45 });
  c.text('Limite da área', lx + 70, ly, 6.5);
  wr.y = ly + 9;
  wr.paragraph(
    `Figura 1 — Relevo ${areas.length > 1 ? 'das áreas' : 'da área'} com curvas de nível${hypsometric ? ' e cores por altitude' : ''} sobre sombreamento do terreno. Escala aproximada 1:${scale.toLocaleString('pt-BR')}. Referência viária: © colaboradores do OpenStreetMap.`,
    { size: 7.5, color: GRAY },
  );

  // ── 3. Dados e metodologia ──
  wr.heading('3. DADOS E METODOLOGIA');
  wr.bullet(`Altitudes: modelo digital de elevação SRTM (NASA), distribuído pelo projeto Terrain Tiles (AWS Open Data), com resolução espacial de cerca de 30 m e altitudes ortométricas aproximadas (geoide EGM96). Grade amostrada com tamanho médio de célula de ${nf(reliefs[0]?.cellSizeM ?? 30, 1)} m, suavizada por média móvel 3×3.`);
  wr.bullet('Limites das áreas: polígonos cadastrados no sistema, na mesma versão usada na planta de referência; superfícies calculadas no elipsoide (geodésicas), SIRGAS 2000.');
  wr.bullet('Declividade: método de Horn (diferenças finitas em vizinhança 3×3), expressa em porcentagem; 100% corresponde a 45°.');
  wr.bullet('Classes de relevo: Sistema Brasileiro de Classificação de Solos (EMBRAPA) — plano (0 a 3%), suave ondulado (3 a 8%), ondulado (8 a 20%), forte ondulado (20 a 45%), montanhoso (45 a 75%) e escarpado (acima de 75%).');
  wr.bullet('Orientação das vertentes: direção de maior descida de cada célula com declividade a partir de 3%, agrupada em oito setores; não é informada quando menos de 20% da área tem inclinação.');
  wr.bullet(`Restrições legais: Lei Federal nº 12.651/2012 — art. 11 (uso restrito entre ${RESTRICTED_MIN_DEG}° e ${APP_MIN_DEG}°, ou ${nf(degToPct(RESTRICTED_MIN_DEG), 1)}% a 100%) e art. 4º, inciso V (APP nas encostas com declividade superior a ${APP_MIN_DEG}°).`);
  wr.bullet('As superfícies por classe são proporcionais ao número de células de altitude cujo centro está dentro de cada área.');

  // ── 4. Resultados ──
  wr.heading('4. RESULTADOS');
  wr.table({
    title: 'Quadro 1 — Síntese do relevo por área',
    columns: [
      { label: 'Área', width: 34 }, { label: 'Sup. (ha)', width: 16, align: 'right' }, { label: 'Alt. mín. (m)', width: 17, align: 'right' },
      { label: 'Alt. média (m)', width: 18, align: 'right' }, { label: 'Alt. máx. (m)', width: 17, align: 'right' }, { label: 'Amplitude (m)', width: 18, align: 'right' },
      { label: 'Decliv. média', width: 17, align: 'right' }, { label: 'Decliv. máx.', width: 16, align: 'right' }, { label: 'Vertentes', width: 17 },
    ],
    rows: reliefs.map((r) => [r.name, ha(r.areaHa), nf(r.minAlt, 0), nf(r.meanAlt, 0), nf(r.maxAlt, 0), nf(r.amplitude, 0), pct(r.slopeMeanPct), pct(r.slopeMaxPct), r.aspect ?? '—']),
  });
  const missing = areas.filter((a) => !reliefs.some((r) => r.areaId === a.areaId));
  if (missing.length) wr.paragraph(`Sem células de altitude no interior (área menor que a resolução dos dados): ${missing.map((a) => a.name).join(', ')}.`, { size: 7.5, color: GRAY });

  reliefs.forEach((r, i) => {
    wr.ensure(70);
    wr.subheading(`4.${i + 1}. ${r.name}`);
    wr.paragraph(describe(r));
    if (r.lowSample) wr.paragraph(`Atenção: a área contém apenas ${r.cells} células de altitude (cerca de ${nf(r.cellSizeM, 0)} m cada); os resultados são apenas indicativos e devem ser confirmados por levantamento planialtimétrico.`, { size: 7.5, color: rgb(0.7, 0.3, 0.05) });
    wr.table({
      title: `Quadro ${i + 2} — Classes de declividade e relevo — ${r.name}`,
      columns: [{ label: 'Relevo (EMBRAPA)', width: 40 }, { label: 'Declividade', width: 30 }, { label: 'Área (ha)', width: 24, align: 'right' }, { label: 'Participação', width: 22, align: 'right' }, { label: '', width: 54 }],
      rows: r.classes.map((k) => [k.label, k.range, ha(k.areaHa), pct(k.pct), '']),
    });
    // Barras de participação na última coluna do quadro (desenhadas sobre as linhas já traçadas)
    const t0 = wr.y - 2 - 1 - r.classes.length * 3.6;
    const barX = MX + (CW * 116) / 170 + 1;
    const barMax = (CW * 54) / 170 - 2;
    r.classes.forEach((k, j) => {
      if (k.pct <= 0) return;
      wr.c.rect(barX, t0 + j * 3.6 + 0.9, Math.max(0.3, (barMax * k.pct) / 100), 1.8, { fill: ACCENT, opacity: 0.75 });
    });
  });

  // ── 5. Restrições legais ──
  wr.heading('5. DECLIVIDADE E RESTRIÇÕES LEGAIS');
  wr.table({
    title: `Quadro ${reliefs.length + 2} — Faixas de declividade com restrição (Lei nº 12.651/2012)`,
    columns: [
      { label: 'Área', width: 46 }, { label: `${RESTRICTED_MIN_DEG}° a ${APP_MIN_DEG}° (ha)`, width: 26, align: 'right' }, { label: '% da área', width: 18, align: 'right' },
      { label: `Acima de ${APP_MIN_DEG}° (ha)`, width: 26, align: 'right' }, { label: '% da área', width: 18, align: 'right' },
    ],
    rows: reliefs.map((r) => [r.name, ha(r.restrictedHa), pct(r.restrictedPct), ha(r.appHa), pct(r.appPct)]),
  });
  const appAreas = reliefs.filter((r) => r.appHa > 0);
  const restrictedAreas = reliefs.filter((r) => r.restrictedHa > 0);
  wr.paragraph(
    appAreas.length
      ? `Foram identificadas porções com declividade superior a ${APP_MIN_DEG}° em ${appAreas.map((r) => `${r.name} (${ha(r.appHa)} ha)`).join(', ')}. Pelo art. 4º, inciso V, da Lei nº 12.651/2012, as encostas ou partes destas com declividade superior a ${APP_MIN_DEG}°, equivalente a 100% na linha de maior declive, são Áreas de Preservação Permanente; recomenda-se a delimitação precisa em campo.`
      : `Na resolução dos dados utilizados, não foram identificadas encostas com declividade superior a ${APP_MIN_DEG}° (APP pelo art. 4º, inciso V, da Lei nº 12.651/2012).`,
  );
  wr.paragraph(
    restrictedAreas.length
      ? `Há porções com declividade entre ${RESTRICTED_MIN_DEG}° e ${APP_MIN_DEG}° em ${restrictedAreas.map((r) => `${r.name} (${ha(r.restrictedHa)} ha)`).join(', ')}. Nessas áreas, pelo art. 11 da mesma lei, são permitidos o manejo florestal sustentável e as atividades agrossilvipastoris, bem como a manutenção da infraestrutura física associada, observadas as boas práticas agronômicas, sendo vedada a conversão de novas áreas, excetuadas as hipóteses de utilidade pública e interesse social.`
      : `Não foram identificadas porções com declividade entre ${RESTRICTED_MIN_DEG}° e ${APP_MIN_DEG}° (uso restrito pelo art. 11 da Lei nº 12.651/2012).`,
  );
  wr.paragraph('Este relatório não avalia as APPs de topo de morro, montes, montanhas e serras (art. 4º, inciso IX), que dependem da delimitação da elevação e de sua base em área mais ampla que a do empreendimento, nem as demais categorias de APP (cursos d’água, nascentes, veredas etc.).', { size: 7.5, color: GRAY });

  // ── 6. Limitações ──
  wr.heading('6. LIMITAÇÕES');
  wr.bullet(`${RELIEF_SOURCE}.`);
  wr.bullet('A resolução de cerca de 30 m suaviza taludes, ravinas, cortes e aterros menores que a célula; declividades locais podem ser maiores que as apresentadas. Áreas pequenas têm poucas células e resultados apenas indicativos.');
  wr.bullet('O modelo SRTM representa a superfície no ano 2000 e pode incluir a altura da vegetação densa e de edificações; alterações posteriores do terreno não estão representadas.');
  wr.bullet('Para projetos de engenharia, terraplenagem e delimitação de APP em campo, recomenda-se levantamento planialtimétrico cadastral.');

  // ── 7. Responsável técnico ──
  // Título junto com a assinatura (não fica sozinho no pé da página)
  wr.ensure(58);
  wr.heading('7. RESPONSÁVEL TÉCNICO');
  const place = spec.enterprise.city ? `${spec.enterprise.city}${spec.enterprise.state ? `/${spec.enterprise.state}` : ''}, ` : '';
  wr.paragraph(`${place}${longDate(spec.issueDate)}.`);
  wr.y += 16;
  c = wr.c;
  c.line(W / 2 - 45, wr.y, W / 2 + 45, wr.y, { width: 0.25 });
  c.text(spec.responsibleName, W / 2, wr.y + 2, 9, { bold: true, align: 'center', maxWidth: 100 });
  if (spec.responsibleCrea) c.text(spec.responsibleCrea, W / 2, wr.y + 6.5, 8.5, { align: 'center' });
  c.text('Responsável técnico', W / 2, wr.y + (spec.responsibleCrea ? 11 : 6.5), 8, { align: 'center', color: GRAY });
  wr.y += spec.responsibleCrea ? 17 : 12.5;
  c.text('ART nº ____________________________', W / 2, wr.y, 8.5, { align: 'center' });
  wr.y += 6;

  // ── Rodapé, marca d'água e numeração ──
  const total = wr.pages.length;
  wr.pages.forEach((page, i) => {
    const pc = new Canvas(page, FRAME, font, bold);
    pc.line(MX, 285, W - MX, 285, { color: LINE, width: 0.2 });
    pc.text(`${spec.organizationName} · ${spec.title} ${spec.draft ? '(prévia)' : revLabel(spec.revision)} · ${formatDate(spec.issueDate)}`, MX, 287, 6.5, { color: GRAY, maxWidth: CW - 30 });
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

  return doc.save();
}

/** Texto descritivo do relevo de uma área. */
export function describe(r: AreaRelief) {
  const top = r.classes.find((k) => k.label === r.predominant);
  const parts = [
    `A área ${r.name}, com ${ha(r.areaHa)} ha, apresenta relevo predominantemente ${r.predominant.toLowerCase()}${top ? ` (${pct(top.pct)} da superfície, declividade de ${top.range})` : ''}.`,
    `As altitudes variam de ${nf(r.minAlt, 0)} m a ${nf(r.maxAlt, 0)} m (amplitude de ${nf(r.amplitude, 0)} m), com média de ${nf(r.meanAlt, 0)} m.`,
    `A declividade média é de ${pct(r.slopeMeanPct)} e a máxima, de ${pct(r.slopeMaxPct)}.`,
    r.aspect ? `As vertentes estão voltadas predominantemente para o ${r.aspect}.` : 'A área é essencialmente plana, sem orientação predominante de vertentes.',
  ];
  return parts.join(' ');
}
