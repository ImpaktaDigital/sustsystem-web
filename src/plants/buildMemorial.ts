import { rgb } from 'pdf-lib';
import { toDms, toUtm } from '../lib/crs';
import { segment, type LngLat } from '../lib/geodesy';
import { formatAzimuth } from '../pages/editor/VertexTable';
import { BLACK, hex, nf, type PlantSpec } from './buildPlantPdf';
import { paperProjection } from './layout';
import { renderBasemap } from './renderMap';
import {
  BASE_REFERENCES, CW, drawFigureNorth, drawFigureScaleBar, finish, formatDate, ha, identRows, placeFigure, reportFileName, reportScale, signature, startReport, WHITE,
} from './reportKit';

/**
 * Memorial descritivo das áreas da planta de delimitação (A4 retrato): quadro de áreas, descrição perimétrica de cada área
 * (vértice inicial, azimutes, distâncias e coordenadas, no modelo usado em registro de imóveis e regularização ambiental),
 * quadro analítico dos vértices, croqui, elementos e linhas representados, metodologia, limitações e responsabilidade técnica.
 * Os vértices têm os mesmos nomes da planta (V1, V2... ou A1, B1... com mais de uma área com quadro).
 */

const ACCENT = rgb(0.12, 0.42, 0.3);
const GRAY = rgb(0.42, 0.42, 0.42);
const DOC_TITLE = 'Memorial descritivo';

export const memorialFileName = (spec: Pick<PlantSpec, 'revision' | 'enterprise' | 'draft'>) => reportFileName(spec, 'memorial-descritivo');

