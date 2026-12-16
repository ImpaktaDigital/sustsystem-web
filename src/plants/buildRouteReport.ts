import { rgb } from 'pdf-lib';
import type { RouteData } from '../api/types';
import { toDms, toUtm } from '../lib/crs';
import { formatHa, segment, type LngLat } from '../lib/geodesy';
import { ARRIVAL_TYPES, formatDistance, formatDuration, isGoogleRoute, lastMileM, mainRoads } from '../lib/routing';
import { BLACK, drawPin, drawRoute, hex, nf, ROUTE_BLUE, ROUTE_END, ROUTE_START, type PlantSpec } from './buildPlantPdf';
import { paperProjection } from './layout';
import { renderBasemap } from './renderMap';
import {
  addressOf, BASE_REFERENCES, CW, drawFigureNorth, drawFigureScaleBar, finish, formatDate, identRows, MX, placeFigure, reportFileName, reportScale, signature,
  startReport, WHITE, type Writer,
} from './reportKit';

/**
 * Relatório de localização e acesso ao empreendimento (A4 retrato): coordenadas de referência, mapa de situação, mapa do
 * percurso, roteiro guiado em português (texto e quadro), metodologia, limitações e responsabilidade técnica.
 * Sem percurso (plantas de localização antigas) sai só a parte de localização.
 */

const ACCENT = rgb(0.11, 0.37, 0.75);
const GRAY = rgb(0.42, 0.42, 0.42);
const DOC_TITLE = 'Relatório de localização e acesso';

export const routeReportFileName = (spec: Pick<PlantSpec, 'kind' | 'revision' | 'enterprise' | 'draft'>) =>
  reportFileName(spec, spec.kind === 'ROUTE' ? 'relatorio-localizacao-acesso' : 'relatorio-localizacao');

const bbox = (pts: LngLat[]) => {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [w, s, e, n] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const center: LngLat = [(w + e) / 2, (s + n) / 2];
  return { center, widthM: segment([w, center[1]], [e, center[1]]).distanceM, heightM: segment([center[0], s], [center[0], n]).distanceM };
};

/** Frase do roteiro para leitura: instrução do serviço de rotas + quanto percorrer até a próxima manobra. */
export function stepSentence(route: RouteData, i: number, enterpriseName: string) {
  const st = route.steps[i];
  const last = i === route.steps.length - 1 || ARRIVAL_TYPES.includes(st.type);
  if (last) {
    const lm = lastMileM(route);
    return `Chegada ao empreendimento ${enterpriseName}.${lm > 20 ? ` O ponto de referência do empreendimento fica a cerca de ${formatDistance(lm)} da via mapeada; esse acesso final deve ser confirmado em campo.` : ''}`;
  }
  const text = /[.!?]$/.test(st.instruction) ? st.instruction : `${st.instruction}.`;
  return st.distanceM > 0 ? `${text} Percorra ${formatDistance(st.distanceM)}.` : text;
}

