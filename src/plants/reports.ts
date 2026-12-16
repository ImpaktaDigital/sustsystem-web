import type { PlantKind } from '../api/types';
import type { PlantSpec } from './buildPlantPdf';
import { buildMemorial, memorialFileName } from './buildMemorial';
import { buildReliefReport, reliefReportFileName } from './buildReliefReport';
import { buildRouteReport, routeReportFileName } from './buildRouteReport';

/** Documento técnico que acompanha cada tipo de planta. */
export const REPORT_LABELS: Record<PlantKind, string> = {
  DELIMITATION: 'Memorial descritivo',
  ROUTE: 'Relatório de localização e acesso',
  RELIEF: 'Relatório técnico de relevo',
  LOCATION: 'Relatório de localização',
};

/**
 * Gera o relatório da planta a partir da mesma especificação do PDF (prévia ou revisão emitida). Não é arquivado:
 * sai igual a cada geração, pois vem do registro imutável da revisão.
 */
export async function buildPlantReport(spec: PlantSpec, onProgress?: (msg: string) => void): Promise<{ bytes: Uint8Array; fileName: string }> {
  switch (spec.kind) {
    case 'DELIMITATION':
      return { bytes: await buildMemorial(spec, onProgress), fileName: memorialFileName(spec) };
    case 'RELIEF':
      return { bytes: await buildReliefReport(spec, onProgress), fileName: reliefReportFileName(spec) };
    case 'ROUTE':
    case 'LOCATION':
      return { bytes: await buildRouteReport(spec, onProgress), fileName: routeReportFileName(spec) };
  }
}
