import * as M from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import { IconFolderOpen, IconSearch } from "@tabler/icons-react";
import type { Ref } from "react";
import { AppIcon, IconButton } from "./primitives";

export function PathPickerInput({
  value = "",
  onChange,
  label,
  ...rest
}: Omit<M.TextInputProps, "value" | "onChange" | "rightSection"> & {
  value?: string;
  onChange: (value: string) => void;
}) {
  const t = useI18n();
  const browseAriaLabel =
    typeof label === "string" && label
      ? `${t.settingsBrowseDir}: ${label}`
      : t.settingsBrowseDir;

  return (
    <M.TextInput
      {...rest}
      label={label}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      rightSection={
        <IconButton
          icon={IconFolderOpen}
          label={browseAriaLabel}
          tooltip={t.settingsBrowseDir}
          onClick={() =>
            void window.api.system
              .openDialog({
                multiple: false,
                directory: true,
                defaultPath: value || undefined,
              })
              .then((selected) => selected && onChange(selected))
          }
        />
      }
    />
  );
}

export function SearchInput({
  value,
  onChange,
  onClear,
  inputRef,
  ...rest
}: Omit<M.TextInputProps, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const t = useI18n();
  return (
    <M.TextInput
      ref={inputRef}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      leftSection={<AppIcon icon={IconSearch} />}
      rightSection={
        value && (
          <M.CloseButton
            size="sm"
            aria-label={t.ariaClearSearch}
            onClick={() => {
              onChange("");
              onClear?.();
            }}
          />
        )
      }
      {...rest}
    />
  );
}
