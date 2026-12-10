import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

/**
 * Regra global de paginação: todas as listas do sistema mostram 10 resultados por página por padrão.
 * O usuário pode trocar (10/20/50) em qualquer lista; a escolha vale para todas e fica salva no navegador.
 */
export const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;
export const DEFAULT_PAGE_SIZE = 10;
const STORAGE_KEY = 'sustsystem.pageSize';

const listeners = new Set<() => void>();
function readPageSize(): number {
  try {
    const v = Number(localStorage.getItem(STORAGE_KEY));
    return (PAGE_SIZE_OPTIONS as readonly number[]).includes(v) ? v : DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}
let current = readPageSize();

export function setGlobalPageSize(size: number) {
  current = size;
  try {
    localStorage.setItem(STORAGE_KEY, String(size));
  } catch {
    /* navegador sem armazenamento: vale só nesta sessão */
  }
  listeners.forEach((l) => l());
}

/** Tamanho de página global (reage quando outra lista muda). */
export function useGlobalPageSize() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export interface Paging {
  page: number;
  pageSize: number;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
}

/**
 * Página atual + tamanho global. Volta para a página 1 quando `resetOn` (filtros, busca, aba) ou o tamanho mudam.
 */
export function usePaging(resetOn: unknown[] = []): Paging {
  const pageSize = useGlobalPageSize();
  const [page, setPage] = useState(1);
  const key = JSON.stringify([resetOn, pageSize]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setPage(1);
  }, [key]);
  return { page, pageSize, setPage, setPageSize: setGlobalPageSize };
}

/** Paginação feita na tela, para listas que a API devolve inteiras (configurações, abas de detalhe…). */
export function useClientPaging<T>(items: readonly T[] | undefined, resetOn: unknown[] = []) {
  const paging = usePaging(resetOn);
  const all = items ?? [];
  const pageItems = useMemo(
    () => all.slice((paging.page - 1) * paging.pageSize, paging.page * paging.pageSize),
    [all, paging.page, paging.pageSize],
  );
  return { paging, pageItems, total: all.length, offset: (paging.page - 1) * paging.pageSize };
}
