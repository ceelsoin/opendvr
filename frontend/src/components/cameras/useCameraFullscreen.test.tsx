import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useCameraFullscreen } from "./useCameraFullscreen";

describe("useCameraFullscreen", () => {
  it("opens and closes a viewport overlay when fullscreen is unavailable", () => {
    const { result } = renderHook(() => useCameraFullscreen());
    Object.assign(result.current.containerRef, { current: document.createElement("div") });

    act(() => result.current.open());
    expect(result.current.isFullscreen).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");

    act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(result.current.isFullscreen).toBe(false);
    expect(document.body.style.overflow).toBe("");
  });

  it("falls back to the overlay when the fullscreen request is rejected", async () => {
    const { result } = renderHook(() => useCameraFullscreen());
    const container = document.createElement("div");
    container.requestFullscreen = vi.fn().mockRejectedValue(new Error("unsupported"));
    Object.assign(result.current.containerRef, { current: container });

    await act(async () => result.current.open());
    expect(result.current.overlay).toBe(true);
    act(() => result.current.close());
    expect(result.current.overlay).toBe(false);
  });
});
