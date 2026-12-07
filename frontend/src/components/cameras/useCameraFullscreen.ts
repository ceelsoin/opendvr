import { useEffect, useRef, useState } from "react";

/** Fullscreen API where available; a viewport-sized overlay on iPhone. */
export function useCameraFullscreen() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [overlay, setOverlay] = useState(false);

  useEffect(() => {
    const onChange = () => setNativeFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    if (!overlay) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOverlay(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [overlay]);

  const open = () => {
    const container = containerRef.current;
    if (!container) return;
    if (!container.requestFullscreen) {
      setOverlay(true);
      return;
    }
    container.requestFullscreen().catch(() => setOverlay(true));
  };

  return { containerRef, isFullscreen: nativeFullscreen || overlay, overlay, open, close: () => setOverlay(false) };
}
