import { ActionIcon, Badge, Button, Combobox, FileButton, Group, Loader, Modal, SegmentedControl, Stack, Text, TextInput, Tooltip, useCombobox } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconCamera, IconLeaf, IconX } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/client';
import type { IdentifyResponse, SpeciesStatus, SpeciesSummary } from '../api/types';
import { notifyError } from '../components/notify';
import { THREAT_LABELS, type ThreatCategory } from '../lib/shared';

export const THREAT_COLORS: Record<ThreatCategory, string> = { CR: 'red', EN: 'orange', VU: 'yellow' };

/** Selo de ameaça (nacional e/ou estadual) com a fonte no título. */
export function ThreatBadge({ threat, stateThreat, state, source, size = 'xs' }: { threat?: string | null; stateThreat?: string | null; state?: string | null; source?: string | null; size?: 'xs' | 'sm' }) {
  const cat = (threat ?? stateThreat) as ThreatCategory | null | undefined;
  if (!cat) return null;
  const where = threat ? 'Lista nacional' : `Lista estadual (${state ?? ''})`;
  return (
    <Tooltip label={`${THREAT_LABELS[cat]} — ${source ?? where}`} withArrow>
      <Badge size={size} color={THREAT_COLORS[cat]} variant="filled" style={{ flexShrink: 0 }}>{cat}{!threat && stateThreat ? ` ${state}` : ''}</Badge>
    </Tooltip>
  );
}

/** Linha de espécie: nome científico em itálico, família, nome popular e ameaça. */
export function SpeciesLabel({ s, state }: { s: Pick<SpeciesSummary, 'name' | 'family' | 'vernacular' | 'threat' | 'stateThreats' | 'threatSource'> & { synonym?: string | null }; state?: string | null }) {
  return (
    <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
      <div style={{ minWidth: 0 }}>
        <Text fz="sm" fs="italic" fw={600} lineClamp={1}>{s.name}</Text>
        <Text fz="xs" c="dimmed" lineClamp={1}>
          {[s.family, s.vernacular.slice(0, 2).join(', '), s.synonym ? `sinônimo: ${s.synonym}` : null].filter(Boolean).join(' · ')}
        </Text>
      </div>
      <ThreatBadge threat={s.threat} stateThreat={state ? s.stateThreats?.[state] : null} state={state} source={s.threatSource} />
    </Group>
  );
}

export interface SpeciesValue {
  taxonId: number | null;
  name: string;
  morphoName?: string | null;
  vernacularName?: string | null;
}

/**
 * Escolha da espécie: busca por nome científico ou popular (prioriza a UF), morfoespécie quando não se sabe,
 * e identificação por foto (Pl@ntNet) como sugestão.
 */
