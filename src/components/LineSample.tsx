import type { LineType } from '../api/types';
import { lineSampleSvg } from '../lib/lineStyles';

/** Amostra do traço de um tipo de linha (cor + estilo + espessura). */
export function LineSample({ type, length = 28 }: { type: Pick<LineType, 'color' | 'style' | 'width'>; length?: number }) {
  return <span style={{ display: 'inline-flex', flexShrink: 0 }} dangerouslySetInnerHTML={{ __html: lineSampleSvg(type.color, type.style, type.width, length) }} />;
}
