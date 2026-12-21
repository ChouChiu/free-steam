import {
  ActionIcon,
  TextInput,
  type TextInputProps,
  Tooltip,
} from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import { openDialog } from "@shared/renderer/lib/desktop";
import { IconFolderOpen } from "@tabler/icons-react";

export interface PathPickerInputProps
  extends Omit<TextInputProps, "value" | "onChange" | "rightSection"> {
  value?: string;
  onChange: (value: string) => void;
}

export function PathPickerInput({
  value = "",
  onChange,
  label,
  ...rest
}: PathPickerInputProps) {
  const t = useI18n();
  const labelText = typeof label === "string" ? label : "";
  const ariaLabel = labelText
    ? `${t.settingsBrowseDir}: ${labelText}`
    : t.settingsBrowseDir;

  const handleBrowse = async () => {
    const selected = await openDialog({
      multiple: false,
      directory: true,
      defaultPath: value || undefined,
    });
    if (selected) {
      onChange(selected);
    }
  };

  return (
    <TextInput
      {...rest}
      label={label}
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
      rightSection={
        <Tooltip label={t.settingsBrowseDir}>
          <ActionIcon
            variant="default"
            aria-label={ariaLabel}
            onClick={() => void handleBrowse()}
          >
            <IconFolderOpen size={15} aria-hidden="true" />
          </ActionIcon>
        </Tooltip>
      }
    />
  );
}
