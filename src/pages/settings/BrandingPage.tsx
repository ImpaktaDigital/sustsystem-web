import { ActionIcon, Alert, Badge, Button, Card, ColorInput, FileButton, Grid, Group, Stack, Switch, Text, Title, Tooltip, UnstyledButton } from '@mantine/core';
import { IconArrowsExchange, IconPalette, IconPhotoUp, IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import type { Branding } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { brandOf, logoUrlOf, useBrand } from '../../brand/BrandContext';
import { LOGO_ACCEPT, prepareLogo } from '../../brand/logoFile';
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY, isHex, tonesOf } from '../../brand/palette';
import { Logo } from '../../components/Logo';
import { PageHeader } from '../../components/common';
import { notifyError, notifySuccess } from '../../components/notify';

/** Combinações prontas, para quem não tem um manual de marca. */
const PRESETS: Array<{ name: string; primary: string; secondary: string }> = [
  { name: 'SustSystem', primary: DEFAULT_PRIMARY, secondary: DEFAULT_SECONDARY },
  { name: 'Oceano', primary: '#0f4c81', secondary: '#17b1a4' },
  { name: 'Terra', primary: '#7c4a21', secondary: '#d99a2b' },
  { name: 'Grafite', primary: '#263238', secondary: '#f97316' },
  { name: 'Vinho', primary: '#7b1e3a', secondary: '#c9a227' },
  { name: 'Violeta', primary: '#4c2a85', secondary: '#e0559a' },
  { name: 'Petróleo', primary: '#0b5563', secondary: '#8bc34a' },
];

interface Draft {
  primary: string;
  secondary: string;
  logoOnPrimary: boolean;
  /** undefined = mantém a logo salva; null = remove; texto = nova logo (data URL). */
  logo: string | null | undefined;
}

const draftOf = (b: Branding): Draft => ({
  primary: b.primaryColor ?? DEFAULT_PRIMARY, secondary: b.secondaryColor ?? DEFAULT_SECONDARY, logoOnPrimary: b.logoOnPrimary, logo: undefined,
});
/** A cor padrão é guardada como "sem cor", para acompanhar o SustSystem. */
const orNull = (hex: string, fallback: string) => (hex.toLowerCase() === fallback ? null : hex.toLowerCase());

