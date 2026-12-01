import { Alert, Anchor, Button, Container, List, Paper, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../components/Logo';
import { CONTACT } from './PrivacyPage';

const mail = (subject: string, body: string) => `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap={6}>
      <Title order={3} fz="lg">{title}</Title>
      {children}
    </Stack>
  );
}

/** Solicitação de exclusão de conta e de dados (exigência da Google Play). Página pública. */
export function DeleteAccountPage() {
  return (
    <Container size="md" py="xl">
      <Stack gap="lg">
        <Anchor component={Link} to="/login" underline="never"><Logo /></Anchor>
        <Paper withBorder p="xl" radius="md">
          <Stack gap="lg">
            <div>
              <Title order={1} fz={28}>Exclusão de conta e dados</Title>
              <Text c="dimmed" fz="sm" mt={4}>SustSystem (plataforma web) e SustSystem Campo (app)</Text>
            </div>

            <Section title="Excluir a minha conta">
              <List type="ordered" spacing={4}>
                <List.Item>Envie um e-mail para <Anchor href={`mailto:${CONTACT}`}>{CONTACT}</Anchor> com o assunto “Exclusão de conta”, usando o mesmo e-mail cadastrado no SustSystem.</List.Item>
                <List.Item>Informe seu nome e a organização da qual faz parte.</List.Item>
                <List.Item>Confirmaremos sua identidade respondendo ao e-mail cadastrado.</List.Item>
                <List.Item>A exclusão é concluída em até 30 dias após a confirmação, e você recebe um aviso.</List.Item>
              </List>
              <div>
                <Button component="a" mt="xs" href={mail('Exclusão de conta', 'Solicito a exclusão da minha conta no SustSystem / SustSystem Campo.\n\nNome:\nOrganização:\n')}>
                  Solicitar exclusão da conta
                </Button>
              </div>
              <Text fz="sm" c="dimmed">O administrador da sua organização também pode inativar o seu acesso imediatamente.</Text>
            </Section>

            <Section title="Excluir apenas alguns dados">
              <Text>Você pode pedir a exclusão de dados específicos, como fotos ou levantamentos enviados por você, sem encerrar a conta. Descreva no e-mail o que deseja excluir.</Text>
              <div>
                <Button component="a" variant="light" href={mail('Exclusão de dados', 'Solicito a exclusão dos seguintes dados no SustSystem / SustSystem Campo, mantendo a minha conta.\n\nNome:\nOrganização:\nDados a excluir:\n')}>
                  Solicitar exclusão de dados
                </Button>
              </div>
            </Section>

            <Section title="O que é excluído">
              <List spacing={4}>
                <List.Item>Seu nome, e-mail, senha e vínculos com organizações.</List.Item>
                <List.Item>Suas sessões de acesso.</List.Item>
                <List.Item>Sua identificação nos registros que precisarem ser mantidos.</List.Item>
              </List>
            </Section>

            <Section title="O que pode ser mantido">
              <List spacing={4}>
                <List.Item>Levantamentos, fotos, áreas e plantas já enviados: pertencem à organização que os contratou e continuam com ela. Se quiser excluí-los, peça a ela ou nos envie o pedido, que avaliaremos junto com a organização.</List.Item>
                <List.Item>Nome do responsável técnico em plantas já emitidas, por se tratar de documento técnico.</List.Item>
                <List.Item>Registros exigidos por lei ou necessários à segurança, pelo prazo legal.</List.Item>
              </List>
            </Section>

            <Alert variant="light" color="slateBlue" title="Dados guardados no celular">
              Os levantamentos e fotos ainda não enviados ficam somente no aparelho e são apagados ao desinstalar o app ou limpar os dados dele nas configurações do Android.
            </Alert>

            <Text fz="sm">Veja também a <Anchor component={Link} to="/privacidade">Política de Privacidade</Anchor>.</Text>
          </Stack>
        </Paper>
      </Stack>
    </Container>
  );
}
