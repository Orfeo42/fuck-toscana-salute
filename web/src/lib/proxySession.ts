import { parseRoute } from "./route";

export type DraftEditor = "local-report" | "upload-report" | "google-settings";

export interface SavedDraft {
  recordId: string;
  hash: string;
}

type DraftSource = () => object | undefined;

interface Entry {
  hash: string;
  draft: object;
}

export const unauthorizedStatus = 401;

const probePath = "/oauth2/auth";
const reloadedAtKey = "fts-session-reload";
const routeKey = "fts-session-route";
const draftPrefix = "fts-draft:";
const reloadCooldownMs = 10_000;

const sources = new Map<string, DraftSource>();
let ending: Promise<boolean> | undefined;
let stayedUnsaved = false;

function editorPrefix(editor: DraftEditor): string {
  const { pathname, search } = window.location;
  return `${draftPrefix}${pathname}${search}|${editor}|`;
}

export function registerDraft(
  editor: DraftEditor,
  recordId: string,
  source: DraftSource,
): () => void {
  const key = `${editorPrefix(editor)}${recordId}`;
  sources.set(key, source);
  return () => {
    sources.delete(key);
  };
}

function parseEntry(raw: string): Entry | undefined {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (
    typeof value !== "object" ||
    value === null ||
    !("hash" in value) ||
    !("draft" in value)
  ) {
    return undefined;
  }
  const { hash, draft } = value;
  if (typeof hash !== "string" || typeof draft !== "object" || draft === null) {
    return undefined;
  }
  return { hash, draft };
}

function readEntry(key: string): Entry | undefined {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw === null) {
      return undefined;
    }
    const entry = parseEntry(raw);
    if (entry === undefined) {
      window.sessionStorage.removeItem(key);
    }
    return entry;
  } catch {
    return undefined;
  }
}

function storedKeys(): string[] {
  try {
    return Object.keys(window.sessionStorage);
  } catch {
    return [];
  }
}

export function savedDrafts(editor: DraftEditor): SavedDraft[] {
  const prefix = editorPrefix(editor);
  const { tab } = parseRoute(window.location.hash);
  return storedKeys()
    .filter((key) => key.startsWith(prefix))
    .flatMap((key) => {
      const entry = readEntry(key);
      return entry === undefined || parseRoute(entry.hash).tab !== tab
        ? []
        : [{ recordId: key.slice(prefix.length), hash: entry.hash }];
    });
}

export function discardDraft(editor: DraftEditor, recordId: string): void {
  try {
    window.sessionStorage.removeItem(`${editorPrefix(editor)}${recordId}`);
  } catch {
    return;
  }
}

export function takeDraft(editor: DraftEditor, recordId: string): unknown {
  const entry = readEntry(`${editorPrefix(editor)}${recordId}`);
  discardDraft(editor, recordId);
  return entry?.draft;
}

export function restoreRoute(): void {
  try {
    const hash = window.sessionStorage.getItem(routeKey);
    window.sessionStorage.removeItem(routeKey);
    if (hash !== null && window.location.hash === "") {
      window.history.replaceState(null, "", hash);
    }
  } catch {
    return;
  }
}

function storeRoute(): void {
  try {
    const { hash } = window.location;
    if (hash === "") {
      window.sessionStorage.removeItem(routeKey);
      return;
    }
    window.sessionStorage.setItem(routeKey, hash);
  } catch {
    return;
  }
}

export function rememberRoute(): void {
  storeRoute();
  window.addEventListener("hashchange", storeRoute);
}

function store(key: string, value: string): boolean {
  try {
    window.sessionStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function reloadedRecently(): boolean {
  try {
    const at = Number(window.sessionStorage.getItem(reloadedAtKey));
    return Date.now() - at < reloadCooldownMs;
  } catch {
    return false;
  }
}

function warnBeforeLeaving(event: BeforeUnloadEvent): void {
  event.preventDefault();
}

async function endSession(): Promise<boolean> {
  while (document.visibilityState === "hidden") {
    await new Promise((resolve) => {
      document.addEventListener("visibilitychange", resolve, { once: true });
    });
  }
  try {
    const probe = await fetch(probePath, { cache: "no-store" });
    if (probe.status !== unauthorizedStatus) {
      return false;
    }
  } catch {
    return false;
  }
  if (stayedUnsaved || reloadedRecently()) {
    return false;
  }
  let saved = true;
  for (const [key, source] of sources) {
    const draft = source();
    if (draft !== undefined) {
      const entry = { hash: window.location.hash, draft };
      saved = store(key, JSON.stringify(entry)) && saved;
    }
  }
  store(reloadedAtKey, String(Date.now()));
  stayedUnsaved = !saved;
  if (stayedUnsaved) {
    window.addEventListener("beforeunload", warnBeforeLeaving, { once: true });
  }
  window.location.reload();
  return saved;
}

export async function holdIfSessionEnded(): Promise<void> {
  ending ??= endSession().then((leaving) => {
    if (!leaving) {
      ending = undefined;
    }
    return leaving;
  });
  if (await ending) {
    await new Promise<never>(() => undefined);
  }
}
