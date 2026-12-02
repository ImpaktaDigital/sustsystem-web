import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Agency, LicenseType, Member, Paginated } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { AGENCY_SPHERE_LABELS, AGENCY_SPHERES } from '../lib/shared';

/** Órgãos ativos agrupados por esfera (para Select). */
export function useAgencyOptions(enabled = true) {
  const q = useQuery({ queryKey: ['environmental-agencies'], queryFn: () => api.get<Agency[]>('/environmental-agencies'), enabled });
  const agencies = q.data ?? [];
  const options = AGENCY_SPHERES.map((sphere) => ({
    group: AGENCY_SPHERE_LABELS[sphere],
    items: agencies.filter((a) => a.sphere === sphere).map((a) => ({
      value: a.id,
      label: `${a.acronym}${a.state && sphere !== 'STATE' ? ` (${a.city ? `${a.city}/` : ''}${a.state})` : a.state ? ` (${a.state})` : ''} — ${a.name}`,
    })),
  })).filter((g) => g.items.length);
  return { agencies, options };
}

export function useLicenseTypes(enabled = true) {
  const q = useQuery({ queryKey: ['license-types'], queryFn: () => api.get<LicenseType[]>('/license-types'), enabled });
  const types = q.data ?? [];
  return { types, options: types.map((t) => ({ value: t.id, label: `${t.acronym} — ${t.name}` })) };
}

/** Membros da equipe (responsáveis); vazio sem `users.read`. */
export function useTeamOptions(enabled = true) {
  const { can } = useAuth();
  const q = useQuery({
    queryKey: ['users', 'team'],
    queryFn: () => api.get<Paginated<Member>>('/users', { status: 'ACTIVE', pageSize: 100 }),
    enabled: enabled && can('users.read'),
  });
  return (q.data?.items ?? []).filter((m) => m.role !== 'CLIENT').map((m) => ({ value: m.id, label: m.name }));
}
