import { Box, Center, Image, Text } from "@mantine/core";
import { resolveCoverUrl } from "@shared/renderer/lib/coverUrl";
import { IconDeviceGamepad2 } from "@tabler/icons-react";
import { type CSSProperties, memo, useMemo, useState } from "react";
import classes from "./CoverImage.module.css";

function CoverImageInner({
  src,
  fallbackSrc,
  alt,
  vars,
}: {
  src: string;
  fallbackSrc: string;
  alt: string;
  vars: CSSProperties;
}) {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  if (failed || !currentSrc) {
    return (
      <Center className={classes.fallback} style={vars}>
        <IconDeviceGamepad2
          size={28}
          stroke={1.5}
          color="var(--mantine-color-text)"
          aria-hidden="true"
        />
        <Text size="xs" lineClamp={1} px="xs">
          {alt}
        </Text>
      </Center>
    );
  }

  return (
    <Box pos="relative" className={classes.wrapper} style={vars}>
      <Image
        src={currentSrc}
        alt={alt}
        w="100%"
        h="100%"
        fit="cover"
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (currentSrc !== fallbackSrc && fallbackSrc) {
            setCurrentSrc(fallbackSrc);
          } else {
            setFailed(true);
          }
        }}
        className={`${classes.image} ${loaded ? classes.imageLoaded : ""}`}
      />
    </Box>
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
  const resolved = resolveCoverUrl(appId, src);
  const vars = useMemo(
    () =>
      ({
        "--cover-height": height ? `${height}px` : "auto",
        "--cover-aspect-ratio": height ? "auto" : String(aspectRatio),
        "--cover-radius": typeof radius === "number" ? `${radius}px` : radius,
      }) as CSSProperties,
    [height, aspectRatio, radius],
  );

  return (
    <CoverImageInner
      key={resolved}
      src={resolved}
      fallbackSrc={src}
      alt={alt}
      vars={vars}
    />
  );
});
