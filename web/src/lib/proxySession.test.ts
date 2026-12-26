import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as ProxySession from "./proxySession";

const probe = vi.fn();
const reload = vi.fn();
let session: typeof ProxySession;

const draft = { title: "Eco" };

async function isPending(promise: Promise<void>): Promise<boolean> {
  const marker = Symbol("pending");
  const first = await Promise.race([
    promise,
    new Promise((resolve) => {
      setTimeout(() => {
        resolve(marker);
      }, 20);
    }),
  ]);
  return first === marker;
}

describe("proxySession", () => {
  beforeEach(async () => {
    vi.resetModules();
    session = await import("./proxySession");
    window.sessionStorage.clear();
    probe.mockReset();
    reload.mockReset();
    probe.mockResolvedValue({ status: 401 });
    vi.stubGlobal("fetch", probe);
    vi.stubGlobal("location", {
      pathname: "/",
      search: "",
      hash: "#/referti",
      reload,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("saves the drafts and reloads once for two parallel failures", async () => {
    session.registerDraft("local-report", "L1", () => draft);
    session.registerDraft("upload-report", "", () => undefined);

    const first = session.holdIfSessionEnded();
    const second = session.holdIfSessionEnded();

    expect(await isPending(first)).toBe(true);
    expect(await isPending(second)).toBe(true);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(probe).toHaveBeenCalledWith("/oauth2/auth", { cache: "no-store" });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(session.savedDrafts("local-report")).toEqual([
      { recordId: "L1", hash: "#/referti" },
    ]);
    expect(session.savedDrafts("upload-report")).toEqual([]);
    expect(session.takeDraft("local-report", "L1")).toEqual(draft);
    expect(session.takeDraft("local-report", "L1")).toBeUndefined();
  });

  it.each([202, 404])("resolves when the probe answers %i", async (status) => {
    probe.mockResolvedValue({ status });
    session.registerDraft("local-report", "L1", () => draft);

    await session.holdIfSessionEnded();
    await session.holdIfSessionEnded();

    expect(probe).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
    expect(window.sessionStorage).toHaveLength(0);
  });

  it("resolves when the probe fails", async () => {
    probe.mockRejectedValue(new Error("down"));

    await session.holdIfSessionEnded();

    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload again within ten seconds", async () => {
    window.sessionStorage.setItem("fts-session-reload", String(Date.now()));

    await session.holdIfSessionEnded();

    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads again after ten seconds", async () => {
    window.sessionStorage.setItem(
      "fts-session-reload",
      String(Date.now() - 11_000),
    );

    expect(await isPending(session.holdIfSessionEnded())).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not warn when the drafts were saved", async () => {
    const add = vi.spyOn(window, "addEventListener");
    session.registerDraft("local-report", "L1", () => draft);

    await isPending(session.holdIfSessionEnded());

    expect(add).not.toHaveBeenCalled();
  });

  it("reloads and warns when the storage fails", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const add = vi.spyOn(window, "addEventListener");
    session.registerDraft("local-report", "L1", () => draft);

    await session.holdIfSessionEnded();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith("beforeunload", expect.any(Function), {
      once: true,
    });
  });

  it("forgets an unregistered editor", async () => {
    session.registerDraft("local-report", "L1", () => draft)();

    await isPending(session.holdIfSessionEnded());

    expect(session.savedDrafts("local-report")).toEqual([]);
  });

  it.each([
    "not json",
    "null",
    '{"title":"x"}',
    '{"hash":1,"draft":{}}',
    '{"hash":"","draft":"x"}',
    '{"hash":"","draft":null}',
  ])("drops the malformed entry %s", (raw) => {
    const key = "fts-draft:/|local-report|L1";
    window.sessionStorage.setItem(key, raw);

    expect(session.takeDraft("local-report", "L1")).toBeUndefined();
    expect(window.sessionStorage.getItem(key)).toBeNull();
  });

  it("restores the route once, without a session end", () => {
    const replaceState = vi
      .spyOn(window.history, "replaceState")
      .mockReturnValue(undefined);
    session.rememberRoute();
    window.location.hash = "";

    session.restoreRoute();
    session.restoreRoute();

    expect(replaceState).toHaveBeenCalledExactlyOnceWith(null, "", "#/referti");
  });

  it("keeps the route of the address", () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    session.rememberRoute();
    window.location.hash = "#/farmaci";

    session.restoreRoute();

    expect(replaceState).not.toHaveBeenCalled();
  });

  it("lists a draft only on the view where it was made", () => {
    window.sessionStorage.setItem(
      "fts-draft:/|local-report|L1",
      JSON.stringify({ hash: "", draft }),
    );

    expect(session.savedDrafts("local-report")).toEqual([]);
    window.location.hash = "#/visite";
    expect(session.savedDrafts("local-report")).toHaveLength(1);
  });

  it("discards a draft", () => {
    window.sessionStorage.setItem(
      "fts-draft:/|local-report|L1",
      JSON.stringify({ hash: "#/referti", draft }),
    );

    session.discardDraft("local-report", "L1");

    expect(window.sessionStorage).toHaveLength(0);
  });

  it("releases the held calls and probes again when saving failed", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    session.registerDraft("local-report", "L1", () => draft);

    await session.holdIfSessionEnded();
    probe.mockResolvedValue({ status: 202 });
    await session.holdIfSessionEnded();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(probe).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event("beforeunload"));
  });

  it.each([
    [401, 1],
    [202, 0],
  ])(
    "probes only once the tab is visible, probe %i",
    async (status, reloads) => {
      probe.mockResolvedValue({ status });
      const visibility = vi
        .spyOn(document, "visibilityState", "get")
        .mockReturnValue("hidden");

      const held = session.holdIfSessionEnded();

      expect(await isPending(held)).toBe(true);
      expect(probe).not.toHaveBeenCalled();
      visibility.mockReturnValue("visible");
      document.dispatchEvent(new Event("visibilitychange"));

      expect(await isPending(held)).toBe(reloads === 1);
      expect(probe).toHaveBeenCalledTimes(1);
      expect(reload).toHaveBeenCalledTimes(reloads);
    },
  );

  it("stores the route at startup and on every change", () => {
    session.rememberRoute();
    expect(window.sessionStorage.getItem("fts-session-route")).toBe(
      "#/referti",
    );

    window.location.hash = "#/farmaci";
    window.dispatchEvent(new Event("hashchange"));
    expect(window.sessionStorage.getItem("fts-session-route")).toBe(
      "#/farmaci",
    );

    window.location.hash = "";
    window.dispatchEvent(new Event("hashchange"));
    expect(window.sessionStorage.getItem("fts-session-route")).toBeNull();
  });

  it("does not reload again after the user stayed with unsaved edits", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    session.registerDraft("local-report", "L1", () => draft);

    await session.holdIfSessionEnded();
    await session.holdIfSessionEnded();

    expect(reload).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("beforeunload"));
  });
});