/** Gera o PDF do relatório. `onProgress` recebe mensagens para exibir ao usuário. */
export async function buildRouteReport(spec: PlantSpec, onProgress?: (msg: string) => void): Promise<Uint8Array> {
  const route = spec.kind === 'ROUTE' ? spec.route ?? null : null;
  const areas = [...spec.areas].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const point: LngLat | null = route
    ? route.destination.point
    : spec.enterprise.latitude != null && spec.enterprise.longitude != null ? [spec.enterprise.longitude, spec.enterprise.latitude] : areas.length ? spec.center : null;
  if (!point) throw new Error('O empreendimento não tem localização para o relatório.');

  // Figura do percurso (ou do entorno, sem percurso) e mapa de situação regional
  const routeBoxH = 125;
  const main = route
    ? bbox([...route.geometry, route.origin.point, route.destination.point])
    : bbox([point, ...areas.flatMap((a) => a.geometry.coordinates[0] as LngLat[])]);
  // Folga para A, B e a escala gráfica não ficarem nas bordas da figura
  const mainScale = reportScale(Math.max(main.widthM, 600), Math.max(main.heightM, 400), CW, routeBoxH, 1.4);
  const situationScale = Math.max(250_000, mainScale * 4);
  const withSituation = mainScale <= 250_000;
  const situationBoxH = 80;
  const dpi = 170;
  onProgress?.(route ? 'Carregando o mapa do percurso…' : 'Carregando o mapa de localização…');
  const mainProjLocal = paperProjection(main.center, mainScale, { x: 0, y: 0, w: CW, h: routeBoxH });
  const mainMap = await renderBasemap({ center: main.center, zoom: mainProjLocal.zoomForDpi(dpi), widthMm: CW, heightMm: routeBoxH, dpi, basemap: 'streets' });
  let situationMap: Uint8Array | null = null;
  if (withSituation) {
    onProgress?.('Carregando o mapa de situação…');
    const sp = paperProjection(point, situationScale, { x: 0, y: 0, w: CW, h: situationBoxH });
    situationMap = (await renderBasemap({ center: point, zoom: sp.zoomForDpi(150), widthMm: CW, heightMm: situationBoxH, dpi: 150, basemap: 'streets' })).jpeg;
  }

  onProgress?.('Montando o relatório…');
  const { doc, wr } = await startReport(spec, route
    ? { title: DOC_TITLE, titleLines: ['RELATÓRIO DE LOCALIZAÇÃO E', 'ACESSO AO EMPREENDIMENTO'], accent: ACCENT }
    : { title: 'Relatório de localização', titleLines: ['RELATÓRIO DE LOCALIZAÇÃO', 'DO EMPREENDIMENTO'], accent: ACCENT });
  const mainImg = await doc.embedJpg(mainMap.jpeg);
  const situationImg = situationMap ? await doc.embedJpg(situationMap) : null;

  const [e, n] = toUtm(point, spec.zone, spec.hemisphere);
  wr.keyValues(identRows(spec, [['Coordenadas (UTM)', `E ${nf(e, 2)} m · N ${nf(n, 2)} m (UTM ${spec.zone}${spec.hemisphere})`]]));

  // ── 1. Objetivo ──
  let sec = 0;
  wr.heading(`${++sec}. OBJETIVO`);
  wr.paragraph(
    route
      ? `Apresentar a localização geográfica do empreendimento ${spec.enterprise.name} e o percurso rodoviário de acesso a partir de ${route.origin.label}, com mapa, roteiro descritivo passo a passo e coordenadas de referência, como peça integrante de processos de licenciamento e regularização ambiental e para orientar vistorias, fiscalizações e equipes de campo.`
      : `Apresentar a localização geográfica do empreendimento ${spec.enterprise.name}, com mapa e coordenadas de referência, como peça integrante de processos de licenciamento e regularização ambiental e para orientar vistorias e equipes de campo.`,
  );

  // ── 2. Localização ──
  wr.heading(`${++sec}. LOCALIZAÇÃO DO EMPREENDIMENTO`);
  const address = addressOf(spec.enterprise);
  wr.paragraph(`O empreendimento situa-se ${address ? `em ${address}` : 'no ponto de coordenadas indicado no Quadro 1'}${spec.enterprise.carNumber ? `, inscrito no Cadastro Ambiental Rural sob o nº ${spec.enterprise.carNumber}` : ''}${spec.enterprise.propertyRegistration ? `, matrícula ${spec.enterprise.propertyRegistration}` : ''}.`);
  const mc = spec.zone * 6 - 183;
  wr.table({
    title: `Quadro ${wr.nextTable()} — Coordenadas do ponto de referência do empreendimento`,
    columns: [{ label: 'Sistema', width: 62 }, { label: 'Coordenadas', width: 108 }],
    rows: [
      ['Geográficas (graus, minutos e segundos)', `Latitude ${toDms(point[1], 'lat')} · Longitude ${toDms(point[0], 'lng')}`],
      ['Geográficas (graus decimais)', `Latitude ${nf(point[1], 6)}° · Longitude ${nf(point[0], 6)}°`],
      [`UTM — fuso ${spec.zone}${spec.hemisphere}, MC ${mc}°`, `E ${nf(e, 2)} m · N ${nf(n, 2)} m`],
      ['Datum / referência', `SIRGAS 2000 (EPSG:4674; UTM EPSG:${spec.epsg})`],
    ],
  });
  if (areas.length) {
    wr.table({
      title: `Quadro ${wr.nextTable()} — Áreas representadas na planta`,
      columns: [{ label: 'Área', width: 70 }, { label: 'Tipo', width: 50 }, { label: 'Superfície', width: 50, align: 'right' }],
      rows: areas.map((a) => [a.name, a.typeName, formatHa(a.areaM2)]),
    });
  }
  if (situationImg) {
    const fig = placeFigure(wr, situationImg, point, situationScale, situationBoxH);
    const [px, py] = fig.proj.project(point);
    drawPin(fig.c, px, py, 'B', ROUTE_END, 7, 2.2);
    drawFigureNorth(fig.c, fig.box);
    drawFigureScaleBar(fig.c, fig.box, situationScale);
    fig.c.rect(fig.box.x, fig.box.y, fig.box.w, fig.box.h, { stroke: BLACK, width: 0.3 });
    wr.y = fig.box.y + fig.box.h + 2;
    wr.caption(`Figura ${wr.nextFigure()} — Situação regional do empreendimento (B). Escala 1:${situationScale.toLocaleString('pt-BR')} na impressão em A4. Base: © colaboradores do OpenStreetMap.`);
  }

  if (route) {
    // ── 3. Percurso ──
    wr.heading(`${++sec}. PERCURSO DE ACESSO`);
    const [oe, on] = toUtm(route.origin.point, spec.zone, spec.hemisphere);
    const roads = mainRoads(route, 5);
    const lm = lastMileM(route);
    const features = [route.hasHighway && 'trechos em rodovia', route.hasToll && 'praça(s) de pedágio', route.hasFerry && 'travessia por balsa'].filter(Boolean) as string[];
    wr.keyValues([
      ['Partida (A)', route.origin.label],
      ['Coordenadas da partida', `Lat ${nf(route.origin.point[1], 6)}° · Long ${nf(route.origin.point[0], 6)}° — E ${nf(oe, 0)} m · N ${nf(on, 0)} m`],
      ['Destino (B)', `${spec.enterprise.name}${address ? ` — ${address}` : ''}`],
      ['Distância total', `${formatDistance(route.distanceM)} por vias mapeadas${lm > 20 ? `, mais cerca de ${formatDistance(lm)} de acesso final não mapeado` : ''}`],
      ['Tempo estimado', `${formatDuration(route.durationS)} em automóvel, sem considerar trânsito, obras ou paradas`],
      ...(roads.length ? [['Vias principais', roads.map((r) => `${r.name} (${formatDistance(r.distanceM)})`).join('; ')] as [string, string]] : []),
      ['Características', features.length ? `Percurso com ${features.join(', ')}.` : 'Sem rodovias, pedágios ou balsas identificados no percurso.'],
      ['Etapas', `${route.steps.length} (numeradas no mapa e no roteiro)`],
      ['Cálculo', `${formatDate(route.computedAt)} — ${route.provider}`],
    ], 40);

    const fig = placeFigure(wr, mainImg, main.center, mainScale, routeBoxH);
    fig.c.clipTo(fig.box.x, fig.box.y, fig.box.w, fig.box.h, () => {
      for (const a of areas) {
        const d = a.geometry.coordinates.map((ring) => `M ${ring.map((p) => fig.proj.project(p as LngLat).map((v) => v.toFixed(3)).join(' ')).join(' L ')} Z`).join(' ');
        fig.c.path(d, { fill: hex(a.color), fillOpacity: 0.3, stroke: hex(a.color), width: 0.3 });
      }
      drawRoute(fig.c, route, fig.proj, 7, { width: 0.8 });
      const [ax, ay] = fig.proj.project(route.origin.point);
      const [bx, by] = fig.proj.project(route.destination.point);
      drawPin(fig.c, ax, ay, 'A', ROUTE_START, 7);
      drawPin(fig.c, bx, by, 'B', ROUTE_END, 7);
    });
    drawFigureNorth(fig.c, fig.box);
    drawFigureScaleBar(fig.c, fig.box, mainScale);
    fig.c.rect(fig.box.x, fig.box.y, fig.box.w, fig.box.h, { stroke: BLACK, width: 0.3 });
    wr.y = fig.box.y + fig.box.h + 2;
    legendRow(wr, lm > 20);
    wr.caption(`Figura ${wr.nextFigure()} — Percurso de acesso da partida (A) ao empreendimento (B); os números indicam as manobras do roteiro (seção ${sec + 1}). Escala 1:${mainScale.toLocaleString('pt-BR')} na impressão em A4. Base: © colaboradores do OpenStreetMap.`);

    // ── 4. Roteiro guiado ──
    wr.heading(`${++sec}. ROTEIRO DE ACESSO (PERCURSO GUIADO)`);
    wr.subheading(`${sec}.1. Roteiro descritivo`);
    wr.paragraph(`Partindo de ${route.origin.label}, siga as orientações abaixo, na ordem, até o empreendimento:`);
    route.steps.forEach((_, i) => wr.bullet(stepSentence(route, i, spec.enterprise.name), `${i + 1}.`));
    wr.y += 2;
    wr.subheading(`${sec}.2. Quadro do roteiro`);
    let acc = 0;
    let accS = 0;
    wr.table({
      title: `Quadro ${wr.nextTable()} — Roteiro de acesso, com distâncias parciais e acumuladas`,
      columns: [
        { label: 'Nº', width: 8, align: 'center' }, { label: 'Instrução', width: 76, wrap: true }, { label: 'Via', width: 34, wrap: true },
        { label: 'Parcial', width: 17, align: 'right' }, { label: 'Acumulado', width: 18, align: 'right' }, { label: 'Tempo', width: 17, align: 'right' },
      ],
      rows: route.steps.map((st, i) => {
        const row = [String(i + 1), st.instruction, st.streets.join(' / ') || '—', st.distanceM > 0 ? formatDistance(st.distanceM) : '—', formatDistance(acc), accS ? formatDuration(accS) : '0 min'];
        acc += st.distanceM;
        accS += st.durationS;
        return row;
      }),
    }, 6.8);
    wr.paragraph('Acumulado e tempo referem-se ao início de cada etapa, a partir da partida (A).', { size: 7.5, color: GRAY });
  } else {
    const fig = placeFigure(wr, mainImg, main.center, mainScale, routeBoxH);
    fig.c.clipTo(fig.box.x, fig.box.y, fig.box.w, fig.box.h, () => {
      for (const a of areas) {
        const d = a.geometry.coordinates.map((ring) => `M ${ring.map((p) => fig.proj.project(p as LngLat).map((v) => v.toFixed(3)).join(' ')).join(' L ')} Z`).join(' ');
        fig.c.path(d, { fill: hex(a.color), fillOpacity: 0.3, stroke: hex(a.color), width: 0.35 });
      }
      const [px, py] = fig.proj.project(point);
      drawPin(fig.c, px, py, 'B', ROUTE_END, 7);
    });
    drawFigureNorth(fig.c, fig.box);
    drawFigureScaleBar(fig.c, fig.box, mainScale);
    fig.c.rect(fig.box.x, fig.box.y, fig.box.w, fig.box.h, { stroke: BLACK, width: 0.3 });
    wr.y = fig.box.y + fig.box.h + 2;
    wr.caption(`Figura ${wr.nextFigure()} — Localização do empreendimento (B) e entorno. Escala 1:${mainScale.toLocaleString('pt-BR')} na impressão em A4. Base: © colaboradores do OpenStreetMap.`);
  }

  // ── Metodologia ──
  wr.heading(`${++sec}. DADOS E METODOLOGIA`);
  wr.bullet(`Ponto de referência do empreendimento: localização cadastrada no sistema${areas.length ? ', com as áreas na versão usada na planta de referência' : ''}. Coordenadas convertidas para SIRGAS 2000 / UTM fuso ${spec.zone}${spec.hemisphere} pelas fórmulas de Gauss-Krüger (elipsoide GRS80).`);
  if (route) {
    if (isGoogleRoute(route)) {
      wr.bullet('Partida: endereço localizado pela busca de lugares do Google Maps (Places API) ou ponto marcado diretamente no mapa pelo responsável técnico.');
      wr.bullet(`Percurso: rota em automóvel calculada pelo ${route.provider}, sem considerar o trânsito do momento, com instruções de navegação em português do Brasil. Distâncias medidas ao longo do traçado; tempos estimados pelas velocidades típicas de cada via. Dados de percurso © Google.`);
    } else {
      wr.bullet('Partida: endereço localizado no OpenStreetMap (serviço Photon) ou ponto marcado diretamente no mapa pelo responsável técnico.');
      wr.bullet(`Percurso: menor tempo de viagem em automóvel calculado pelo ${route.provider}, a partir da malha viária colaborativa do OpenStreetMap (licença ODbL), com instruções de navegação em português do Brasil. Distâncias medidas ao longo do traçado; tempos estimados pelas velocidades típicas de cada tipo de via.`);
    }
    wr.bullet('As coordenadas do GNSS e dos serviços de mapa (WGS 84) e o SIRGAS 2000 são compatíveis no nível do metro, suficiente para navegação e localização.');
  }
  wr.bullet('Mapas: base cartográfica do OpenStreetMap; norte da quadrícula no topo das figuras, com escala gráfica e numérica.');

  // ── Observações ──
  wr.heading(`${++sec}. OBSERVAÇÕES E LIMITAÇÕES`);
  if (route) {
    wr.bullet('O percurso indicado é uma referência de acesso e não dispensa a observância da sinalização e das normas de trânsito (Lei Federal nº 9.503/1997 — Código de Trânsito Brasileiro).');
    wr.bullet('As condições das vias (pavimentação, pontes, trechos alagáveis, porteiras e acessos privados) não foram verificadas em campo; estradas sem pavimentação podem ficar intransitáveis no período chuvoso.');
    wr.bullet(`Tempos de viagem são estimativas sem trânsito; o mapeamento viário pode estar incompleto em áreas rurais. Percurso válido na data do cálculo (${formatDate(route.computedAt)}).`);
    if (lastMileM(route) > 20) wr.bullet(`Entre o fim da via mapeada e o ponto do empreendimento há cerca de ${formatDistance(lastMileM(route))} de acesso não representado, indicado tracejado no mapa; recomenda-se registrar esse trecho com GNSS na próxima vistoria.`);
  }
  wr.bullet('A localização tem caráter informativo e não substitui o levantamento topográfico ou georreferenciado do imóvel.');

  // ── Referências ──
  wr.heading(`${++sec}. REFERÊNCIAS NORMATIVAS`);
  [
    'Lei Federal nº 6.938/1981 — Política Nacional do Meio Ambiente; Resolução CONAMA nº 237/1997 — procedimentos do licenciamento ambiental.',
    ...BASE_REFERENCES,
    ...(route ? ['Lei Federal nº 9.503/1997 — Código de Trânsito Brasileiro.'] : []),
  ].forEach((r) => wr.bullet(r));

  signature(wr, spec, ++sec);
  return finish(wr, spec, route ? 'Localização e acesso' : 'Localização');
}

/** Legenda curta abaixo do mapa do percurso. */
function legendRow(wr: Writer, lastMile: boolean) {
  const c = wr.c;
  const y = wr.y + 1.5;
  let x = MX;
  c.path(`M ${x} ${y} L ${x + 7} ${y}`, { stroke: WHITE, width: 1.4 });
  c.path(`M ${x} ${y} L ${x + 7} ${y}`, { stroke: ROUTE_BLUE, width: 0.8 });
  c.text('Percurso', x + 9, y - 1.2, 6.5);
  x += 26;
  if (lastMile) {
    c.path(`M ${x} ${y} L ${x + 7} ${y}`, { stroke: ROUTE_BLUE, width: 0.5, dash: [1.2, 0.8] });
    c.text('Acesso final não mapeado', x + 9, y - 1.2, 6.5);
    x += 42;
  }
  drawPin(c, x + 1.5, y, 'A', ROUTE_START, 6.5, 1.5);
  c.text('Partida', x + 4.5, y - 1.2, 6.5);
  x += 18;
  drawPin(c, x + 1.5, y, 'B', ROUTE_END, 6.5, 1.5);
  c.text('Empreendimento', x + 4.5, y - 1.2, 6.5);
  wr.y += 5;
}
