import { Alert, Button, Center, Code, Paper, Stack, Text } from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import { IconAlertCircle, IconRefresh } from "@tabler/icons-react";
import type { FallbackProps } from "react-error-boundary";

export function ErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
  const t = useI18n();
  const message = error instanceof Error ? error.message : String(error);

  return (
    <Center h="100%" p="lg">
      <Paper withBorder p="lg" maw={520} w="100%">
        <Stack gap="md">
          <Alert
            color="red"
            variant="outline"
            icon={<IconAlertCircle size={18} aria-hidden="true" />}
            title={t.errorBoundaryTitle}
          >
            <Text size="sm">{t.errorBoundaryDesc}</Text>
          </Alert>
          {message ? (
            <Code block className="selectable">
              {message}
            </Code>
          ) : null}
          <Button
            leftSection={<IconRefresh size={15} aria-hidden="true" />}
            onClick={resetErrorBoundary}
          >
            {t.errorBoundaryRetry}
          </Button>
        </Stack>
      </Paper>
    </Center>
  );
}
