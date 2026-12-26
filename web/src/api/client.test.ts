import { afterEach, describe, expect, it, vi } from "vitest";

import { api, bookingPdfUrl } from "./client";

describe("bookingPdfUrl", () => {
  it("builds the booking document url", () => {
    expect(bookingPdfUrl("ABC123456789")).toBe(
      "/api/documents/booking?id=ABC123456789",
    );
  });

  it("encodes the booking id", () => {
    expect(bookingPdfUrl("a b&c")).toBe("/api/documents/booking?id=a%20b%26c");
  });
});

describe("api middleware", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function get(status: number): Promise<number> {
    const { response } = await api.GET("/api/session", {
      baseUrl: "http://localhost",
      fetch: () => Promise.resolve(new Response("", { status })),
    });
    return response.status;
  }

  it("asks the proxy on 401 and keeps the answer when the session is alive", async () => {
    const probe = vi.fn().mockResolvedValue({ status: 202 });
    vi.stubGlobal("fetch", probe);

    await expect(get(401)).resolves.toBe(401);
    expect(probe).toHaveBeenCalledWith("/oauth2/auth", { cache: "no-store" });
  });

  it("does not ask the proxy for other statuses", async () => {
    const probe = vi.fn();
    vi.stubGlobal("fetch", probe);

    await expect(get(409)).resolves.toBe(409);
    expect(probe).not.toHaveBeenCalled();
  });
});
