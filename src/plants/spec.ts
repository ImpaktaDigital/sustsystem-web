import type { PlantRecord } from '../api/types';
import type { PlantSpec } from './buildPlantPdf';
import type { SheetSize } from './layout';

/** Especificação de uma revisão já emitida (gera o mesmo PDF da emissão). */
export function specFromRecord(p: PlantRecord, logo: PlantSpec['logo']): PlantSpec {
  return {
    kind: p.kind,
    title: p.title,
    revision: p.revision,
    revisionNotes: p.revisionNotes,
    issueDate: p.issueDate.slice(0, 10),
    responsibleName: p.responsibleName,
    responsibleCrea: p.responsibleCrea ?? null,
    sheetSize: p.sheetSize as SheetSize,
    scaleDenominator: p.scaleDenominator,
    zone: p.layout.zone,
    hemisphere: p.layout.hemisphere,
    epsg: p.crsEpsg,
    basemap: p.layout.basemap,
    sideLabels: p.layout.sideLabels ?? 'none',
    center: p.layout.center,
    organizationName: p.snapshot.organization.name,
    logo,
    enterprise: p.snapshot.enterprise,
    client: p.snapshot.client,
    versionSource: p.snapshot.versionSource,
    areas: p.snapshot.areas,
    elements: p.snapshot.elements,
    lines: p.snapshot.lines ?? [],
    relief: p.kind === 'RELIEF' ? p.layout.relief ?? { interval: null, hypsometric: true } : undefined,
    route: p.kind === 'ROUTE' ? p.layout.route : undefined,
    draft: false,
  };
}

export const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

export function plantFileName(spec: Pick<PlantSpec, 'kind' | 'revision' | 'enterprise' | 'draft'>) {
  const kind = { LOCATION: 'planta-localizacao', DELIMITATION: 'planta-delimitacao', RELIEF: 'planta-relevo', ROUTE: 'planta-percurso' }[spec.kind];
  return `${slug(spec.enterprise.name)}-${kind}-${spec.draft ? 'previa' : `R${String(spec.revision).padStart(2, '0')}`}.pdf`;
}

/** Dispara o download do PDF no navegador. */
export function savePdf(bytes: Uint8Array, filename: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
