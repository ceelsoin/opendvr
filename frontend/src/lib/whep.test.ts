import { describe, expect, it } from "vitest";
import { parseIceServerLinks } from "./whep";

describe("parseIceServerLinks", () => {
  it("returns an empty list when MediaMTX advertises no ICE servers", () => {
    expect(parseIceServerLinks(null)).toEqual([]);
  });

  it("parses STUN and credentialed TURN Link entries", () => {
    const header =
      '<stun:stun.example.com:3478>; rel="ice-server", <turn:turn.example.com:3478?transport=udp>; rel="ice-server"; username="viewer"; credential="s3cret"; credential-type="password"';

    expect(parseIceServerLinks(header)).toEqual([
      { urls: "stun:stun.example.com:3478" },
      {
        urls: "turn:turn.example.com:3478?transport=udp",
        username: "viewer",
        credential: "s3cret",
      },
    ]);
  });
});
