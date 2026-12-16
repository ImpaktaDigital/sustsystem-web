import { Anchor, Container, List, Paper, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ProductLogo } from '../components/Logo';

/** Contato do responsável pelo tratamento (configurável no deploy: VITE_PRIVACY_CONTACT). */
export const CONTACT = (import.meta.env.VITE_PRIVACY_CONTACT as string | undefined) || 'carloeira.dev@gmail.com';
const UPDATED = '30 de novembro de 2026';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap={6}>
      <Title order={3} fz="lg">{title}</Title>
      {children}
    </Stack>
  );
}

/** Política de privacidade do SustSystem (web e app SustSystem Campo). Página pública. */
export function PrivacyPage() {
  return (
    <Container size="md" py="xl">
      <Stack gap="lg">
        <Anchor component={Link} to="/login" underline="never"><ProductLogo /></Anchor>
        <Paper withBorder p="xl" radius="md">
          <Stack gap="lg">
            <div>
              <Title order={1} fz={28}>Política de Privacidade</Title>
              <Text c="dimmed" fz="sm" mt={4}>SustSystem (plataforma web) e SustSystem Campo (app Android/iOS) · atualizada em {UPDATED}</Text>
            </div>

            <Text>
              O SustSystem é um sistema de gestão para consultorias e escritórios de engenharia ambiental: cadastro de clientes e
              empreendimentos, delimitação de áreas, plantas técnicas e levantamentos de campo pelo app SustSystem Campo. Esta
              política explica quais dados tratamos, para quê e quais são os seus direitos, conforme a Lei Geral de Proteção de
              Dados (Lei nº 13.709/2018 — LGPD).
            </Text>

            <Section title="1. Quem usa e quem é responsável pelos dados">
              <Text>
                O sistema é usado por organizações (escritórios e consultorias) e pelas pessoas que elas convidam. Cada organização
                decide quais dados de seus clientes e empreendimentos cadastra e é a controladora desses dados; o SustSystem trata
                esses dados em nome dela, apenas para prestar o serviço.
              </Text>
            </Section>

            <Section title="2. Dados tratados">
              <List spacing={4}>
                <List.Item><b>Conta de usuário:</b> nome, e-mail, organização e perfil de acesso. A senha é armazenada de forma cifrada (hash) e nunca em texto.</List.Item>
                <List.Item><b>Cadastros feitos pela organização:</b> dados de clientes (nome/razão social, CPF/CNPJ, contatos, endereço) e de empreendimentos (endereço, localização, registros fundiários, atividades).</List.Item>
                <List.Item><b>Levantamentos de campo (app):</b> coordenadas das áreas e elementos mapeados, precisão do GPS, observações e o pré-cadastro informado em campo.</List.Item>
                <List.Item><b>Localização do aparelho (app):</b> usada somente enquanto o app está aberto e em uso, para marcar vértices, percursos e elementos. Não coletamos localização em segundo plano.</List.Item>
                <List.Item><b>Câmera e fotos (app):</b> fotos tiradas pelo usuário como evidência do levantamento, com data, posição e direção.</List.Item>
                <List.Item>
                  <b>Escaneamento de ambientes por realidade aumentada (app):</b> as imagens da câmera são processadas no próprio aparelho
                  para reconhecer piso e paredes; elas <b>não são gravadas nem enviadas</b>. Enviamos apenas o resultado (contorno, medidas,
                  pé-direito, portas e janelas) e o modelo do aparelho usado.
                </List.Item>
                <List.Item><b>Registros técnicos:</b> histórico de alterações (quem alterou o quê e quando) e registros de acesso necessários à segurança.</List.Item>
              </List>
              <Text fz="sm" c="dimmed">Não usamos publicidade, não vendemos dados e não usamos ferramentas de rastreamento de terceiros.</Text>
            </Section>

            <Section title="3. Para que usamos os dados">
              <List spacing={4}>
                <List.Item>Prestar o serviço: cadastros, mapas, plantas técnicas, levantamentos e sua revisão pela equipe.</List.Item>
                <List.Item>Autenticar usuários, controlar permissões e manter o histórico de alterações.</List.Item>
                <List.Item>Enviar e-mails do sistema (convites, redefinição de senha).</List.Item>
                <List.Item>Garantir a segurança e o funcionamento da plataforma.</List.Item>
              </List>
              <Text>As bases legais são a execução do contrato com a organização, o cumprimento de obrigações legais e o legítimo interesse na segurança do serviço.</Text>
            </Section>

            <Section title="4. Com quem os dados são compartilhados">
              <Text>Somente com prestadores necessários ao funcionamento do serviço:</Text>
              <List spacing={4}>
                <List.Item>Hospedagem da aplicação, do banco de dados e dos arquivos (Render, Supabase, Vercel).</List.Item>
                <List.Item>Envio de e-mails transacionais (Brevo).</List.Item>
                <List.Item>Mapas, endereços e rotas: OpenStreetMap, Esri (imagens de satélite), Nominatim, Google Maps Platform (mapa interativo do percurso, carregado pelo navegador; busca de endereços e rotas, consultadas pelo nosso servidor), Photon (Komoot), Valhalla (FOSSGIS) e ViaCEP recebem as consultas de mapa, de endereço e de percurso feitas pelo sistema.</List.Item>
                <List.Item>Tradução para Libras: a versão web carrega o VLibras, ferramenta pública do Governo Federal (vlibras.gov.br); o botão dele pode ser ocultado no menu de acessibilidade.</List.Item>
                <List.Item>Google Play Services para RA (ARCore), usado no escaneamento de ambientes, conforme a política de privacidade do Google.</List.Item>
              </List>
              <Text>Os dados de uma organização não são visíveis para outras organizações.</Text>
            </Section>

            <Section title="5. Armazenamento e segurança">
              <Text>
                As comunicações usam conexão criptografada (HTTPS). Fotos e plantas ficam em armazenamento privado, acessível apenas
                por links temporários. No app, os levantamentos ficam salvos no aparelho até serem enviados, para permitir o trabalho
                sem internet.
              </Text>
            </Section>

            <Section title="6. Por quanto tempo guardamos">
              <Text>
                Enquanto a conta ou a organização estiver ativa, ou pelo tempo necessário para cumprir obrigações legais. Registros
                excluídos pela organização deixam de ser exibidos; o histórico técnico é mantido para rastreabilidade.
              </Text>
            </Section>

            <Section title="7. Seus direitos e exclusão de conta">
              <Text>
                Você pode solicitar acesso, correção, portabilidade ou exclusão dos seus dados, e a exclusão da sua conta. Se a sua
                conta pertence a uma organização, o administrador dela também pode inativá-la ou excluí-la. Dados de clientes e
                empreendimentos são de responsabilidade da organização que os cadastrou.
              </Text>
              <Text>
                Veja o passo a passo em <Anchor component={Link} to="/excluir-conta">Exclusão de conta e dados</Anchor>. Para exercer seus direitos ou pedir a exclusão da conta:{' '}
                <Anchor href={`mailto:${CONTACT}`}>{CONTACT}</Anchor>
              </Text>
            </Section>

            <Section title="8. Crianças">
              <Text>O SustSystem é uma ferramenta profissional e não se destina a menores de 18 anos.</Text>
            </Section>

            <Section title="9. Alterações">
              <Text>Esta política pode ser atualizada; a data no topo indica a versão vigente. Mudanças relevantes serão comunicadas no sistema.</Text>
            </Section>
          </Stack>
        </Paper>
      </Stack>
    </Container>
  );
}
