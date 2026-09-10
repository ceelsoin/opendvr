export interface WhepSession {
  peerConnection: RTCPeerConnection;
  close: () => void;
}

interface StartWhepSessionOptions {
  signal: AbortSignal;
  onTrack: (event: RTCTrackEvent) => void;
}

function unquoteHeaderValue(value: string): string {
  try {
    return JSON.parse(`"${value}"`) as string;
  } catch {
    return value;
  }
}

/** Parses the WHEP Link headers through which MediaMTX advertises STUN/TURN servers. */
export function parseIceServerLinks(header: string | null): RTCIceServer[] {
  if (!header) return [];

  const servers: RTCIceServer[] = [];
  const linkPattern = /<([^>]+)>\s*;\s*rel="ice-server"(?:\s*;\s*username="((?:\\.|[^"])*)"\s*;\s*credential="((?:\\.|[^"])*)"\s*;\s*credential-type="password")?/gi;
  let match: RegExpExecArray | null;
  while ((match = linkPattern.exec(header)) !== null) {
    const server: RTCIceServer = { urls: match[1] };
    if (match[2] !== undefined) {
      server.username = unquoteHeaderValue(match[2]);
      server.credential = unquoteHeaderValue(match[3]);
    }
    servers.push(server);
  }
  return servers;
}

function waitForIceGathering(peerConnection: RTCPeerConnection, signal: AbortSignal): Promise<void> {
  if (peerConnection.iceGatheringState === "complete") return Promise.resolve();

  return new Promise((resolve, reject) => {
    // Non-trickle ICE keeps the client small and makes the WHEP session a
    // single POST. Host candidates normally arrive immediately; the timeout
    // prevents a misbehaving STUN server from blocking the HLS fallback.
    const timeout = window.setTimeout(finish, 5000);

    function cleanup() {
      window.clearTimeout(timeout);
      peerConnection.removeEventListener("icegatheringstatechange", handleStateChange);
      signal.removeEventListener("abort", handleAbort);
    }

    function finish() {
      cleanup();
      resolve();
    }

    function handleStateChange() {
      if (peerConnection.iceGatheringState === "complete") finish();
    }

    function handleAbort() {
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    }

    peerConnection.addEventListener("icegatheringstatechange", handleStateChange);
    signal.addEventListener("abort", handleAbort, { once: true });
  });
}

async function responseError(response: Response): Promise<Error> {
  const body = await response.text().catch(() => "");
  if (body) {
    try {
      const parsed = JSON.parse(body) as { error?: string };
      if (parsed.error) return new Error(parsed.error);
    } catch {
      // Plain-text response; include it below.
    }
  }
  return new Error(`WHEP request failed (${response.status})${body ? `: ${body}` : ""}`);
}

/** Opens a receive-only WHEP session against MediaMTX. */
export async function startWhepSession(url: string, options: StartWhepSessionOptions): Promise<WhepSession> {
  const iceResponse = await fetch(url, {
    method: "OPTIONS",
    credentials: "same-origin",
    signal: options.signal,
  });
  if (!iceResponse.ok) throw await responseError(iceResponse);

  const peerConnection = new RTCPeerConnection({
    iceServers: parseIceServerLinks(iceResponse.headers.get("Link")),
  });
  let sessionUrl: string | null = null;

  try {
    peerConnection.addTransceiver("video", { direction: "recvonly" });
    peerConnection.addTransceiver("audio", { direction: "recvonly" });
    peerConnection.addEventListener("track", options.onTrack);

    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);
    await waitForIceGathering(peerConnection, options.signal);

    const localSdp = peerConnection.localDescription?.sdp;
    if (!localSdp) throw new Error("WebRTC offer did not contain SDP");

    const answerResponse = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/sdp" },
      body: localSdp,
      signal: options.signal,
    });
    if (answerResponse.status !== 201) throw await responseError(answerResponse);

    const location = answerResponse.headers.get("Location");
    if (location) sessionUrl = new URL(location, window.location.origin).toString();

    const answer = await answerResponse.text();
    await peerConnection.setRemoteDescription({ type: "answer", sdp: answer });
  } catch (error) {
    peerConnection.close();
    throw error;
  }

  let closed = false;
  return {
    peerConnection,
    close: () => {
      if (closed) return;
      closed = true;
      peerConnection.close();
      if (sessionUrl) {
        void fetch(sessionUrl, {
          method: "DELETE",
          credentials: "same-origin",
          keepalive: true,
        }).catch(() => undefined);
      }
    },
  };
}
