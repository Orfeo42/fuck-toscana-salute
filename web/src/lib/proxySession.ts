export type DraftEditor = "local-report" | "upload-report";

export interface ReportDraft {
  title: string;
  date: string;
  provider: string;
  driveFile: { id: string; name: string } | null;
}

export interface SavedDraft {
  recordId: string;
  hash: string;
}

type DraftSource = () => ReportDraft | undefined;

interface Entry {
  hash: string;
  draft: ReportDraft;
}

export const unauthorizedStatus = 401;

const probePath = "/oauth2/auth";
const reloadedAtKey = "fts-session-reload";
const routeKey = "fts-session-route";
const draftPrefix = "fts-draft:";
const reloadCooldownMs = 10_000;

const sources = new Map<string, DraftSource>();
let ending: Promise<boolean> | undefined;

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
    !("title" in value) ||
    !("date" in value) ||
    !("provider" in value) ||
    !("driveFile" in value)
  ) {
    return undefined;
  }
  const { hash, title, date, provider, driveFile } = value;
  if (
    typeof hash !== "string" ||
    typeof title !== "string" ||
    typeof date !== "string" ||
    typeof provider !== "string"
  ) {
    return undefined;
  }
  if (driveFile === null) {
    return { hash, draft: { title, date, provider, driveFile } };
  }
  if (
    typeof driveFile !== "object" ||
    !("id" in driveFile) ||
    !("name" in driveFile) ||
    typeof driveFile.id !== "string" ||
    typeof driveFile.name !== "string"
  ) {
    return undefined;
  }
  const { id, name } = driveFile;
  return {
    hash,
    draft: { title, date, provider, driveFile: { id, name } },
  };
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
  return storedKeys()
    .filter((key) => key.startsWith(prefix))
    .flatMap((key) => {
      const entry = readEntry(key);
      return entry === undefined
        ? []
        : [{ recordId: key.slice(prefix.length), hash: entry.hash }];
    });
}

export function takeDraft(
  editor: DraftEditor,
  recordId: string,
): ReportDraft | undefined {
  const key = `${editorPrefix(editor)}${recordId}`;
  const entry = readEntry(key);
  if (entry === undefined) {
    return undefined;
  }
  window.sessionStorage.removeItem(key);
  return entry.draft;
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
  try {
    const probe = await fetch(probePath, { cache: "no-store" });
    if (probe.status !== unauthorizedStatus) {
      return false;
    }
  } catch {
    return false;
  }
  if (reloadedRecently()) {
    return false;
  }
  let saved = true;
  for (const [key, source] of sources) {
    const draft = source();
    if (draft !== undefined) {
      const entry = { hash: window.location.hash, ...draft };
      saved = store(key, JSON.stringify(entry)) && saved;
    }
  }
  if (window.location.hash !== "") {
    store(routeKey, window.location.hash);
  }
  store(reloadedAtKey, String(Date.now()));
  if (!saved) {
    window.addEventListener("beforeunload", warnBeforeLeaving, { once: true });
  }
  window.location.reload();
  return true;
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
