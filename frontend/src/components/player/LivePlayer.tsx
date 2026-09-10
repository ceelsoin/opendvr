import { useCallback, useState } from "react";
import { HlsPlayer } from "./HlsPlayer";
import { WebRtcPlayer } from "./WebRtcPlayer";

interface LivePlayerProps {
  pathName: string;
  className?: string;
}

/** Uses low-latency WebRTC first and transparently falls back to HLS. */
export function LivePlayer({ pathName, className }: LivePlayerProps) {
  const [hlsFallbackPath, setHlsFallbackPath] = useState<string | null>(null);
  const useHlsFallback = useCallback(() => setHlsFallbackPath(pathName), [pathName]);

  // Tying fallback state to a path also means switching main/sub streams
  // gets a fresh WebRTC attempt without a synchronous state-reset effect.
  if (hlsFallbackPath === pathName) {
    return <HlsPlayer src={`/hls/${pathName}/index.m3u8`} className={className} />;
  }

  return <WebRtcPlayer src={`/webrtc/${pathName}/whep`} className={className} onUnavailable={useHlsFallback} />;
}
