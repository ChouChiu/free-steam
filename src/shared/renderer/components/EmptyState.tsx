import { Center, Group, Paper, Stack, Text, ThemeIcon } from "@mantine/core";
import type { ReactNode } from "react";
import classes from "./EmptyState.module.css";

export function EmptyState({
  icon,
  title,
  description,
  actions,
  color = "brand",
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  actions?: ReactNode;
  color?: string;
}) {
  return (
    <Center py={56} px="md" role="status">
      <div className={classes.container}>
        <Paper withBorder p="xl" w="100%">
          <Stack align="center" gap="sm">
            <ThemeIcon
              size={56}
              radius="xl"
              variant="default"
              color={color}
              aria-hidden="true"
            >
              {icon}
            </ThemeIcon>
            <Text
              fw={600}
              size="md"
              ta="center"
              mt={4}
              c="var(--mantine-color-bright)"
            >
              {title}
            </Text>
            {description ? (
              <Text size="sm" ta="center" maw={420} lh={1.55}>
                {description}
              </Text>
            ) : null}
            {actions ? (
              <Group mt="xs" justify="center" gap="xs">
                {actions}
              </Group>
            ) : null}
          </Stack>
        </Paper>
      </div>
    </Center>
  );
}
