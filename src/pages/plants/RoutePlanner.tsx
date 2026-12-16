import { ActionIcon, Alert, Anchor, Autocomplete, Badge, Box, Button, Card, Grid, Group, Loader, ScrollArea, Stack, Text, TextInput, Title, UnstyledButton } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconCurrentLocation, IconExternalLink, IconMapPin, IconPointer, IconRoute, IconX } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../../api/client';
import type { RouteData } from '../../api/types';
import { reverseGeocode } from '../../lib/geocode';
import { type LngLat } from '../../lib/geodesy';
import { googleDirectionsUrl } from '../../lib/googleMaps';
import { formatDistance, formatDuration, googleIssue, lastMileM, mainRoads, resolvePlace, searchPlaces, type PlaceOption } from '../../lib/routing';
import { stepSentence } from '../../plants/buildRouteReport';
import { GoogleRouteMap } from './GoogleRouteMap';
import { PlantFrameMap, ROUTE_COLOR } from './PlantFrameMap';

export interface Endpoint { label: string; point: LngLat }

interface Props {
  destination: Endpoint | null;
  /** Explica de onde vem o destino (ponto do empreendimento ou centro das áreas). */
  destinationNote?: string;
  origin: Endpoint | null;
  onOrigin: (o: Endpoint | null) => void;
  route: RouteData | null;
  routing: boolean;
  routeError: string | null;
  /** Barra de folha e escala (a mesma do enquadramento). */
  framing?: ReactNode;
  /** Quadro da folha no mapa: arrastar move a área; arrastar um canto muda a escala. */
  frame?: { corners: LngLat[] | null; onMove: (center: LngLat) => void; onResize: (factor: number) => void; fitKey: string };
}

const MAP_H = 440;
const optionValue = (o: PlaceOption) => `${o.label}${o.detail ? ` — ${o.detail}` : ''}`;

/**
 * Percurso como num app de transporte: digite a partida, use a localização do aparelho ou toque no mapa;
 * o destino é o empreendimento. A rota aparece no mapa (Google Maps quando configurado) com o roteiro numerado.
 */