const openRing = (coords: number[][]) => {
  const r = coords.map(([x, y]) => [x, y] as LngLat);
  if (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r.pop();
  return r;
};
const m2 = (v: number) => `${nf(v, 2)} m²`;

/** Áreas descritas e o prefixo dos vértices, iguais aos da planta. */
export function memorialAreas(spec: Pick<PlantSpec, 'areas'>) {
  const areas = [...spec.areas].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const withTable = areas.filter((a) => a.vertexTable);
  const list = withTable.length ? withTable : areas;
  return list.map((area, i) => ({ area, prefix: list.length > 1 ? String.fromCharCode(65 + (i % 26)) : 'V' }));
}

/** Texto da descrição perimétrica de um anel (vértice inicial → ... → volta ao inicial). */
export function perimeterText(ring: LngLat[], names: string[], zone: number, hemisphere: 'N' | 'S') {
  const coord = (p: LngLat) => {
    const [e, n] = toUtm(p, zone, hemisphere);
    return `N ${nf(n, 3)} m e E ${nf(e, 3)} m`;
  };
  const parts = [`Inicia-se a descrição deste perímetro no vértice ${names[0]}, de coordenadas ${coord(ring[0])}`];
  ring.forEach((p, j) => {
    const next = (j + 1) % ring.length;
    const seg = segment(p, ring[next]);
    const to = next === 0 ? `até o vértice ${names[0]}, ponto inicial da descrição deste perímetro` : `até o vértice ${names[next]}, de coordenadas ${coord(ring[next])}`;
    parts.push(`deste, segue com azimute de ${formatAzimuth(seg.azimuth)} e distância de ${nf(seg.distanceM, 2)} m ${to}`);
  });
  return `${parts.join('; ')}.`;
}

/** Gera o PDF do memorial. `onProgress` recebe mensagens para exibir ao usuário. */
export async function buildMemorial(spec: PlantSpec, onProgress?: (msg: string) => void): Promise<Uint8Array> {
  const areas = [...spec.areas].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  if (!areas.length) throw new Error('A planta não tem áreas para o memorial descritivo.');
  const described = memorialAreas(spec);
  const mc = spec.zone * 6 - 183;

  // Croqui: todas as áreas descritas com os vértices numerados, no fundo da planta
  const pts = described.flatMap(({ area }) => area.geometry.coordinates[0] as LngLat[]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const center: LngLat = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const widthM = segment([Math.min(...xs), center[1]], [Math.max(...xs), center[1]]).distanceM;
  const heightM = segment([center[0], Math.min(...ys)], [center[0], Math.max(...ys)]).distanceM;
  const boxH = 120;
  const scale = reportScale(Math.max(widthM, 20), Math.max(heightM, 20), CW, boxH, 1.3);
  const local = paperProjection(center, scale, { x: 0, y: 0, w: CW, h: boxH });
  onProgress?.('Carregando a imagem do croqui…');
  const bg = await renderBasemap({ center, zoom: local.zoomForDpi(170), widthMm: CW, heightMm: boxH, dpi: 170, basemap: spec.basemap });

  onProgress?.('Montando o memorial descritivo…');
  const { doc, wr } = await startReport(spec, { title: DOC_TITLE, titleLines: ['MEMORIAL DESCRITIVO'], accent: ACCENT });
  const img = await doc.embedJpg(bg.jpeg);
  const total = areas.reduce((s, a) => s + a.areaM2, 0);
  wr.keyValues(identRows(spec, [
    ['Áreas descritas', described.map(({ area }) => area.name).join('; ')],
    ['Superfície total', `${ha(total / 10_000)} ha (${m2(total)})${areas.length > 1 ? ` — soma das ${areas.length} áreas da planta` : ''}`],
  ]));

  let sec = 0;
  wr.heading(`${++sec}. OBJETIVO`);
  wr.paragraph(`Descrever os limites ${described.length > 1 ? 'das áreas' : 'da área'} do empreendimento ${spec.enterprise.name} representad${described.length > 1 ? 'as' : 'a'} na ${spec.title.toLowerCase()} ${spec.draft ? '(prévia)' : revLabelOf(spec)}, por meio das coordenadas dos vértices, azimutes e distâncias, com a superfície e o perímetro de cada área, para instrução de processos de licenciamento e regularização ambiental, do Cadastro Ambiental Rural e de procedimentos de registro.`);

  // ── Quadro de áreas ──
  wr.heading(`${++sec}. QUADRO DE ÁREAS`);
  wr.table({
    title: `Quadro ${wr.nextTable()} — Áreas representadas na planta`,
    columns: [
      { label: 'Área', width: 46, wrap: true }, { label: 'Tipo', width: 32, wrap: true }, { label: 'Versão', width: 18 },
      { label: 'Superfície (m²)', width: 26, align: 'right' }, { label: 'Superfície (ha)', width: 22, align: 'right' }, { label: 'Perímetro (m)', width: 22, align: 'right' }, { label: 'Vért.', width: 10, align: 'right' },
    ],
    rows: [
      ...areas.map((a) => [a.name, a.typeName, `V${a.version}${a.validated ? ' (validada)' : ' *'}`, nf(a.areaM2, 2), ha(a.areaM2 / 10_000), nf(a.perimeterM, 2), String(a.vertexCount)]),
      ['Total', '', '', nf(total, 2), ha(total / 10_000), '', ''],
    ],
  }, 6.8);
  if (areas.some((a) => !a.validated)) wr.paragraph('* Versão ainda não validada tecnicamente no sistema.', { size: 7.5, color: GRAY });

  // ── Croqui ──
  wr.heading(`${++sec}. CROQUI DE LOCALIZAÇÃO DOS VÉRTICES`, boxH + 16);
  const fig = placeFigure(wr, img, center, scale, boxH);
  fig.c.clipTo(fig.box.x, fig.box.y, fig.box.w, fig.box.h, () => {
    for (const { area } of described) {
      const d = area.geometry.coordinates.map((ring) => `M ${ring.map((p) => fig.proj.project(p as LngLat).map((v) => v.toFixed(3)).join(' ')).join(' L ')} Z`).join(' ');
      fig.c.path(d, { fill: hex(area.color), fillOpacity: 0.2, stroke: WHITE, width: 0.8, strokeOpacity: 0.75 });
      fig.c.path(d, { stroke: hex(area.color), width: 0.4 });
    }
    for (const { area, prefix } of described) {
      const ring = openRing(area.geometry.coordinates[0]);
      const xy = ring.map((p) => fig.proj.project(p));
      const cx = xy.reduce((s, p) => s + p[0], 0) / xy.length;
      const cy = xy.reduce((s, p) => s + p[1], 0) / xy.length;
      // Com muitos vértices próximos, numera só os que não se sobrepõem (todos constam no quadro analítico)
      const placed: Array<[number, number]> = [];
      xy.forEach(([x, y], j) => {
        fig.c.path(`M ${x - 0.55} ${y} A 0.55 0.55 0 1 0 ${x + 0.55} ${y} A 0.55 0.55 0 1 0 ${x - 0.55} ${y} Z`, { fill: WHITE, stroke: hex(area.color), width: 0.25 });
        if (placed.some(([px, py]) => Math.hypot(px - x, py - y) < 4)) return;
        placed.push([x, y]);
        const dx = x - cx, dy = y - cy;
        const len = Math.hypot(dx, dy) || 1;
        fig.c.label(`${prefix}${j + 1}`, x + (dx / len) * 2.4, y + (dy / len) * 2.4 - 1, 5.5, { bold: true, align: dx < 0 ? 'right' : 'left' });
      });
      fig.c.label(area.name, cx, cy - 1, 6.5, { bold: true, align: 'center' });
    }
  });
  drawFigureNorth(fig.c, fig.box);
  drawFigureScaleBar(fig.c, fig.box, scale);
  fig.c.rect(fig.box.x, fig.box.y, fig.box.w, fig.box.h, { stroke: BLACK, width: 0.3 });
  wr.y = fig.box.y + fig.box.h + 2;
  wr.caption(`Figura ${wr.nextFigure()} — Croqui das áreas descritas com os vértices numerados como na planta. Escala 1:${scale.toLocaleString('pt-BR')} na impressão em A4. Fundo: ${bg.basemap === 'satellite' ? 'Esri World Imagery' : '© colaboradores do OpenStreetMap'}.`);

  // ── Descrição perimétrica ──
  wr.heading(`${++sec}. DESCRIÇÃO PERIMÉTRICA`);
  described.forEach(({ area, prefix }, i) => {
    const ring = openRing(area.geometry.coordinates[0]);
    const names = ring.map((_, j) => `${prefix}${j + 1}`);
    wr.subheading(`${sec}.${i + 1}. ${area.name}`);
    wr.keyValues([
      ['Tipo de área', area.typeName],
      ['Superfície', `${ha(area.areaM2 / 10_000)} ha (${m2(area.areaM2)})`],
      ['Perímetro', `${nf(area.perimeterM, 2)} m`],
      ['Vértices', `${ring.length} (${names[0]} a ${names[names.length - 1]})`],
    ], 36);
    wr.paragraph(perimeterText(ring, names, spec.zone, spec.hemisphere), { size: 8.5 });
    const holes = area.geometry.coordinates.slice(1).map(openRing);
    holes.forEach((h, k) => {
      const hn = h.map((_, j) => `${prefix}R${k + 1}-${j + 1}`);
      wr.paragraph(`Excluída da superfície acima a área interna (recorte) ${k + 1}, assim descrita: ${perimeterText(h, hn, spec.zone, spec.hemisphere)}`, { size: 8.5 });
    });
    wr.paragraph(`Todas as coordenadas aqui descritas estão georreferenciadas ao Sistema Geodésico Brasileiro, tendo como datum o SIRGAS 2000, e encontram-se representadas no sistema UTM, referenciadas ao meridiano central ${mc}° WGr, fuso ${spec.zone}${spec.hemisphere}. Os azimutes, as distâncias, a área e o perímetro foram calculados no elipsoide GRS80 (valores geodésicos).`, { size: 8, color: GRAY });

    wr.table({
      title: `Quadro ${wr.nextTable()} — Quadro analítico dos vértices — ${area.name}`,
      columns: [
        { label: 'Vértice', width: 13 }, { label: 'Latitude', width: 27 }, { label: 'Longitude', width: 27 }, { label: 'E (m)', width: 22, align: 'right' },
        { label: 'N (m)', width: 24, align: 'right' }, { label: 'Vante', width: 12 }, { label: 'Azimute', width: 20, align: 'right' }, { label: 'Distância (m)', width: 20, align: 'right' },
      ],
      rows: [
        ...ring.map((p, j) => {
          const [e, n] = toUtm(p, spec.zone, spec.hemisphere);
          const next = (j + 1) % ring.length;
          const seg = segment(p, ring[next]);
          return [names[j], toDms(p[1], 'lat'), toDms(p[0], 'lng'), nf(e, 3), nf(n, 3), names[next], formatAzimuth(seg.azimuth), nf(seg.distanceM, 2)];
        }),
        ...holes.flatMap((h, k) => h.map((p, j) => {
          const [e, n] = toUtm(p, spec.zone, spec.hemisphere);
          const next = (j + 1) % h.length;
          const seg = segment(p, h[next]);
          return [`${prefix}R${k + 1}-${j + 1}`, toDms(p[1], 'lat'), toDms(p[0], 'lng'), nf(e, 3), nf(n, 3), `${prefix}R${k + 1}-${next + 1}`, formatAzimuth(seg.azimuth), nf(seg.distanceM, 2)];
        })),
      ],
    }, 6.3);
  });

  // ── Elementos e linhas ──
  if (spec.elements.length || spec.lines.length) {
    wr.heading(`${++sec}. ELEMENTOS E LINHAS REPRESENTADOS`);
    if (spec.elements.length) {
      wr.table({
        title: `Quadro ${wr.nextTable()} — Elementos pontuais`,
        columns: [{ label: 'Elemento', width: 34, wrap: true }, { label: 'Tipo', width: 30, wrap: true }, { label: 'Especificação', width: 40, wrap: true }, { label: 'E (m)', width: 22, align: 'right' }, { label: 'N (m)', width: 24, align: 'right' }, { label: 'Cód.', width: 10, align: 'center' }],
        rows: [...spec.elements].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)).map((e) => {
          const [x, y] = toUtm([e.longitude, e.latitude], spec.zone, spec.hemisphere);
          return [e.name, e.typeName, e.specification || '—', nf(x, 2), nf(y, 2), e.code];
        }),
      }, 6.5);
    }
    if (spec.lines.length) {
      wr.table({
        title: `Quadro ${wr.nextTable()} — Linhas (divisas, cercas, redes, acessos e outras)`,
        columns: [{ label: 'Linha', width: 50, wrap: true }, { label: 'Tipo', width: 50, wrap: true }, { label: 'Vértices', width: 20, align: 'right' }, { label: 'Comprimento (m)', width: 30, align: 'right' }],
        rows: [...spec.lines].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)).map((l) => [l.name, l.typeName, String(l.coordinates.length), nf(l.lengthM, 2)]),
      }, 6.5);
    }
  }

  // ── Metodologia ──
  wr.heading(`${++sec}. METODOLOGIA E PRECISÃO`);
  wr.bullet(`Geometrias: polígonos das áreas cadastrados no sistema, na ${spec.versionSource === 'validated' ? 'última versão validada tecnicamente' : 'versão atual'} de cada área, as mesmas da planta de referência (versões imutáveis, rastreáveis no histórico).`);
  wr.bullet('Coordenadas: geográficas (latitude/longitude) no SIRGAS 2000 e planas na projeção UTM (Gauss-Krüger, elipsoide GRS80), com três casas decimais no metro.');
  wr.bullet('Áreas, perímetros, distâncias e azimutes: calculados sobre o elipsoide (problema geodésico inverso), sem as distorções de escala da projeção UTM. Azimutes contados a partir do norte verdadeiro, no sentido horário.');
  wr.bullet('A precisão posicional dos vértices depende do método de obtenção de cada área (levantamento GNSS em campo, importação de arquivo do levantamento ou vetorização sobre imagem) e deve ser informada pelo responsável técnico quando exigida pelo órgão.');

  wr.heading(`${++sec}. OBSERVAÇÕES`);
  wr.bullet('As confrontações (vizinhos, estradas, cursos d’água) não constam deste memorial e devem ser complementadas, quando exigidas, a partir do levantamento de campo e da documentação do imóvel.');
  wr.bullet('Para alteração de matrícula de imóvel rural, o georreferenciamento deve seguir a Norma Técnica do INCRA e ser certificado no SIGEF (Lei nº 10.267/2001 e Decreto nº 4.449/2002); este memorial não substitui essa certificação.');
  wr.bullet(`Memorial gerado a partir da ${spec.title.toLowerCase()} ${spec.draft ? '(prévia)' : `${revLabelOf(spec)} de ${formatDate(spec.issueDate)}`}; alterações nas áreas exigem nova revisão da planta e do memorial.`);

  wr.heading(`${++sec}. REFERÊNCIAS NORMATIVAS`);
  [
    'Lei Federal nº 6.015/1973 (Registros Públicos) — arts. 176 e 225: identificação do imóvel e descrição georreferenciada dos limites.',
    'Lei Federal nº 10.267/2001 e Decreto nº 4.449/2002 — georreferenciamento de imóveis rurais ao Sistema Geodésico Brasileiro.',
    'Lei Federal nº 12.651/2012 (Código Florestal) — art. 29: Cadastro Ambiental Rural, com identificação do perímetro do imóvel.',
    ...BASE_REFERENCES,
    'ABNT NBR 13133 — Execução de levantamento topográfico.',
  ].forEach((r) => wr.bullet(r));

  signature(wr, spec, ++sec);
  return finish(wr, spec, DOC_TITLE);
}

const revLabelOf = (spec: Pick<PlantSpec, 'revision'>) => `R${String(spec.revision).padStart(2, '0')}`;
