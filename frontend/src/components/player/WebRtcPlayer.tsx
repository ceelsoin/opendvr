import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { startWhepSession, type WhepSession } from "../../lib/whep";

interface WebRtcPlayerProps {
  src: string;
  className?: string;
  onUnavailable: () => void;
}

type PlayerState = "loading" | "playing" | "error";

/** Low-latency live player. Signaling uses WHEP; media flows over ICE/UDP. */
export function WebRtcPlayer({ src, className, onUnavailable }: WebRtcPlayerProps) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [state, setState] = useState<PlayerState>("loading");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const abortController = new AbortController();
    const receivedStream = new MediaStream();
    let session: WhepSession | null = null;
    let stopped = false;
    let fallbackStarted = false;
    let disconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const fallback = (reason: unknown) => {
      if (stopped || fallbackStarted) return;
      fallbackStarted = true;
      setState("error");
      console.warn("WebRTC unavailable; falling back to HLS", reason);
      onUnavailable();
    };

    const startupTimer = window.setTimeout(() => fallback(new Error("WebRTC connection timed out")), 12000);
    const handlePlaying = () => {
      window.clearTimeout(startupTimer);
      setState("playing");
    };
    video.addEventListener("playing", handlePlaying);

    setState("loading");
    if (typeof RTCPeerConnection === "undefined") {
      fallback(new Error("WebRTC is not supported by this browser"));
    } else {
      void startWhepSession(src, {
        signal: abortController.signal,
        onTrack: (event) => {
          const stream = event.streams[0];
          if (stream) {
            video.srcObject = stream;
          } else {
            receivedStream.addTrack(event.track);
            video.srcObject = receivedStream;
          }
          void video.play().catch(() => undefined);
        },
      })
        .then((openedSession) => {
          if (stopped) {
            openedSession.close();
            return;
          }
          session = openedSession;
          const peerConnection = openedSession.peerConnection;
          peerConnection.addEventListener("connectionstatechange", () => {
            if (stopped) return;
            if (peerConnection.connectionState === "connected") {
              if (disconnectTimer) clearTimeout(disconnectTimer);
              disconnectTimer = null;
            } else if (peerConnection.connectionState === "disconnected") {
              if (disconnectTimer) clearTimeout(disconnectTimer);
              disconnectTimer = setTimeout(() => fallback(new Error("WebRTC peer disconnected")), 3000);
            } else if (peerConnection.connectionState === "failed" || peerConnection.connectionState === "closed") {
              fallback(new Error(`WebRTC peer ${peerConnection.connectionState}`));
            }
          });
        })
        .catch((error: unknown) => {
          if (!abortController.signal.aborted) fallback(error);
        });
    }

    return () => {
      stopped = true;
      abortController.abort();
      window.clearTimeout(startupTimer);
      if (disconnectTimer) clearTimeout(disconnectTimer);
      video.removeEventListener("playing", handlePlaying);
      video.srcObject = null;
      session?.close();
    };
  }, [src, onUnavailable]);

  return (
    <div className={`relative ${className ?? ""}`}>
      <video ref={videoRef} className="h-full w-full object-contain" autoPlay muted playsInline />
      {state !== "playing" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black text-sm text-neutral-500">
          {state === "loading" ? t("player.connecting") : t("player.unavailable")}
        </div>
      )}
    </div>
  );
}
