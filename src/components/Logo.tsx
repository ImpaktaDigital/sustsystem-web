import { Box, Group, Text, ThemeIcon } from '@mantine/core';
import { IconLeaf } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useBrand } from '../brand/BrandContext';

const SIZES = { sm: { h: 26, w: 110 }, md: { h: 38, w: 190 }, lg: { h: 76, w: 300 } } as const;

/** Marca do SustSystem (produto). */
export function ProductLogo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const [icon, glyph, fz] = { sm: [22, 14, 14], md: [30, 18, 18], lg: [40, 24, 24] }[size];
  return (
    <Group gap={8} wrap="nowrap">
      <ThemeIcon size={icon} radius="md" color="brand" aria-hidden>
        <IconLeaf size={glyph} />
      </ThemeIcon>
      <Text fw={750} fz={fz} c="var(--brand-text)" style={{ letterSpacing: 0.3 }}>SustSystem</Text>
    </Group>
  );
}

/** Logo da organização com o nome SustSystem ao lado; sem logo (ou se a imagem falhar), a marca do SustSystem. */
export function Logo({ size = 'md', plate }: { size?: 'sm' | 'md' | 'lg'; /** Placa de fundo para áreas coloridas. */ plate?: boolean }) {
  const { logoUrl, logoOnPrimary, organizationName } = useBrand();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logoUrl]);
  if (!logoUrl || failed) return <ProductLogo size={size} />;

  const { h, w } = SIZES[size];
  const background = logoOnPrimary ? 'var(--brand-plate)' : plate ? '#fff' : undefined;
  const pad = !background ? 0 : size === 'lg' ? 12 : 5;
  const image = (
    <Box className="org-logo" style={{ display: 'inline-flex', background, padding: pad ? `${pad}px ${pad * 2}px` : 0, borderRadius: 10 }}>
      <img
        src={logoUrl}
        alt={organizationName ? `Logo de ${organizationName}` : 'Logo da organização'}
        data-testid="org-logo"
        onError={() => setFailed(true)}
        style={{ display: 'block', maxHeight: h - (size === 'lg' ? 0 : pad), maxWidth: w, width: 'auto', height: 'auto', minHeight: Math.min(20, h), objectFit: 'contain' }}
      />
    </Box>
  );
  // Sobre áreas coloridas (placa) vai só a logo: o nome já está no topo da página
  if (plate) return image;
  return (
    <div className="org-brand" data-size={size}>
      {image}
      <span className="org-brand-name">SustSystem</span>
    </div>
  );
}