/** Identidade visual da organização: logo e cores, herdadas por todos os membros (só administradores editam). */
export function BrandingPage() {
  const { me, setBranding } = useAuth();
  const { setPreview } = useBrand();
  const saved = me!.organization.branding;
  const [draft, setDraft] = useState<Draft>(() => draftOf(saved));
  const [reading, setReading] = useState(false);

  const valid = isHex(draft.primary) && isHex(draft.secondary);
  const logoUrl = draft.logo === undefined ? logoUrlOf(saved.logoPath) : draft.logo;
  const base = useMemo(() => draftOf(saved), [saved]);
  const dirty = draft.primary.toLowerCase() !== base.primary || draft.secondary.toLowerCase() !== base.secondary || draft.logoOnPrimary !== base.logoOnPrimary || draft.logo !== undefined;

  // O rascunho vale em toda a interface, só para quem está editando, até salvar ou sair da página
  useEffect(() => {
    if (!dirty) return setPreview(null);
    const fallback = brandOf(saved);
    setPreview({
      primaryColor: isHex(draft.primary) ? orNull(draft.primary, DEFAULT_PRIMARY) : fallback.primaryColor,
      secondaryColor: isHex(draft.secondary) ? orNull(draft.secondary, DEFAULT_SECONDARY) : fallback.secondaryColor,
      logoUrl,
      logoOnPrimary: draft.logoOnPrimary,
    });
  }, [draft, dirty, logoUrl, saved, setPreview]);
  useEffect(() => () => setPreview(null), [setPreview]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const pickLogo = async (file: File | null) => {
    if (!file) return;
    setReading(true);
    try {
      const { dataUrl, isLight } = await prepareLogo(file);
      setDraft((d) => ({ ...d, logo: dataUrl, logoOnPrimary: isLight }));
    } catch (e) {
      notifyError(e);
    } finally {
      setReading(false);
    }
  };

  const save = useMutation({
    mutationFn: () => api.patch<Branding>('/organization/branding', {
      primaryColor: orNull(draft.primary, DEFAULT_PRIMARY),
      secondaryColor: orNull(draft.secondary, DEFAULT_SECONDARY),
      logoOnPrimary: draft.logoOnPrimary,
      ...(draft.logo === undefined ? {} : { logo: draft.logo === null ? null : draft.logo.slice(draft.logo.indexOf(',') + 1) }),
    }),
    onSuccess: (branding) => {
      setBranding(branding);
      setDraft(draftOf(branding));
      notifySuccess('Identidade visual atualizada para toda a organização');
    },
    onError: (e) => notifyError(e),
  });

  const primaryTones = valid ? tonesOf(draft.primary) : null;
  const swatches = PRESETS.flatMap((p) => [p.primary, p.secondary]);

  return (
    <>
      <PageHeader
        title="Identidade visual"
        description={`Logo e cores de ${me!.organization.name}, aplicadas para todos os usuários da organização.`}
        actions={dirty ? <Badge color="orange" variant="light" size="lg">Prévia — só você está vendo</Badge> : undefined}
      />
      <Grid>
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Stack>
            <Card withBorder padding="lg">
              <Title order={5} mb={4}>Logo</Title>
              <Text fz="sm" c="dimmed" mb="md">PNG, JPG, WebP ou SVG. As margens vazias são recortadas automaticamente. Prefira fundo transparente.</Text>
              <Group align="center" gap="lg">
                <div className="logo-stage" style={draft.logoOnPrimary ? { background: 'var(--brand-plate)' } : undefined}>
                  {logoUrl ? <img src={logoUrl} alt="Logo selecionada" data-testid="logo-draft" /> : <Text fz="sm" c="dimmed">Sem logo</Text>}
                </div>
                <Stack gap="xs">
                  <FileButton onChange={pickLogo} accept={LOGO_ACCEPT}>
                    {(props) => <Button {...props} variant="light" leftSection={<IconPhotoUp size={16} />} loading={reading}>{logoUrl ? 'Trocar logo' : 'Enviar logo'}</Button>}
                  </FileButton>
                  {logoUrl && (
                    <Button variant="subtle" color="red" leftSection={<IconTrash size={16} />}
                      onClick={() => setDraft((d) => ({ ...d, logo: saved.logoPath ? null : undefined, logoOnPrimary: false }))}>
                      Remover logo
                    </Button>
                  )}
                </Stack>
              </Group>
              <Switch
                mt="md"
                disabled={!logoUrl}
                label="Exibir a logo sobre a cor primária"
                description="Para logos brancas ou claras, que sumiriam no fundo branco"
                checked={draft.logoOnPrimary}
                onChange={(e) => { const checked = e.currentTarget.checked; setDraft((d) => ({ ...d, logoOnPrimary: checked })); }}
              />
            </Card>

            <Card withBorder padding="lg">
              <Title order={5} mb={4}>Cores</Title>
              <Text fz="sm" c="dimmed" mb="md">A primária vai nos botões, menus e destaques; a secundária, nos detalhes.</Text>
              <Group align="flex-start" gap="sm" wrap="wrap">
                <ColorInput flex={1} miw={170} label="Cor primária" format="hex" swatches={swatches} swatchesPerRow={7} value={draft.primary}
                  onChange={(primary) => setDraft((d) => ({ ...d, primary }))} error={!isHex(draft.primary) && 'Cor no formato #RRGGBB'} />
                <Tooltip label="Inverter as cores">
                  <ActionIcon mt={26} size={36} variant="default" aria-label="Inverter as cores" onClick={() => setDraft((d) => ({ ...d, primary: d.secondary, secondary: d.primary }))}>
                    <IconArrowsExchange size={16} />
                  </ActionIcon>
                </Tooltip>
                <ColorInput flex={1} miw={170} label="Cor secundária" format="hex" swatches={swatches} swatchesPerRow={7} value={draft.secondary}
                  onChange={(secondary) => setDraft((d) => ({ ...d, secondary }))} error={!isHex(draft.secondary) && 'Cor no formato #RRGGBB'} />
              </Group>
              {primaryTones?.adjusted && (
                <Alert mt="sm" variant="light" color="yellow" p="xs" fz="sm">Esta cor quase não aparece sobre o branco; será escurecida um pouco nos botões e destaques.</Alert>
              )}
              {primaryTones && !primaryTones.adjusted && primaryTones.on !== '#ffffff' && (
                <Alert mt="sm" variant="light" color="slateBlue" p="xs" fz="sm">Cor clara: os botões terão texto escuro e os links, um tom mais fechado, para boa leitura.</Alert>
              )}
              <Text fz="sm" fw={600} mt="md" mb={6}>Combinações prontas</Text>
              <Group gap="xs">
                {PRESETS.map((p) => {
                  const selected = draft.primary.toLowerCase() === p.primary && draft.secondary.toLowerCase() === p.secondary;
                  return (
                    <UnstyledButton key={p.name} className="brand-preset" data-selected={selected || undefined} aria-pressed={selected} aria-label={`Combinação ${p.name}`}
                      onClick={() => setDraft((d) => ({ ...d, primary: p.primary, secondary: p.secondary }))}>
                      <span style={{ background: `linear-gradient(135deg, ${p.primary} 0 62%, ${p.secondary} 62% 100%)` }} />
                      {p.name}
                    </UnstyledButton>
                  );
                })}
              </Group>
            </Card>

            <Group justify="flex-end">
              <Button variant="default" disabled={!dirty || save.isPending} onClick={() => setDraft(base)}>Descartar</Button>
              <Button leftSection={<IconPalette size={16} />} disabled={!dirty || !valid} loading={save.isPending} onClick={() => save.mutate()}>Salvar para a organização</Button>
            </Group>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 5 }}>
          <Card withBorder padding="lg">
            <Title order={5} mb={4}>Como fica</Title>
            <Text fz="sm" c="dimmed" mb="md">Esta tela inteira já mostra a prévia. Veja também a entrada e o app de campo:</Text>
            <Text fz="xs" c="dimmed" fw={600} mb={4}>TELA DE ENTRADA</Text>
            <div className="mock auth-bg">
              <Logo size="md" />
              <div className="mock-card">
                <b>Entrar</b>
                <i /><i />
                <span className="mock-button">Entrar</span>
              </div>
            </div>
            <Text fz="xs" c="dimmed" fw={600} mt="md" mb={4}>APP DE CAMPO</Text>
            <div className="mock mock-phone">
              <div className="mock-phone-head"><Logo size="sm" /></div>
              <div className="mock-strip" />
              <div className="mock-card"><b>Levantamento</b><i /></div>
              <span className="mock-button">＋ Novo levantamento</span>
            </div>
          </Card>
        </Grid.Col>
      </Grid>
    </>
  );
}
