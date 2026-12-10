import { Group, Pagination, Select, Text } from '@mantine/core';
import { type ReactNode, useEffect } from 'react';
import { PAGE_SIZE_OPTIONS, type Paging, useClientPaging } from '../lib/paging';

interface Props {
  paging: Paging;
  /** Total de resultados (com os filtros aplicados). Sem total ainda (carregando) → nada. */
  total: number | undefined;
  /** Nome do item no singular e no plural, ex.: ['cliente', 'clientes']. */
  noun?: [string, string];
  /** Espaçamento interno quando o rodapé fica dentro de um Card sem padding. */
  p?: string;
}

/**
 * Rodapé padrão de todas as listas: "Mostrando 11–20 de 125 clientes", resultados por página e páginas.
 * Ajusta a página sozinho se ela deixar de existir (ex.: depois de excluir o último item da última página).
 */
export function ListPager({ paging, total, noun = ['resultado', 'resultados'], p }: Props) {
  const { page, pageSize, setPage, setPageSize } = paging;
  const pages = total ? Math.ceil(total / pageSize) : 0;
  useEffect(() => {
    if (pages > 0 && page > pages) setPage(pages);
  }, [page, pages, setPage]);

  if (!total) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const label = total === 1 ? noun[0] : noun[1];

  return (
    <Group justify="space-between" gap="sm" wrap="wrap" mt={p ? undefined : 'md'} p={p} className="list-pager">
      <Text fz="sm" c="dimmed" aria-live="polite">
        {pages > 1 ? `Mostrando ${from}–${to} de ${total} ${label}` : `${total} ${label}`}
      </Text>
      <Group gap="sm" wrap="wrap">
        <Group gap={6} wrap="nowrap">
          <Text fz="sm" c="dimmed">Por página</Text>
          <Select
            aria-label="Resultados por página"
            size="xs"
            w={72}
            allowDeselect={false}
            data={PAGE_SIZE_OPTIONS.map((n) => String(n))}
            value={String(pageSize)}
            onChange={(v) => v && setPageSize(Number(v))}
            comboboxProps={{ withinPortal: true }}
          />
        </Group>
        {pages > 1 && <Pagination size="sm" total={pages} value={page} onChange={setPage} />}
      </Group>
    </Group>
  );
}

/**
 * Lista que a API devolve inteira, paginada na tela com a mesma regra global: `children` recebe só os itens da
 * página atual (e o deslocamento, para numerações); o rodapé padrão vem logo abaixo.
 */
export function Paged<T>({ items, noun, resetOn, p, children }: {
  items: readonly T[] | undefined;
  noun?: [string, string];
  resetOn?: unknown[];
  p?: string;
  children: (pageItems: T[], offset: number) => ReactNode;
}) {
  const { paging, pageItems, total, offset } = useClientPaging(items, resetOn);
  return (
    <>
      {children(pageItems, offset)}
      <ListPager paging={paging} total={total} noun={noun} p={p} />
    </>
  );
}
