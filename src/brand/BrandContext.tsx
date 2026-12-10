import { MantineProvider } from '@mantine/core';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { API_URL } from '../api/client';
import type { Branding } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { buildTheme } from '../theme';
import type { BrandTones } from './palette';

/** Identidade em uso: a da organização atual ou, na página de configuração, o rascunho ainda não salvo. */
export interface ActiveBrand {
  primaryColor: string | null;
  secondaryColor: string | null;
  logoUrl: string | null;
  logoOnPrimary: boolean;
}

interface BrandValue extends ActiveBrand {
  organizationName: string | null;
  tones: { brand: BrandTones; accent: BrandTones };
  /** Aplica um rascunho em toda a interface, só neste navegador; null volta ao que está salvo. */
  setPreview(brand: ActiveBrand | null): void;
}

const NEUTRAL: ActiveBrand = { primaryColor: null, secondaryColor: null, logoUrl: null, logoOnPrimary: false };
const BrandContext = createContext<BrandValue | null>(null);

export const logoUrlOf = (path: string | null) => (path ? `${API_URL}/api/v1${path}` : null);

export const brandOf = (b: Branding): ActiveBrand => ({
  primaryColor: b.primaryColor, secondaryColor: b.secondaryColor, logoUrl: logoUrlOf(b.logoPath), logoOnPrimary: b.logoOnPrimary,
});

// Última identidade usada neste navegador: evita o "piscar" das cores ao abrir e personaliza a tela de login
const REMEMBER_KEY = 'sustsystem.brand';
interface Remembered { name: string; branding: Branding }

function remembered(): Remembered | null {
  try {
    const r = JSON.parse(localStorage.getItem(REMEMBER_KEY) ?? 'null') as Remembered | null;
    return r?.branding ? r : null;
  } catch {
    return null;
  }
}

/** Páginas que não pertencem a uma organização: sempre com a identidade do SustSystem. */
const NEUTRAL_PATHS = ['/cadastro', '/privacidade', '/excluir-conta'];

export function BrandProvider({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  const { pathname } = useLocation();
  const [preview, setPreview] = useState<ActiveBrand | null>(null);
  const [last, setLast] = useState(remembered);

  useEffect(() => {
    const branding = me?.organization.branding;
    if (!me || !branding) return;
    const value = { name: me.organization.name, branding };
    setLast(value);
    try { localStorage.setItem(REMEMBER_KEY, JSON.stringify(value)); } catch { /* sem storage */ }
  }, [me]);

  const neutral = NEUTRAL_PATHS.includes(pathname);
  const name = neutral ? null : me?.organization.name ?? last?.name ?? null;
  const saved = neutral ? null : me ? me.organization.branding ?? null : last?.branding ?? null;
  const active = useMemo(() => (neutral ? NEUTRAL : preview ?? (saved ? brandOf(saved) : NEUTRAL)), [neutral, preview, saved]);
  const { theme, resolver, tones } = useMemo(() => buildTheme(active.primaryColor, active.secondaryColor), [active.primaryColor, active.secondaryColor]);
  const value = useMemo<BrandValue>(() => ({ ...active, organizationName: name, tones, setPreview }), [active, name, tones]);

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tones.brand.solid);
  }, [tones]);

  useEffect(() => {
    // Só define o título base; o PageHeader de cada página acrescenta o nome dela na frente
    if (!document.title.includes(' · ') || !me) document.title = me && name ? `${name} · SustSystem` : 'SustSystem';
  }, [me, name]);

  useFavicon(active.logoUrl, active.logoOnPrimary ? tones.brand.plate : null);

  return (
    <BrandContext.Provider value={value}>
      <MantineProvider theme={theme} cssVariablesResolver={resolver} defaultColorScheme="auto">{children}</MantineProvider>
    </BrandContext.Provider>
  );
}

/** Ícone da aba com a logo da organização, centralizada num quadrado. */
function useFavicon(logoUrl: string | null, background: string | null) {
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) return;
    const restore = () => { link.type = 'image/svg+xml'; link.href = '/favicon.svg'; };
    if (!logoUrl) return restore();
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const size = 64;
        const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
        const ctx = canvas.getContext('2d')!;
        if (background) {
          ctx.fillStyle = background;
          ctx.fillRect(0, 0, size, size);
        }
        const k = Math.min(size / img.width, size / img.height) * (background ? 0.84 : 1);
        ctx.drawImage(img, (size - img.width * k) / 2, (size - img.height * k) / 2, img.width * k, img.height * k);
        link.type = 'image/png';
        link.href = canvas.toDataURL('image/png');
      } catch { restore(); }
    };
    img.onerror = () => { if (!cancelled) restore(); };
    img.src = logoUrl;
    return () => { cancelled = true; };
  }, [logoUrl, background]);
}

/** Logo para o carimbo das plantas. */
export function usePlantLogo() {
  const { logoUrl, logoOnPrimary, tones } = useBrand();
  return useMemo(() => (logoUrl ? { url: logoUrl, background: logoOnPrimary ? tones.brand.plate : null } : null), [logoUrl, logoOnPrimary, tones]);
}

export function useBrand() {
  const ctx = useContext(BrandContext);
  if (!ctx) throw new Error('useBrand fora do BrandProvider');
  return ctx;
}
