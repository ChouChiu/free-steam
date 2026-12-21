import {
  Alert,
  Anchor,
  Button,
  Group,
  Modal,
  PasswordInput,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { useI18n, useLang } from "@shared/renderer/i18n";
import { openExternalLink } from "@shared/renderer/lib/desktop";
import type { SourceConfig, SourceKind } from "@shared/types/index.ts";
import { IconAlertCircle, IconExternalLink } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import {
  createSourceValidator,
  type SourceFormValues,
} from "../shared/sourceSchema";
import { getSourceKeyGuide } from "./keyGuides";
import { useAddSourceMutation, useUpdateSourceMutation } from "./queries";

export function AddSourceModal({
  opened,
  onClose,
  onExitTransitionEnd,
  editingSource = null,
}: {
  opened: boolean;
  onClose: () => void;
  onExitTransitionEnd?: () => void;
  editingSource?: SourceConfig | null;
}) {
  const t = useI18n();
  const lang = useLang();
  const addSource = useAddSourceMutation();
  const updateSource = useUpdateSourceMutation();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [kind, setKind] = useState<SourceKind>("git_hub_repo");
  const [currentUrl, setCurrentUrl] = useState("");

  const isEditing = editingSource !== null;
  const isPending = isEditing ? updateSource.isPending : addSource.isPending;

  const validate = useMemo(
    () =>
      createSourceValidator({
        sourcesValidationRequired: t.sourcesValidationRequired,
        sourcesValidationGithub: t.sourcesValidationGithub,
        sourcesValidationHttp: t.sourcesValidationHttp,
      }),
    [
      t.sourcesValidationGithub,
      t.sourcesValidationHttp,
      t.sourcesValidationRequired,
    ],
  );

  const form = useForm<SourceFormValues>({
    mode: "uncontrolled",
    initialValues: {
      kind: "git_hub_repo",
      name: "",
      url: "",
      apiKey: "",
    },
    validate,
  });

  form.watch("url", ({ value }) => {
    setCurrentUrl(value);
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: sync form only when modal opens or target source changes
  useEffect(() => {
    if (!opened) return;
    setSubmitError(null);
    if (editingSource) {
      setKind(editingSource.kind);
      setCurrentUrl(editingSource.repo_or_url);
      form.setValues({
        kind: editingSource.kind,
        name: editingSource.name,
        url: editingSource.repo_or_url,
        apiKey: editingSource.api_key ?? "",
      });
    } else {
      setKind("git_hub_repo");
      setCurrentUrl("");
      form.setValues({
        kind: "git_hub_repo",
        name: "",
        url: "",
        apiKey: "",
      });
    }
    form.resetDirty();
  }, [opened, editingSource]);

  const keyGuide =
    kind === "http_api"
      ? getSourceKeyGuide({
          id: editingSource?.id,
          repo_or_url: currentUrl,
        })
      : null;
  const keyGuideHint = keyGuide
    ? lang === "zh-cn"
      ? keyGuide.hintZh
      : keyGuide.hintEn
    : "";

  const handleClose = () => {
    onClose();
  };

  // Clear form state only after modal exit animation finishes to prevent visual flash
  const handleExitTransitionEnd = () => {
    setSubmitError(null);
    form.reset();
    onExitTransitionEnd?.();
  };

  const handleSubmit = form.onSubmit(async (values) => {
    setSubmitError(null);
    try {
      const payload = {
        name: values.name.trim(),
        url: values.url.trim(),
        apiKey: values.apiKey.trim() || null,
        kind: values.kind,
      };
      if (editingSource) {
        await updateSource.mutateAsync({
          sourceId: editingSource.id,
          ...payload,
        });
      } else {
        await addSource.mutateAsync(payload);
      }
      handleClose();
    } catch (err) {
      setSubmitError(String(err));
    }
  });

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      onExitTransitionEnd={handleExitTransitionEnd}
      title={isEditing ? t.sourcesEditTitle : t.sourcesModalTitle}
    >
      <form onSubmit={handleSubmit}>
        <Stack gap="sm">
          <SegmentedControl
            fullWidth
            value={kind}
            onChange={(v) => {
              const nextKind = v as SourceKind;
              setKind(nextKind);
              form.setFieldValue("kind", nextKind);
            }}
            data={[
              { label: t.sourcesKindGithub, value: "git_hub_repo" },
              { label: t.sourcesKindHttp, value: "http_api" },
            ]}
          />
          <TextInput
            label={t.sourcesName}
            placeholder="ManifestHub"
            required
            {...form.getInputProps("name")}
          />
          <TextInput
            label={t.sourcesUrl}
            description={t.sourcesUrlHint}
            placeholder={
              kind === "git_hub_repo"
                ? "owner/repo"
                : "https://example.com/api/manifest/{appid}"
            }
            required
            {...form.getInputProps("url")}
          />
          {kind === "http_api" ? (
            <PasswordInput
              label={t.sourcesApiKey}
              placeholder="sk-..."
              description={
                keyGuide ? (
                  <Group gap={6} component="span">
                    <Text size="xs" component="span">
                      {keyGuideHint}
                    </Text>
                    <Anchor
                      href={keyGuide.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => openExternalLink(keyGuide.url, e)}
                      size="xs"
                    >
                      {t.sourcesGetKey} ({keyGuide.label}){" "}
                      <IconExternalLink size={11} aria-hidden="true" />
                    </Anchor>
                  </Group>
                ) : undefined
              }
              {...form.getInputProps("apiKey")}
            />
          ) : null}
          {submitError ? (
            <Alert
              variant="outline"
              color="red"
              p="xs"
              role="alert"
              icon={<IconAlertCircle size={16} aria-hidden="true" />}
            >
              <Text size="xs">{submitError}</Text>
            </Alert>
          ) : null}
          <Group justify="flex-end" mt="xs">
            <Button variant="default" type="button" onClick={handleClose}>
              {t.inspCancel}
            </Button>
            <Button type="submit" loading={isPending}>
              {isEditing ? t.sourcesEditSubmit : t.sourcesAddSubmit}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
