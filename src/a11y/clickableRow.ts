import type { KeyboardEvent } from 'react';

/**
 * Linha de tabela que abre um registro: além do clique, recebe foco pelo Tab e abre com Enter ou Espaço.
 * Uso: <Table.Tr {...clickableRow(() => navigate(...))}>
 */
export function clickableRow(onActivate: () => void) {
  return {
    className: 'clickable-row',
    tabIndex: 0,
    onClick: onActivate,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.target !== e.currentTarget) return; // não intercepta botões e campos dentro da linha
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onActivate();
      }
    },
  };
}
