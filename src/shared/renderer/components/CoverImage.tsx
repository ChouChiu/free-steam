import * as M from "@mantine/core";
import { IconDeviceGamepad2 } from "@tabler/icons-react";
import {
  type CSSProperties,
  memo,
  type ReactNode,
  useMemo,
  useState,
} from "react";
import classes from "./CoverImage.module.css";
import { BRIGHT_TEXT, Split } from "./primitives";

function CoverImageInner({
  initialSrc,
  fallbackSrc,
  alt,
  cssVars,
}: {
  initialSrc: string;
  fallbackSrc: string;
  alt: string;
  cssVars: CSSProperties;
}) {
  const [currentSrc, setCurrentSrc] = useState(initialSrc);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  if (failed || !currentSrc) {
    return (
      <M.Center className={classes.coverFallback} style={cssVars}>
        <IconDeviceGamepad2
          size={28}
          stroke={1.5}
          color="var(--mantine-color-text)"
          aria-hidden="true"
        />
        <M.Text size="xs" lineClamp={1} px="xs">
          {alt}
        </M.Text>
      </M.Center>
    );
  }

  return (
    <M.Box
      className={`${classes.coverBox} ${loaded ? "" : classes.coverLoading}`}
      style={cssVars}
    >
      <M.Image
        src={currentSrc}
        alt={alt}
        w="100%"
        h="100%"
        fit="cover"
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() =>
          currentSrc !== fallbackSrc && fallbackSrc
            ? setCurrentSrc(fallbackSrc)
            : setFailed(true)
        }
        className={`${classes.coverImg} ${loaded ? classes.coverLoaded : ""}`}
      />
    </M.Box>
  );
}

export const CoverImage = memo(function CoverImage({
  appId,
  src,
  alt,
  aspectRatio = 460 / 215,
  radius = 0,
  height,
}: {
  appId?: number;
  src: string;
  alt: string;
  aspectRatio?: number;
  radius?: number | string;
  height?: number;
}) {
  const primarySrc = appId && appId > 0 ? `cover://localhost/${appId}` : src;
  const cssVars = useMemo(
    () =>
      ({
        "--cover-h": height ? `${height}px` : "auto",
        "--cover-ar": height ? "auto" : String(aspectRatio),
        "--cover-r": typeof radius === "number" ? `${radius}px` : radius,
      }) as CSSProperties,
    [height, aspectRatio, radius],
  );

  return (
    <CoverImageInner
      key={primarySrc}
      initialSrc={primarySrc}
      fallbackSrc={src}
      alt={alt}
      cssVars={cssVars}
    />
  );
});

export function GameCoverCard({
  appId,
  name,
  headerUrl,
  selected,
  onClick,
  onHover,
  libraryItem = false,
  topLeft,
  topRight,
  quickActions,
  metaRight,
}: {
  appId: number;
  name: string;
  headerUrl: string;
  selected?: boolean;
  onClick: () => void;
  onHover?: () => void;
  libraryItem?: boolean;
  topLeft?: ReactNode;
  topRight?: ReactNode;
  quickActions?: ReactNode;
  metaRight?: ReactNode;
}) {
  return (
    <M.Box className={classes.cardWrap} onMouseEnter={onHover}>
      <M.UnstyledButton
        type="button"
        onClick={onClick}
        className={classes.cardButton}
        aria-pressed={selected}
        aria-label={`${name} (AppID ${appId})`}
        data-library-item={libraryItem ? appId : undefined}
      >
        <M.Card
          p="sm"
          className={`${classes.card} ${selected ? classes.cardSelected : ""}`}
        >
          <M.Card.Section className={classes.cardCover}>
            <CoverImage appId={appId} src={headerUrl} alt={name} />
            {topRight && <div className={classes.cardTopRight}>{topRight}</div>}
          </M.Card.Section>
          <M.Stack gap={6} pt="xs">
            <M.Text fw={600} size="sm" lineClamp={1} c={BRIGHT_TEXT}>
              {name}
            </M.Text>
            <Split>
              <M.Text size="xs" ff="monospace">
                {appId}
              </M.Text>
              {metaRight}
            </Split>
          </M.Stack>
        </M.Card>
      </M.UnstyledButton>
      {topLeft && <div className={classes.cardTopLeft}>{topLeft}</div>}
      {quickActions && (
        <M.Group gap={4} className={classes.cardQuickActions}>
          {quickActions}
        </M.Group>
      )}
    </M.Box>
  );
}

export function CoverCardSkeletonGrid({ count = 8 }: { count?: number }) {
  return (
    <M.SimpleGrid
      cols={{ base: 1, xs: 2, md: 3, lg: 4 }}
      spacing="sm"
      pb="md"
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, index) => index).map((index) => (
        <M.Card key={`sk-${index}`} p="sm">
          <M.Card.Section>
            <M.Skeleton w="100%" radius={0} className={classes.coverSkeleton} />
          </M.Card.Section>
          <M.Stack gap={6} pt="xs">
            <M.Skeleton height={15} width="78%" />
            <M.Group justify="space-between">
              <M.Skeleton height={11} width={54} />
              <M.Skeleton height={15} width={48} />
            </M.Group>
          </M.Stack>
        </M.Card>
      ))}
    </M.SimpleGrid>
  );
}
