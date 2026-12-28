import * as M from "@mantine/core";
import { useMergedRef } from "@mantine/hooks";
import { useI18n } from "@shared/renderer/i18n";
import { IconFolderOpen, IconSearch } from "@tabler/icons-react";
import { type Ref, useRef } from "react";
import { AppIcon } from "./primitives";
import classes from "./primitives.module.css";

export function PathPickerInput({
  value = "",
  onChange,
  label,
  disabled,
  readOnly,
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
      disabled={disabled}
      readOnly={readOnly}
      onChange={(event) => onChange(event.currentTarget.value)}
      rightSectionPointerEvents="all"
      rightSection={
        <M.Tooltip label={t.settingsBrowseDir}>
          <M.UnstyledButton
            type="button"
            className={classes.inputSectionBtn}
            aria-label={browseAriaLabel}
            disabled={disabled || readOnly}
            onClick={() =>
              void window.api.system
                .openDialog({
                  multiple: false,
                  directory: true,
                  defaultPath: value || undefined,
                })
                .then((selected) => selected && onChange(selected))
            }
          >
            <AppIcon icon={IconFolderOpen} size={16} />
          </M.UnstyledButton>
        </M.Tooltip>
      }
    />
  );
}

export function SearchInput({
  value,
  onChange,
  onClear,
  inputRef,
  disabled,
  readOnly,
  ...rest
}: Omit<M.TextInputProps, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const t = useI18n();
  const localRef = useRef<HTMLInputElement>(null);
  const mergedRef = useMergedRef(localRef, inputRef);
  return (
    <M.TextInput
      ref={mergedRef}
      value={value}
      disabled={disabled}
      readOnly={readOnly}
      onChange={(event) => onChange(event.currentTarget.value)}
      leftSection={<AppIcon icon={IconSearch} size={16} />}
      rightSectionPointerEvents="all"
      rightSection={
        value && (
          <M.CloseButton
            size="sm"
            aria-label={t.ariaClearSearch}
            disabled={disabled || readOnly}
            onClick={() => {
              localRef.current?.focus();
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
