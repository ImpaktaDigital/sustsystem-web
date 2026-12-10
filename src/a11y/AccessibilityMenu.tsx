import { ActionIcon, Button, Divider, Group, Popover, SegmentedControl, Stack, Switch, Text, Tooltip, useMantineColorScheme } from '@mantine/core';
import { IconAccessible, IconDeviceDesktop, IconMoon, IconSun, IconTextDecrease, IconTextIncrease } from '@tabler/icons-react';
import { FONT_SCALES, resetPrefs, setPrefs, useA11yPrefs } from './preferences';

/**
 * Botão "Acessibilidade" (topo das telas e páginas de login): tema claro/escuro, tamanho do texto, alto contraste,
 * sublinhar links, reduzir animações e o tradutor de Libras (VLibras).
 */
export function AccessibilityMenu({ variant = 'subtle' }: { variant?: 'subtle' | 'default' }) {
  const prefs = useA11yPrefs();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const idx = FONT_SCALES.indexOf(prefs.fontScale as (typeof FONT_SCALES)[number]);
  const step = (d: number) => setPrefs({ fontScale: FONT_SCALES[Math.min(FONT_SCALES.length - 1, Math.max(0, idx + d))] });

  return (
    <Popover width={300} position="bottom-end" shadow="md" withinPortal trapFocus returnFocus>
      <Popover.Target>
        <Tooltip label="Acessibilidade">
          <ActionIcon variant={variant} size="lg" radius="xl" aria-label="Acessibilidade: tema, tamanho do texto, contraste e Libras">
            <IconAccessible size={20} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="sm" role="group" aria-label="Opções de acessibilidade">
          <Text fw={700} fz="sm">Acessibilidade</Text>

          <div>
            <Text fz="xs" fw={600} c="dimmed" mb={4} id="a11y-theme">Tema</Text>
            <SegmentedControl
              fullWidth size="xs" aria-labelledby="a11y-theme"
              value={colorScheme}
              onChange={(v) => setColorScheme(v as 'light' | 'dark' | 'auto')}
              data={[
                { value: 'light', label: <Group gap={4} wrap="nowrap" justify="center"><IconSun size={14} />Claro</Group> },
                { value: 'dark', label: <Group gap={4} wrap="nowrap" justify="center"><IconMoon size={14} />Escuro</Group> },
                { value: 'auto', label: <Group gap={4} wrap="nowrap" justify="center"><IconDeviceDesktop size={14} />Sistema</Group> },
              ]}
            />
          </div>

          <div>
            <Text fz="xs" fw={600} c="dimmed" mb={4}>Tamanho do texto</Text>
            <Group gap="xs" wrap="nowrap" justify="space-between">
              <ActionIcon variant="default" size="lg" onClick={() => step(-1)} disabled={idx <= 0} aria-label="Diminuir texto"><IconTextDecrease size={18} /></ActionIcon>
              <Text fz="sm" fw={600} aria-live="polite">{Math.round(prefs.fontScale * 100)}%</Text>
              <ActionIcon variant="default" size="lg" onClick={() => step(1)} disabled={idx >= FONT_SCALES.length - 1} aria-label="Aumentar texto"><IconTextIncrease size={18} /></ActionIcon>
            </Group>
          </div>

          <Divider />
          <Switch label="Alto contraste" description="Textos e bordas mais fortes" checked={prefs.highContrast} onChange={(e) => setPrefs({ highContrast: e.currentTarget.checked })} />
          <Switch label="Sublinhar links" checked={prefs.underlineLinks} onChange={(e) => setPrefs({ underlineLinks: e.currentTarget.checked })} />
          <Switch label="Reduzir animações" checked={prefs.reduceMotion} onChange={(e) => setPrefs({ reduceMotion: e.currentTarget.checked })} />
          <Switch
            label="Tradutor de Libras (VLibras)"
            description="Botão no canto da tela que traduz textos para Libras"
            checked={prefs.vlibras}
            onChange={(e) => setPrefs({ vlibras: e.currentTarget.checked })}
          />
          <Divider />
          <Button variant="subtle" size="xs" onClick={() => { resetPrefs(); setColorScheme('auto'); }}>Restaurar padrão</Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