export function RoutePlanner({ destination, destinationNote, origin, onOrigin, route, routing, routeError, framing, frame }: Props) {
  const config = useQuery({
    queryKey: ['maps-config'],
    queryFn: () => api.get<{ browserKey: string | null; server: boolean }>('/maps/config'),
    staleTime: Infinity,
    retry: false,
  });
  const [googleFailed, setGoogleFailed] = useState<string | null>(null);
  const browserKey = !googleFailed ? config.data?.browserKey ?? null : null;

  const [query, setQuery] = useState(origin?.label ?? '');
  const [debounced] = useDebouncedValue(query, 300);
  const [options, setOptions] = useState<PlaceOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [locating, setLocating] = useState(false);
  const [focus, setFocus] = useState<{ point: LngLat; key: string } | null>(null);

  // Sem partida, um toque no mapa já a define; com partida, só com "Marcar no mapa" (evita trocar sem querer)
  const mapPicks = picking || !origin;

  useEffect(() => { if (origin && origin.label !== query) setQuery(origin.label); }, [origin?.label]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setFocus(null), [route?.computedAt]);

  // Sugestões enquanto digita (perto do empreendimento primeiro)
  useEffect(() => {
    if (debounced.trim().length < 3 || debounced === origin?.label) { setOptions([]); setSearchError(null); return; }
    const ctrl = new AbortController();
    setSearching(true);
    searchPlaces(debounced, destination?.point ?? null, ctrl.signal)
      .then((opts) => { setOptions(opts); setSearchError(opts.length ? null : 'Nenhum endereço encontrado. Inclua número, bairro ou cidade — ou toque no mapa.'); })
      .catch((e) => { if ((e as Error).name !== 'AbortError') { setOptions([]); setSearchError((e as Error).message); } })
      .finally(() => { if (!ctrl.signal.aborted) setSearching(false); });
    return () => ctrl.abort();
  }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = async (value: string) => {
    const opt = options.find((o) => optionValue(o) === value);
    if (!opt) return;
    setQuery(optionValue(opt));
    setOptions([]);
    setSearchError(null);
    setSearching(true);
    try {
      onOrigin(await resolvePlace(opt));
    } catch (e) {
      setSearchError((e as Error).message);
    } finally {
      setSearching(false);
    }
  };

  /** Partida num ponto (toque no mapa, arraste do A ou localização do aparelho), com o endereço mais próximo. */
  const pointOrigin = async (p: LngLat, fallback = 'Ponto marcado no mapa') => {
    setPicking(false);
    setSearchError(null);
    let label = `${fallback} (${p[1].toFixed(6)}, ${p[0].toFixed(6)})`;
    setSearching(true);
    try {
      const r = await reverseGeocode(p[1], p[0], AbortSignal.timeout(4000)); // sem resposta em 4 s, fica a coordenada
      label = (r && [[r.street, r.number].filter(Boolean).join(', '), r.district, [r.city, r.state].filter(Boolean).join('/')].filter(Boolean).join(' — ')) || label;
    } catch {
      // sem endereço: fica a coordenada
    } finally {
      setSearching(false);
    }
    onOrigin({ label, point: p }); // uma vez só: cada mudança da partida recalcula a rota
  };

  const myLocation = () => {
    if (!navigator.geolocation) { setSearchError('Este navegador não informa a localização.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLocating(false); void pointOrigin([pos.coords.longitude, pos.coords.latitude], 'Minha localização'); },
      () => { setLocating(false); setSearchError('Não foi possível obter a sua localização (permita o acesso no navegador).'); },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const clear = () => { onOrigin(null); setQuery(''); setOptions([]); setSearchError(null); };

  const fromGoogle = options.some((o) => o.placeId);
  const issue = googleIssue();
  const hint = fromGoogle ? 'Sugestões do Google Maps'
    : options.length && issue ? `Google Maps indisponível (${issue}). Sugestões do OpenStreetMap.` : undefined;

  return (
    <Card withBorder padding="md" data-testid="route-planner" id="route-planner" style={{ scrollMarginTop: 16 }}>
      <Group justify="space-between" mb="xs">
        <div>
          <Title order={5}>Percurso e enquadramento</Title>
          <Text fz="xs" c="dimmed">Informe a partida (busca, sua localização ou toque no mapa); o destino é o empreendimento. Depois, ajuste o quadro laranja: arraste para mover, puxe um canto para mudar a escala.</Text>
        </div>
        {origin && destination && (
          <Anchor href={googleDirectionsUrl(origin.point, destination.point)} target="_blank" rel="noopener noreferrer" fz="sm">
            <Group gap={4}><IconExternalLink size={14} />Conferir no Google Maps</Group>
          </Anchor>
        )}
      </Group>

      <Grid gutter="md">
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Stack gap="xs">
            <Autocomplete
              label="Partida (A)" withAsterisk
              placeholder="Endereço, local ou coordenadas (lat, long)"
              leftSection={<IconMapPin size={16} color="#15803d" />}
              rightSection={searching ? <Loader size={14} /> : origin || query ? <ActionIcon variant="subtle" color="gray" size="sm" onClick={clear} aria-label="Limpar partida"><IconX size={14} /></ActionIcon> : null}
              value={query}
              onChange={(v) => { setQuery(v); if (origin && v !== origin.label) onOrigin(null); }}
              data={options.map(optionValue)}
              filter={({ options: o }) => o}
              onOptionSubmit={choose}
              renderOption={({ option }) => {
                const o = options.find((x) => optionValue(x) === option.value);
                return <div><Text fz="sm">{o?.label ?? option.value}</Text>{o?.detail && <Text fz="xs" c="dimmed">{o.detail}</Text>}</div>;
              }}
              comboboxProps={{ withinPortal: true }}
              error={searchError ?? undefined}
              description={hint}
              data-testid="route-origin"
            />
            <Group gap="xs">
              <Button size="xs" variant="light" leftSection={<IconCurrentLocation size={14} />} onClick={myLocation} loading={locating}>Minha localização</Button>
              <Button size="xs" variant={picking ? 'filled' : 'light'} leftSection={<IconPointer size={14} />} onClick={() => setPicking((p) => !p)}>
                {picking ? 'Toque no mapa…' : 'Marcar no mapa'}
              </Button>
            </Group>
            <TextInput
              label="Destino (B)" readOnly variant="filled" leftSection={<IconMapPin size={16} color="#c62828" />}
              value={destination ? destination.label : 'Sem localização cadastrada'}
              description={destinationNote}
            />

            {routing && <Group gap="xs"><Loader size="xs" /><Text fz="sm">Traçando a rota…</Text></Group>}
            {routeError && <Alert variant="light" color="red" p="xs" fz="sm">{routeError}</Alert>}
            {!origin && !routing && destination && <Alert variant="light" color="blue" p="xs" fz="sm">Informe a partida: a rota até o empreendimento é traçada na hora.</Alert>}
            {route && !routing && <RouteSummary route={route} />}

            {route && !routing && (
              <Box>
                <Text fz="sm" fw={600} mb={4}>Roteiro ({route.steps.length} etapas) — clique para ver no mapa</Text>
                <ScrollArea.Autosize mah={220} type="auto" offsetScrollbars>
                  <Stack gap={2} data-testid="route-steps">
                    {route.steps.map((s, i) => {
                      const active = focus?.key === String(i);
                      return (
                        <UnstyledButton
                          key={i}
                          onClick={() => setFocus(active ? null : { point: s.point, key: String(i) })}
                          p={6}
                          style={{ borderRadius: 6, background: active ? 'var(--mantine-color-yellow-light)' : undefined }}
                        >
                          <Group gap="xs" wrap="nowrap" align="flex-start">
                            <Badge size="sm" circle variant={active ? 'filled' : 'light'} color={i === 0 ? 'green' : i === route.steps.length - 1 ? 'red' : 'blue'}>{i + 1}</Badge>
                            <Box style={{ flex: 1 }}>
                              <Text fz="xs">{stepSentence(route, i, destination?.label ?? 'empreendimento')}</Text>
                            </Box>
                          </Group>
                        </UnstyledButton>
                      );
                    })}
                  </Stack>
                </ScrollArea.Autosize>
              </Box>
            )}
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 8 }}>
          {framing}
          {mapPicks && (
            <Text fz="xs" c="blue" mb={4}>{origin ? 'Toque no mapa para mudar a partida.' : 'Toque no mapa para marcar a partida (A).'} Depois é possível arrastar o A.</Text>
          )}
          {config.isLoading ? (
            <Box style={{ height: MAP_H }}><Loader size="sm" /></Box>
          ) : browserKey ? (
            <GoogleRouteMap
              apiKey={browserKey}
              height={MAP_H}
              origin={origin?.point ?? null}
              destination={destination?.point ?? null}
              route={route}
              picking={mapPicks}
              onPick={(p) => void pointOrigin(p)}
              focus={focus}
              onFail={setGoogleFailed}
              frame={frame?.corners ?? null}
              onFrameMove={frame?.onMove}
              onFrameResize={frame?.onResize}
              fitKey={frame?.fitKey}
            />
          ) : (
            <>
              <PlantFrameMap
                height={MAP_H}
                basemap="streets"
                frame={frame?.corners ?? null}
                onFrameMove={frame?.onMove}
                onFrameResize={frame?.onResize}
                polygons={[]}
                lines={route ? [
                  { id: 'route', coordinates: route.geometry, color: ROUTE_COLOR, width: 4 },
                  ...(lastMileM(route) > 20 ? [{ id: 'last-mile', coordinates: [route.geometry[route.geometry.length - 1], route.destination.point] as LngLat[], color: ROUTE_COLOR, width: 2.5, dashed: true }] : []),
                ] : []}
                points={[
                  ...(origin ? [{ id: 'origin', point: origin.point, text: 'A', color: '#15803d', title: `Partida: ${origin.label}` }] : []),
                  ...(destination ? [{ id: 'destination', point: destination.point, text: 'B', color: '#c62828', title: `Destino: ${destination.label}` }] : []),
                  ...(focus ? [{ id: 'focus', point: focus.point, text: String(Number(focus.key) + 1), color: '#f59f00' }] : []),
                ]}
                onPick={mapPicks ? (p) => void pointOrigin(p) : undefined}
                fitKey={`${frame?.fitKey ?? ''}|${route?.computedAt ?? ''}|${origin ? 'a' : ''}|${destination?.point.join(',')}`}
                maxZoom={route || origin ? 17 : 14}
              />
              {googleFailed && <Text fz="xs" c="orange" mt={4}>{googleFailed} Mostrando o mapa OpenStreetMap.</Text>}
            </>
          )}
        </Grid.Col>
      </Grid>
    </Card>
  );
}

/** Resumo do percurso traçado: distância, tempo, vias principais e avisos. */
function RouteSummary({ route }: { route: RouteData }) {
  const roads = mainRoads(route, 3);
  const last = lastMileM(route);
  return (
    <Box p="xs" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 8 }} data-testid="route-summary">
      <Group gap="xs" mb={4}>
        <IconRoute size={18} color={ROUTE_COLOR} />
        <Text fw={700}>{formatDistance(route.distanceM)}</Text>
        <Text c="dimmed">·</Text>
        <Text fw={600}>{formatDuration(route.durationS)}</Text>
        <Text fz="xs" c="dimmed">({route.steps.length} etapas)</Text>
      </Group>
      {roads.length > 0 && <Text fz="xs" c="dimmed">Via {roads.map((r) => r.name).join(', ')}</Text>}
      <Group gap={4} mt={4}>
        {route.hasHighway && <Badge size="xs" variant="light">Rodovia</Badge>}
        {route.hasToll && <Badge size="xs" variant="light" color="orange">Pedágio</Badge>}
        {route.hasFerry && <Badge size="xs" variant="light" color="cyan">Balsa</Badge>}
        <Badge size="xs" variant="outline" color="gray">{/google/i.test(route.provider) ? 'Google Maps' : 'OpenStreetMap'}</Badge>
      </Group>
      {last > 100 && (
        <Text fz="xs" c="orange" mt={4}>
          O ponto do empreendimento fica a {formatDistance(last)} da via mais próxima; o trecho final sai tracejado (acesso a confirmar em campo).
        </Text>
      )}
    </Box>
  );
}
