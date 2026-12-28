import * as M from "@mantine/core";
import type { CategoryColorName } from "@shared/renderer/lib/utils";
import type { ReactNode, RefObject } from "react";
import classes from "./PageFrame.module.css";
import {
  AppIcon,
  BRIGHT_TEXT,
  Row,
  SmoothScrollArea,
  type TablerIcon,
} from "./primitives";

export function PageFrame({
  icon,
  color = "brand",
  title,
  badge,
  actions,
  top,
  scrollRef,
  viewportProps,
  maw,
  children,
  footer,
}: {
  icon: TablerIcon;
  color?: CategoryColorName;
  title: string;
  badge?: ReactNode;
  actions?: ReactNode;
  top?: ReactNode;
  scrollRef?: RefObject<HTMLDivElement | null>;
  viewportProps?: M.ScrollAreaProps["viewportProps"];
  maw?: number;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <M.Stack h="100%" gap={0}>
      <div className={classes.headerBar}>
        <M.Group
          component="header"
          justify="space-between"
          align="center"
          gap="sm"
          wrap="wrap"
          className={classes.headerInner}
        >
          <Row gap="xs" miw={0} className={classes.headerTitleGroup}>
            <span className={classes.headerIcon}>
              <AppIcon icon={icon} size={20} color={color} />
            </span>
            <M.Title
              order={3}
              c={BRIGHT_TEXT}
              lineClamp={1}
              className={classes.headerTitle}
            >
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
          {actions && (
            <M.Group
              gap="xs"
              align="center"
              wrap="wrap"
              maw="100%"
              miw={0}
              className={classes.headerActions}
            >
              {actions}
            </M.Group>
          )}
        </M.Group>
      </div>
      <M.Stack
        flex={1}
        mih={0}
        gap="md"
        pt="md"
        px={{ base: "md", sm: "lg" }}
        pb={0}
        maw={maw}
        w={maw ? "100%" : undefined}
        mx={maw ? "auto" : undefined}
        className={classes.bodyEnter}
      >
        {top}
        <SmoothScrollArea
          viewportRef={scrollRef}
          viewportProps={viewportProps}
          flex={1}
          mih={0}
          classNames={{ content: classes.scrollContent }}
        >
          {children}
        </SmoothScrollArea>
        {footer}
      </M.Stack>
    </M.Stack>
  );
}
