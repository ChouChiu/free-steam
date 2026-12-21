import {
  Badge,
  Box,
  CopyButton,
  Group,
  Skeleton,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { CoverImage } from "@shared/renderer/components/CoverImage";
import { useI18n, useLang } from "@shared/renderer/i18n";
import { IconCheck, IconCopy } from "@tabler/icons-react";
import { formatReleaseDate } from "../shared/formatReleaseDate";
import classes from "./GameInspectorAside.module.css";

export function InspectorHeader({
  appId,
  title,
  headerUrl,
  installed,
  releaseDate,
  shortDesc,
  loadingDetail,
}: {
  appId: number;
  title: string;
  headerUrl: string;
  installed: boolean;
  releaseDate: string;
  shortDesc: string;
  loadingDetail: boolean;
}) {
  const t = useI18n();
  const lang = useLang();
  const formattedDate = formatReleaseDate(releaseDate, lang);

  return (
    <>
      <Box className={classes.cover}>
        <CoverImage appId={appId} src={headerUrl} alt={title} radius={8} />
      </Box>

      <Stack gap={6}>
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Text
            fw={700}
            size="md"
            lineClamp={2}
            c="var(--mantine-color-bright)"
            className="selectable"
          >
            {title}
          </Text>
          <Badge
            variant="dot"
            color={installed ? "teal" : "gray"}
            className={classes.noShrink}
          >
            {installed ? t.badgeInstalled : t.badgeNotInstalled}
          </Badge>
        </Group>

        <Group gap="xs">
          <CopyButton value={String(appId)}>
            {({ copied, copy }) => (
              <Tooltip label={copied ? t.inspCopyId : t.ariaCopyAppId}>
                <Badge
                  component="button"
                  type="button"
                  size="sm"
                  variant="outline"
                  color={copied ? "teal" : "gray"}
                  className={classes.clickableBadge}
                  aria-label={`${t.ariaCopyAppId} ${appId}`}
                  rightSection={
                    copied ? (
                      <IconCheck size={11} aria-hidden="true" />
                    ) : (
                      <IconCopy size={11} aria-hidden="true" />
                    )
                  }
                  onClick={copy}
                >
                  AppID {appId}
                </Badge>
              </Tooltip>
            )}
          </CopyButton>
          {formattedDate ? (
            <Badge size="sm" variant="default">
              {t.inspReleaseLabel}: {formattedDate}
            </Badge>
          ) : null}
        </Group>

        {loadingDetail && !shortDesc ? (
          <Stack gap={4} aria-label={t.inspLoadingDetail}>
            <Skeleton h={10} w="95%" />
            <Skeleton h={10} w="80%" />
          </Stack>
        ) : shortDesc ? (
          <Text size="xs" lh={1.55} lineClamp={3} className="selectable">
            {shortDesc}
          </Text>
        ) : null}
      </Stack>
    </>
  );
}
