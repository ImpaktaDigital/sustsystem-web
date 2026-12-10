import { Group, Select, Stack, Text, TextInput } from '@mantine/core';
import { CREA_NUMBER_MESSAGE, CREA_NUMBER_RULE, normalizeCreaNumber } from '../lib/shared';
import { UFS } from './AddressFields';

export interface CreaValue {
  creaNumber: string;
  creaState: string | null;
}

/** Valida o CREA no formulário; `required` no perfil Engenheiro / Responsável técnico. Retorna a mensagem de erro ou null. */
export function creaError(v: CreaValue, required: boolean): { number?: string; state?: string } | null {
  const number = normalizeCreaNumber(v.creaNumber);
  if (!number) return required ? { number: 'Informe o CREA do engenheiro / responsável técnico' } : null;
  if (!CREA_NUMBER_RULE.test(number)) return { number: CREA_NUMBER_MESSAGE };
  if (!v.creaState) return { state: 'Informe a UF' };
  return null;
}

/** Corpo enviado à API: número normalizado; vazio apaga o registro. */
export const creaPayload = (v: CreaValue) => {
  const creaNumber = normalizeCreaNumber(v.creaNumber) || null;
  return { creaNumber, creaState: creaNumber ? v.creaState : null };
};

/** Número do CREA + UF do conselho regional (sai nas plantas e relatórios gerados). */
export function CreaInput({ value, onChange, required, errors, showErrors = true }: {
  value: CreaValue;
  onChange: (v: CreaValue) => void;
  required?: boolean;
  errors?: { number?: string; state?: string } | null;
  showErrors?: boolean;
}) {
  return (
    <Stack gap={4}>
      <Group gap="sm" align="flex-start" wrap="nowrap">
        <TextInput
          style={{ flex: 1 }}
          label="CREA"
          placeholder="Ex.: 5061234567"
          withAsterisk={required}
          value={value.creaNumber}
          onChange={(e) => onChange({ ...value, creaNumber: e.currentTarget.value })}
          error={showErrors ? errors?.number : undefined}
          maxLength={20}
        />
        <Select
          w={96}
          label="UF"
          data={UFS}
          searchable
          clearable
          withAsterisk={required || !!value.creaNumber.trim()}
          value={value.creaState}
          onChange={(s) => onChange({ ...value, creaState: s })}
          error={showErrors ? errors?.state : undefined}
        />
      </Group>
      <Text fz="xs" c="dimmed">
        {required ? 'Obrigatório para engenheiro / responsável técnico. ' : ''}Sai nas plantas e relatórios em que a pessoa for a responsável técnica.
      </Text>
    </Stack>
  );
}