export function SpeciesPicker({ value, onChange, state, label, autoFocus, size = 'sm' }: {
  value: SpeciesValue | null;
  onChange: (v: SpeciesValue | null) => void;
  state?: string | null;
  label?: string;
  autoFocus?: boolean;
  size?: 'xs' | 'sm';
}) {
  const combobox = useCombobox({ onDropdownClose: () => combobox.resetSelectedOption() });
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search.trim(), 250);
  const [identifying, setIdentifying] = useState(false);
  const q = useQuery({
    queryKey: ['species', 'search', debounced, state],
    queryFn: () => api.get<SpeciesSummary[]>('/species', { q: debounced, state: state ?? undefined, treesOnly: false, limit: 12 }),
    enabled: debounced.length >= 2,
    staleTime: 60_000,
  });
  const status = useQuery({ queryKey: ['species', 'status'], queryFn: () => api.get<SpeciesStatus>('/species/status'), staleTime: 300_000 });
  const display = value ? value.name : '';
  const options = q.data ?? [];

  return (
    <>
      <Combobox
        store={combobox}
        withinPortal
        onOptionSubmit={(v) => {
          if (v === '__morpho') onChange({ taxonId: null, name: search.trim(), morphoName: search.trim() });
          else {
            const s = options.find((o) => String(o.id) === v);
            if (s) onChange({ taxonId: s.id, name: s.name, vernacularName: (s.vernacular.find((x) => x.includes(search.toLowerCase())) ?? null) });
          }
          setSearch('');
          combobox.closeDropdown();
        }}
      >
        <Combobox.Target>
          <TextInput
            size={size}
            label={label}
            autoFocus={autoFocus}
            placeholder="Nome científico ou popular"
            value={combobox.dropdownOpened ? search : display}
            styles={{ input: { fontStyle: value?.taxonId && !combobox.dropdownOpened ? 'italic' : undefined } }}
            onFocus={() => { setSearch(''); combobox.openDropdown(); }}
            onClick={() => combobox.openDropdown()}
            onBlur={() => combobox.closeDropdown()}
            onChange={(e) => { setSearch(e.currentTarget.value); combobox.openDropdown(); combobox.updateSelectedOptionIndex(); }}
            rightSectionWidth={value ? 56 : 30}
            rightSection={
              <Group gap={0} wrap="nowrap">
                {status.data?.photoIdentification && (
                  <Tooltip label="Identificar por foto">
                    <ActionIcon size="sm" variant="subtle" onMouseDown={(e) => e.preventDefault()} onClick={() => setIdentifying(true)} aria-label="Identificar por foto"><IconCamera size={15} /></ActionIcon>
                  </Tooltip>
                )}
                {value && <ActionIcon size="sm" variant="subtle" color="gray" onMouseDown={(e) => e.preventDefault()} onClick={() => onChange(null)} aria-label="Limpar espécie"><IconX size={14} /></ActionIcon>}
              </Group>
            }
          />
        </Combobox.Target>
        <Combobox.Dropdown>
          <Combobox.Options mah={320} style={{ overflowY: 'auto' }}>
            {debounced.length < 2 ? <Combobox.Empty>Digite ao menos 2 letras</Combobox.Empty> : q.isFetching && !options.length ? (
              <Combobox.Empty><Loader size="xs" /></Combobox.Empty>
            ) : (
              <>
                {options.map((s) => (
                  <Combobox.Option key={s.id} value={String(s.id)}>
                    <SpeciesLabel s={s} state={state} />
                  </Combobox.Option>
                ))}
                {search.trim().length >= 2 && (
                  <Combobox.Option value="__morpho">
                    <Text fz="sm">Usar <b>“{search.trim()}”</b> como morfoespécie <Text span c="dimmed" fz="xs">(identificar depois)</Text></Text>
                  </Combobox.Option>
                )}
              </>
            )}
          </Combobox.Options>
          {status.data && <Combobox.Footer><Text fz={10} c="dimmed">Flora e Funga do Brasil (JBRJ) · ameaça: Portaria MMA 148/2022 e listas estaduais</Text></Combobox.Footer>}
        </Combobox.Dropdown>
      </Combobox>
      <IdentifyModal opened={identifying} state={state} onClose={() => setIdentifying(false)} onPick={(s) => { onChange({ taxonId: s.id, name: s.name }); setIdentifying(false); }} />
    </>
  );
}

/** Reduz a foto (lado maior 1280 px, JPEG 85%) para enviar ao identificador. */
export async function compressImage(file: File, max = 1280): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

const ORGANS = [
  { value: 'leaf', label: 'Folha' }, { value: 'flower', label: 'Flor' }, { value: 'fruit', label: 'Fruto' }, { value: 'bark', label: 'Casca' }, { value: 'auto', label: 'Outro' },
];

