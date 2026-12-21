import { ScrollArea, type ScrollAreaProps } from "@mantine/core";

/**
 * Lightweight wrapper around Mantine ScrollArea using native compositor scrolling.
 * Zero idle requestAnimationFrame loops and respects platform scroll physics.
 */
export function SmoothScrollArea({
  viewportRef,
  children,
  ...rest
}: ScrollAreaProps) {
  return (
    <ScrollArea
      type="scroll"
      scrollbarSize={6}
      scrollHideDelay={400}
      viewportRef={viewportRef}
      {...rest}
    >
      {children}
    </ScrollArea>
  );
}
