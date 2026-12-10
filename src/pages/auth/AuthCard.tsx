import { Box, Center, Paper, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { Logo } from '../../components/Logo';
import { AccessibilityMenu } from '../../a11y/AccessibilityMenu';

export function AuthCard({ title, subtitle, children, width = 420 }: { title: string; subtitle?: string; children: ReactNode; width?: number }) {
  return (
    <Center mih="100vh" p="md" className="auth-bg" component="main" pos="relative">
      <Box pos="absolute" top={12} right={12}><AccessibilityMenu variant="default" /></Box>
      <Stack w="100%" maw={width} gap="lg">
        <Center><Logo size="lg" /></Center>
        <Paper withBorder shadow="sm" p="xl" radius="lg" className="auth-card">
          <Title order={1} fz="h3" mb={4}>{title}</Title>
          {subtitle && <Text c="dimmed" fz="sm" mb="lg">{subtitle}</Text>}
          {children}
        </Paper>
        <Text ta="center" fz="xs" c="dimmed">Plataforma de gestão e engenharia ambiental</Text>
      </Stack>
    </Center>
  );
}