/** Identificação por foto (Pl@ntNet): até 3 fotos da mesma planta; o técnico confirma a sugestão. */
export function IdentifyModal({ opened, onClose, onPick, state }: { opened: boolean; onClose: () => void; onPick: (s: SpeciesSummary) => void; state?: string | null }) {
  const [photos, setPhotos] = useState<Array<{ data: string; organ: string }>>([]);
  const run = useMutation({
    mutationFn: () => api.post<IdentifyResponse>('/species/identify', { images: photos.map((p) => ({ data: p.data, organ: p.organ })), state: state ?? undefined }),
    onError: (e) => notifyError(e),
  });
  const add = async (files: File[]) => {
    const list = await Promise.all(files.slice(0, 3 - photos.length).map(async (f) => ({ data: await compressImage(f), organ: 'leaf' })));
    setPhotos((p) => [...p, ...list].slice(0, 3));
    run.reset();
  };
  const close = () => { setPhotos([]); run.reset(); onClose(); };
  return (
    <Modal opened={opened} onClose={close} title="Identificar por foto" size="lg">
      <Stack>
        <Text fz="sm" c="dimmed">Envie até 3 fotos da mesma planta (folha, flor, fruto ou casca). O resultado é uma sugestão: confirme pela chave de identificação ou com um especialista.</Text>
        <Group align="flex-start">
          {photos.map((p, i) => (
            <Stack key={i} gap={4} w={150}>
              <img src={p.data} alt={`Foto ${i + 1}`} style={{ width: 150, height: 110, objectFit: 'cover', borderRadius: 8 }} />
              <SegmentedControl size="xs" fullWidth data={ORGANS.slice(0, 4)} value={p.organ} onChange={(v) => setPhotos((ps) => ps.map((x, j) => (j === i ? { ...x, organ: v } : x)))} />
              <Button size="compact-xs" variant="subtle" color="red" onClick={() => setPhotos((ps) => ps.filter((_, j) => j !== i))}>Remover</Button>
            </Stack>
          ))}
          {photos.length < 3 && (
            <FileButton onChange={(f) => void add(f)} accept="image/jpeg,image/png" multiple>
              {(props) => <Button {...props} variant="light" h={110} w={150} leftSection={<IconCamera size={18} />}>Foto</Button>}
            </FileButton>
          )}
        </Group>
        <Group justify="flex-end">
          <Button leftSection={<IconLeaf size={16} />} disabled={!photos.length} loading={run.isPending} onClick={() => run.mutate()}>Identificar</Button>
        </Group>
        {run.data && (
          <Stack gap={6}>
            {run.data.message && <Text fz="sm" c="orange">{run.data.message}</Text>}
            {run.data.results.map((r) => (
              <Group key={r.name} justify="space-between" wrap="nowrap" className="installment-row">
                <div style={{ minWidth: 0 }}>
                  <Group gap={6}>
                    <Text fz="sm" fs="italic" fw={600}>{r.taxon?.name ?? r.name}</Text>
                    <Badge size="xs" variant="light" color={r.score >= 0.5 ? 'green' : r.score >= 0.2 ? 'yellow' : 'gray'}>{Math.round(r.score * 100)}%</Badge>
                    {r.taxon && <ThreatBadge threat={r.taxon.threat} stateThreat={state ? r.taxon.stateThreats?.[state] : null} state={state} source={r.taxon.threatSource} />}
                  </Group>
                  <Text fz="xs" c="dimmed">
                    {[r.family, r.commonNames.slice(0, 2).join(', '), r.taxon?.synonym ? `aceito: ${r.taxon.name}` : null,
                      r.taxon ? (r.occursInState === false ? `não registrada em ${state} (Flora e Funga)` : r.occursInState ? `ocorre em ${state}` : null) : 'fora do catálogo brasileiro'].filter(Boolean).join(' · ')}
                  </Text>
                </div>
                <Button size="xs" variant="light" disabled={!r.taxon} onClick={() => r.taxon && onPick(r.taxon)}>Usar</Button>
              </Group>
            ))}
            <Text fz={10} c="dimmed">{run.data.attribution}{run.data.remaining !== null ? ` · ${run.data.remaining} consultas restantes hoje` : ''}</Text>
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
