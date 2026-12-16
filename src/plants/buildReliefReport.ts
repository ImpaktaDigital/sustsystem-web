import { rgb } from 'pdf-lib';
import { segment, type LngLat } from '../lib/geodesy';
import { toUtm } from '../lib/crs';
import { drawContours, hex, nf, rampColor, type PlantSpec } from './buildPlantPdf';
import { paperProjection } from './layout';
import { renderBasemap } from './renderMap';
import {
  APP_MIN_DEG, autoInterval, contours, degToPct, fetchElevationGrid, RELIEF_SOURCE, reliefOfAreas, RESTRICTED_MIN_DEG, type AreaRelief,
} from './relief';
import {
  BASE_REFERENCES, CW, drawFigureNorth, drawFigureScaleBar, finish, ha, identRows, MX, pct, placeFigure, reportFileName, reportScale, signature, startReport, WHITE,
} from './reportKit';

/**
 * Relatório técnico de caracterização do relevo (A4 retrato) das áreas de uma planta de relevo: altitudes, declividade
 * (método de Horn), classes de relevo da EMBRAPA, orientação das vertentes e faixas com restrição pela Lei 12.651/2012.
 * Os números saem do mesmo cálculo do quadro de relevo da planta.
 */

const ACCENT = rgb(0.52, 0.33, 0.16);
const GRAY = rgb(0.42, 0.42, 0.42);
const DOC_TITLE = 'Relatório técnico de caracterização do relevo';

export const reliefReportFileName = (spec: Pick<PlantSpec, 'revision' | 'enterprise' | 'draft'>) => reportFileName(spec, 'relatorio-relevo');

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
  const boxW = CW;
  const boxH = 112;
  const scale = reportScale(widthM, heightM, boxW, boxH);
  const local = paperProjection(center, scale, { x: 0, y: 0, w: boxW, h: boxH });
  const corners = [local.unproject([0, 0]), local.unproject([boxW, boxH])];
  onProgress?.('Carregando as altitudes do terreno…');
  const grid = await fetchElevationGrid([corners[0][0], corners[1][1], corners[1][0], corners[0][1]]);
  const interval = spec.relief?.interval ?? autoInterval(grid.min, grid.max);
  const hypsometric = spec.relief?.hypsometric ?? true;
  onProgress?.('Traçando as curvas de nível…');
  const lines = contours(grid, interval);
  onProgress?.('Carregando o mapa do relevo…');
  const dpi = 170;
  const map = await renderBasemap({
    center, zoom: local.zoomForDpi(dpi), widthMm: boxW, heightMm: boxH, dpi, basemap: 'streets',
    relief: { min: grid.min, max: grid.max, hypsometric },
  });

  onProgress?.('Montando o relatório…');
  const { doc, wr } = await startReport(spec, { title: DOC_TITLE, titleLines: ['RELATÓRIO TÉCNICO DE', 'CARACTERIZAÇÃO DO RELEVO'], accent: ACCENT });
  const mapImage = await doc.embedJpg(map.jpeg);
  let c = wr.c;

  // ── Identificação ──
  const [ce, cn] = toUtm(center, spec.zone, spec.hemisphere);
  wr.keyValues(identRows(spec, [['Coordenadas centrais', `E ${nf(ce, 0)} m · N ${nf(cn, 0)} m`]]));

  // ── 1. Objetivo ──
  wr.heading('1. OBJETIVO');
  wr.paragraph(
    `Caracterizar o relevo ${areas.length > 1 ? `das ${areas.length} áreas` : 'da área'} do empreendimento ${spec.enterprise.name} — altitudes, declividade, classes de relevo e orientação das vertentes — e identificar as porções com restrição de uso em função da declividade previstas na Lei Federal nº 12.651/2012 (Código Florestal), como subsídio ao planejamento do uso do solo e aos processos de licenciamento e regularização ambiental.`,
  );

  // ── 2. Figura ──
  wr.heading('2. MAPA DO RELEVO', boxH + 16);
  const fig = placeFigure(wr, mapImage, center, scale, boxH);
  const { box, proj } = fig;
  c = fig.c;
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
  drawFigureNorth(c, box);
  drawFigureScaleBar(c, box, scale);
  c.rect(box.x, box.y, box.w, box.h, { stroke: rgb(0.1, 0.1, 0.1), width: 0.3 });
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
    `Figura ${wr.nextFigure()} — Relevo ${areas.length > 1 ? 'das áreas' : 'da área'} com curvas de nível${hypsometric ? ' e cores por altitude' : ''} sobre sombreamento do terreno. Escala 1:${scale.toLocaleString('pt-BR')} na impressão em A4. Referência viária: © colaboradores do OpenStreetMap.`,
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
    title: `Quadro ${wr.nextTable()} — Síntese do relevo por área`,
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
    const rowsTop = wr.table({
      title: `Quadro ${wr.nextTable()} — Classes de declividade e relevo — ${r.name}`,
      columns: [{ label: 'Relevo (EMBRAPA)', width: 40 }, { label: 'Declividade', width: 30 }, { label: 'Área (ha)', width: 24, align: 'right' }, { label: 'Participação', width: 22, align: 'right' }, { label: '', width: 54 }],
      rows: r.classes.map((k) => [k.label, k.range, ha(k.areaHa), pct(k.pct), '']),
    });
    // Barras de participação na última coluna do quadro (desenhadas sobre as linhas já traçadas)
    const barX = MX + (CW * 116) / 170 + 1;
    const barMax = (CW * 54) / 170 - 2;
    r.classes.forEach((k, j) => {
      if (k.pct <= 0) return;
      wr.c.rect(barX, rowsTop + j * 3.6 + 0.9, Math.max(0.3, (barMax * k.pct) / 100), 1.8, { fill: ACCENT, opacity: 0.75 });
    });
  });

  // ── 5. Restrições legais ──
  wr.heading('5. DECLIVIDADE E RESTRIÇÕES LEGAIS');
  wr.table({
    title: `Quadro ${wr.nextTable()} — Faixas de declividade com restrição (Lei nº 12.651/2012)`,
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

  // ── 7. Referências ──
  wr.heading('7. REFERÊNCIAS NORMATIVAS');
  [
    'Lei Federal nº 12.651/2012 (Código Florestal) — art. 4º, inciso V (APP em encostas acima de 45°) e art. 11 (áreas de uso restrito entre 25° e 45°).',
    'EMBRAPA — Sistema Brasileiro de Classificação de Solos: classes de relevo por declividade.',
    ...BASE_REFERENCES,
    'ABNT NBR 13133 — Execução de levantamento topográfico (referência para o levantamento planialtimétrico recomendado).',
  ].forEach((r) => wr.bullet(r));

  signature(wr, spec, 8);
  return finish(wr, spec, 'Relatório de relevo');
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
