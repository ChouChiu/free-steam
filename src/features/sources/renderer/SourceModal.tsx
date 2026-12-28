import "@mantine/core/styles/PasswordInput.css";
import * as M from "@mantine/core";
import { useForm } from "@mantine/form";
import { ActionButton, AppIcon } from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import type { SourceConfig, SourceKind } from "@shared/types/index.ts";
import { IconAlertCircle } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import {
  createSourceValidator,
  parseSourceHeadersText,
  type SourceFormValues,
} from "../shared/sourceSchema";
import { useAddSourceMutation, useUpdateSourceMutation } from "./queries";

const EMPTY_FORM_VALUES: SourceFormValues = {
  kind: "git_hub_repo",
  name: "",
  url: "",
  apiKey: "",
  headersText: "",
};

export function SourceModal({
  opened,
  editorId,
  onClose,
  onExit,
  editingSource,
}: {
  opened: boolean;
  editorId: number;
  onClose: (id: number) => void;
  onExit: (id: number) => void;
  editingSource: SourceConfig | null;
}) {
  const t = useI18n();
  const close = () => onClose(editorId);
  return (
    <M.Modal
      opened={opened}
      onClose={close}
      onExitTransitionEnd={() => onExit(editorId)}
      title={editingSource ? t.sourcesEditTitle : t.sourcesModalTitle}
      closeButtonProps={{ "aria-label": t.pkgClose }}
    >
      <SourceEditor
        key={editorId}
        editingSource={editingSource}
        onClose={close}
      />
    </M.Modal>
  );
}

function SourceEditor({
  editingSource,
  onClose,
}: {
  editingSource: SourceConfig | null;
  onClose: () => void;
}) {
  const t = useI18n();
  const addSource = useAddSourceMutation();
  const updateSource = useUpdateSourceMutation();

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [initialValues] = useState<SourceFormValues>(() =>
    editingSource
      ? {
          kind: editingSource.kind,
          name: editingSource.name,
          url: editingSource.repo_or_url,
          apiKey: editingSource.api_key ?? "",
          headersText:
            Object.keys(editingSource.headers ?? {}).length > 0
              ? JSON.stringify(editingSource.headers, null, 2)
              : "",
        }
      : EMPTY_FORM_VALUES,
  );
  const validate = useMemo(() => createSourceValidator(t), [t]);
  const form = useForm<SourceFormValues>({
    name: "source-editor",
    initialValues,
    validate,
  });
  const kind = form.useWatchValue("kind");

  const handleSubmit = form.onSubmit(
    async (values) => {
      setSubmitError(null);
      try {
        const payload = {
          name: values.name.trim(),
          url: values.url.trim(),
          apiKey: values.apiKey.trim() || null,
          kind: values.kind,
          headers:
            values.kind === "http_api"
              ? (parseSourceHeadersText(values.headersText) ?? {})
              : {},
        };
        if (editingSource) {
          await updateSource.mutateAsync({
            sourceId: editingSource.id,
            ...payload,
          });
        } else {
          await addSource.mutateAsync(payload);
        }
        onClose();
      } catch (error) {
        setSubmitError(String(error));
      }
    },
    (errors) => {
      const first = Object.keys(errors)[0];
      if (first) form.focusInput(first);
    },
  );

  return (
    <form onSubmit={handleSubmit} noValidate>
      <M.Stack gap="sm">
        <M.SegmentedControl
          fullWidth
          aria-label={t.ariaSourceKind}
          value={kind}
          onChange={(value) => form.setFieldValue("kind", value as SourceKind)}
          data={[
            { label: t.sourcesKindGithub, value: "git_hub_repo" },
            { label: t.sourcesKindHttp, value: "http_api" },
          ]}
        />
        <M.TextInput
          label={t.sourcesName}
          data-autofocus
          placeholder="ManifestHub"
          required
          {...form.getInputProps("name")}
        />
        <M.TextInput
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
        {kind === "http_api" && (
          <>
            <M.PasswordInput
              label={t.sourcesApiKey}
              placeholder="Optional API key"
              visibilityToggleButtonProps={{
                "aria-label": t.ariaTogglePassword,
              }}
              {...form.getInputProps("apiKey")}
            />
            <M.Textarea
              label={t.sourcesHeaders}
              description={t.sourcesHeadersHint}
              placeholder='{"Referer": "https://example.com/"}'
              autosize
              minRows={2}
              maxRows={6}
              {...form.getInputProps("headersText")}
            />
          </>
        )}
        {submitError && (
          <M.Alert
            variant="outline"
            color="red"
            p="xs"
            role="alert"
            icon={<AppIcon icon={IconAlertCircle} size={16} />}
          >
            <M.Text size="xs">{submitError}</M.Text>
          </M.Alert>
        )}
        <M.Group justify="flex-end" mt="xs">
          <ActionButton secondary onClick={onClose}>
            {t.inspCancel}
          </ActionButton>
          <ActionButton
            type="submit"
            loading={
              editingSource ? updateSource.isPending : addSource.isPending
            }
          >
            {editingSource ? t.sourcesEditSubmit : t.sourcesAddSubmit}
          </ActionButton>
        </M.Group>
      </M.Stack>
    </form>
  );
}
