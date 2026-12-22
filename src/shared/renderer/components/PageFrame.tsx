import * as M from "@mantine/core";
import type { CategoryColorName } from "@shared/renderer/lib/utils";
import type { ReactNode, RefObject } from "react";
import {
  BRIGHT_TEXT,
  CategoryIcon,
  Row,
  SmoothScrollArea,
  type TablerIcon,
} from "./primitives";

export function PageFrame({
  icon,
  color,
  title,
  subtitle,
  badge,
  actions,
  top,
  scrollRef,
  maw,
  children,
  footer,
}: {
  icon: TablerIcon;
  color: CategoryColorName;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  actions?: ReactNode;
  top?: ReactNode;
  scrollRef?: RefObject<HTMLDivElement | null>;
  maw?: number;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <M.Stack
      h="100%"
      gap="md"
      pt="md"
      px="md"
      pb={0}
      maw={maw}
      w={maw ? "100%" : undefined}
      mx={maw ? "auto" : undefined}
    >
      <M.Group
        component="header"
        justify="space-between"
        align="center"
        gap="sm"
        wrap="wrap"
      >
        <M.Group gap="sm" align="center" miw={0} style={{ flex: "1 1 220px" }}>
          <CategoryIcon icon={icon} color={color} size={36} iconSize={18} />
          <M.Stack gap={2} miw={0}>
            <Row>
              <M.Title order={3} c={BRIGHT_TEXT} lineClamp={1}>
                {title}
              </M.Title>
              {badge &&
                (typeof badge === "string" || typeof badge === "number" ? (
                  <M.Badge variant="outline" color={color}>
                    {badge}
                  </M.Badge>
                ) : (
                  badge
                ))}
            </Row>
            {subtitle && (
              <M.Text size="sm" lineClamp={2}>
                {subtitle}
              </M.Text>
            )}
          </M.Stack>
        </M.Group>
        {actions && (
          <M.Group gap="xs" align="center" wrap="wrap" maw="100%" miw={0}>
            {actions}
          </M.Group>
        )}
      </M.Group>
      {top}
      <SmoothScrollArea viewportRef={scrollRef} flex={1} mih={0}>
        {children}
      </SmoothScrollArea>
      {footer}
    </M.Stack>
  );
}
