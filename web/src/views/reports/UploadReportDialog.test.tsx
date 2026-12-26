import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ReportBody } from "../../api/client";
import { GoogleContext } from "../../google/useGoogle";
import { holdIfSessionEnded, takeDraft } from "../../lib/proxySession";
import { render } from "../../test/render";
import { UploadReportDialog } from "./UploadReportDialog";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  pick: vi.fn(),
}));

vi.mock("../../api/client", () => ({
  api: { POST: mocks.post },
}));

vi.mock("../../lib/googlePicker", () => ({
  pickDriveFile: mocks.pick,
}));

const created: ReportBody = {
  kind: "local",
  kindLabel: "Caricato",
  abstractId: "L1",
  detailId: "",
  repCode: "",
  provider: "Clinica Prova",
  title: "Eco",
  unread: false,
  hidden: false,
  origin: "local",
  nres: null,
};

interface Options {
  connected?: boolean;
  drive?: boolean;
  signIn?: () => Promise<boolean>;
  refresh?: () => void;
  nre?: string;
  defaults?: boolean;
}

function renderDialog(options: Options = {}): {
  onClose: () => void;
  onUploaded: (report: ReportBody) => void;
} {
  const onClose = vi.fn();
  const onUploaded = vi.fn();
  render(
    <GoogleContext
      value={{
        status: {
          configured: true,
          connected: options.connected ?? false,
          clientId: "123456789012-abc.apps.googleusercontent.com",
          drive: options.drive ?? true,
        },
        loading: false,
        error: undefined,
        refresh: options.refresh ?? vi.fn(),
        signIn: options.signIn ?? vi.fn().mockResolvedValue(true),
        disconnect: vi.fn(),
        openSettings: vi.fn(),
      }}
    >
      <UploadReportDialog
        opened
        onClose={onClose}
        onUploaded={onUploaded}
        {...(options.nre === undefined ? {} : { nre: options.nre })}
        {...(options.defaults === true
          ? {
              defaultTitle: "Eco addome",
              defaultDate: "2026-10-01",
              defaultProvider: "Ospedale Esempio",
            }
          : {})}
      />
    </GoogleContext>,
  );
  return { onClose, onUploaded };
}

function pdf(name = "eco.pdf", size = 10): File {
  const file = new File(["x"], name, { type: "application/pdf" });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function sentForm(): FormData {
  const call = mocks.post.mock.calls.find(
    (candidate: unknown[]) => candidate[0] === "/api/reports/local",
  );
  const options: unknown = call?.[1];
  if (
    typeof options === "object" &&
    options !== null &&
    "bodySerializer" in options &&
    typeof options.bodySerializer === "function"
  ) {
    const form: unknown = Reflect.apply(options.bodySerializer, undefined, []);
    if (form instanceof FormData) {
      return form;
    }
  }
  throw new Error("no form sent");
}

async function chooseFile(file: File): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) {
    throw new Error("missing file input");
  }
  await userEvent.upload(input, file, { applyAccept: false });
}

describe("UploadReportDialog", () => {
  beforeEach(() => {
    mocks.post.mockReset();
    mocks.pick.mockReset();
  });

  it("disables Carica until a file is chosen", () => {
    renderDialog();

    expect(screen.getByRole("button", { name: "Carica" })).toBeDisabled();
  });

  it("prefills the defaults", () => {
    renderDialog({ defaults: true });

    expect(screen.getByLabelText("Titolo")).toHaveValue("Eco addome");
    expect(screen.getByLabelText("Data")).toHaveValue("2026-10-01");
    expect(screen.getByRole("combobox", { name: "Struttura" })).toHaveValue(
      "Ospedale Esempio",
    );
  });

  it("uploads the file with the metadata and the nre as multipart", async () => {
    mocks.post.mockImplementation((path: string) =>
      Promise.resolve(
        path === "/api/facilities/search"
          ? { data: { facilities: [] }, response: { status: 200 } }
          : { data: created, response: { status: 201 } },
      ),
    );
    const { onClose, onUploaded } = renderDialog({ nre: "0123A" });

    await chooseFile(pdf());
    await userEvent.type(screen.getByLabelText("Titolo"), "Eco");
    await userEvent.type(screen.getByLabelText("Data"), "2026-10-02");
    await userEvent.type(
      screen.getByRole("combobox", { name: "Struttura" }),
      "Clinica Prova",
    );
    await userEvent.click(screen.getByRole("button", { name: "Carica" }));

    await waitFor(() => {
      expect(onUploaded).toHaveBeenCalledWith(created);
    });
    expect(onClose).toHaveBeenCalled();
    expect(
      mocks.post.mock.calls.some(
        (call: unknown[]) => call[0] === "/api/reports/local",
      ),
    ).toBe(true);
    const form = sentForm();
    const sentFile = form.get("file");
    expect(sentFile instanceof File ? sentFile.name : "").toBe("eco.pdf");
    expect(form.get("title")).toBe("Eco");
    expect(form.get("date")).toBe("2026-10-02");
    expect(form.get("provider")).toBe("Clinica Prova");
    expect(form.get("nre")).toBe("0123A");
  });

  it("omits empty metadata and the nre when not given", async () => {
    mocks.post.mockResolvedValue({ data: created, response: { status: 201 } });
    renderDialog();

    await chooseFile(pdf());
    await userEvent.click(screen.getByRole("button", { name: "Carica" }));

    await waitFor(() => {
      expect(mocks.post).toHaveBeenCalled();
    });
    const form = sentForm();
    expect([...form.keys()]).toEqual(["file"]);
  });

  it("rejects a file over 20 MB without calling the server", async () => {
    renderDialog();

    await chooseFile(pdf("grande.pdf", 21 * 1024 * 1024));

    expect(await screen.findByText("Il file supera i 20 MB")).toBeVisible();
    expect(screen.getByRole("button", { name: "Carica" })).toBeDisabled();
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("shows the 413 message", async () => {
    mocks.post.mockResolvedValue({
      data: undefined,
      response: { status: 413 },
    });
    renderDialog();

    await chooseFile(pdf());
    await userEvent.click(screen.getByRole("button", { name: "Carica" }));

    expect(await screen.findByText("Il file supera i 20 MB")).toBeVisible();
  });

  it("shows the 422 message", async () => {
    mocks.post.mockResolvedValue({
      data: undefined,
      response: { status: 422 },
    });
    renderDialog();

    await chooseFile(pdf());
    await userEvent.click(screen.getByRole("button", { name: "Carica" }));

    expect(
      await screen.findByText("Formato non supportato o file non valido"),
    ).toBeVisible();
  });

  it("shows a generic message when the upload throws", async () => {
    mocks.post.mockRejectedValue(new Error("down"));
    renderDialog();

    await chooseFile(pdf());
    await userEvent.click(screen.getByRole("button", { name: "Carica" }));

    expect(await screen.findByText("Caricamento non riuscito")).toBeVisible();
  });

  it("shows the Drive button when configured with drive and disconnected", () => {
    renderDialog({ connected: false, drive: true });

    expect(
      screen.getByRole("button", { name: "Scegli da Google Drive" }),
    ).toBeVisible();
  });

  it("signs in before the picker request when disconnected", async () => {
    const order: string[] = [];
    const signIn = vi.fn().mockImplementation(() => {
      order.push("signIn");
      return Promise.resolve(true);
    });
    mocks.post.mockImplementation((path: string) => {
      order.push(path);
      return Promise.resolve({ data: undefined, response: { status: 409 } });
    });
    renderDialog({ connected: false, signIn });

    await userEvent.click(
      screen.getByRole("button", { name: "Scegli da Google Drive" }),
    );

    await waitFor(() => {
      expect(order).toEqual(["signIn", "/api/google/picker"]);
    });
  });

  it("does not request the picker when the sign-in fails", async () => {
    const signIn = vi.fn().mockResolvedValue(false);
    renderDialog({ connected: false, signIn });

    await userEvent.click(
      screen.getByRole("button", { name: "Scegli da Google Drive" }),
    );

    await waitFor(() => {
      expect(signIn).toHaveBeenCalled();
    });
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("hides the Drive button when the Picker API key is missing", () => {
    renderDialog({ connected: false, drive: false });

    expect(
      screen.queryByRole("button", { name: "Scegli da Google Drive" }),
    ).toBeNull();
  });

  function mockDrivePick(): {
    accessToken: string;
    apiKey: string;
    appId: string;
  } {
    const credentials = { accessToken: "t", apiKey: "k", appId: "1" };
    mocks.post.mockImplementation((path: string) =>
      Promise.resolve(
        path === "/api/google/picker"
          ? { data: credentials, response: { status: 200 } }
          : { data: created, response: { status: 201 } },
      ),
    );
    mocks.pick.mockResolvedValue({ id: "drive1", name: "eco.pdf" });
    return credentials;
  }

  async function pickFromDrive(): Promise<void> {
    await userEvent.click(
      screen.getByRole("button", { name: "Scegli da Google Drive" }),
    );
    await screen.findByText("eco.pdf");
  }

  it("fills the file slot from Drive without uploading", async () => {
    const credentials = mockDrivePick();
    const { onUploaded, onClose } = renderDialog({ connected: true });

    await pickFromDrive();

    expect(mocks.pick).toHaveBeenCalledWith(credentials);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(onUploaded).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Rimuovi file di Drive" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Carica" })).toBeEnabled();
  });

  it("imports the picked Drive file with the metadata typed after picking", async () => {
    mockDrivePick();
    const { onUploaded, onClose } = renderDialog({
      connected: true,
      nre: "0123A",
    });

    await pickFromDrive();
    await userEvent.type(screen.getByLabelText("Titolo"), "Eco nuovo");
    await userEvent.click(screen.getByRole("button", { name: "Carica" }));

    await waitFor(() => {
      expect(onUploaded).toHaveBeenCalledWith(created);
    });
    expect(onClose).toHaveBeenCalled();
    expect(mocks.post).toHaveBeenCalledWith("/api/reports/local/drive", {
      body: { fileId: "drive1", title: "Eco nuovo", nre: "0123A" },
    });
  });

  it("clears the Drive file with the remove control", async () => {
    mockDrivePick();
    renderDialog({ connected: true });

    await pickFromDrive();
    await userEvent.click(
      screen.getByRole("button", { name: "Rimuovi file di Drive" }),
    );

    expect(screen.queryByText("eco.pdf")).toBeNull();
    expect(screen.getByRole("button", { name: "Carica" })).toBeDisabled();
  });

  it("uploads a local file chosen after a Drive pick", async () => {
    mockDrivePick();
    mocks.post.mockImplementation((path: string) =>
      Promise.resolve(
        path === "/api/google/picker"
          ? {
              data: { accessToken: "t", apiKey: "k", appId: "1" },
              response: { status: 200 },
            }
          : { data: created, response: { status: 201 } },
      ),
    );
    const { onUploaded } = renderDialog({ connected: true });

    await pickFromDrive();
    await chooseFile(pdf("locale.pdf"));
    expect(screen.queryByText("eco.pdf")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Carica" }));

    await waitFor(() => {
      expect(onUploaded).toHaveBeenCalledWith(created);
    });
    const paths = mocks.post.mock.calls.map((call: unknown[]) => call[0]);
    expect(paths).toEqual(["/api/google/picker", "/api/reports/local"]);
  });

  it("keeps the dialog open with nothing selected when the picker is cancelled", async () => {
    mocks.post.mockResolvedValue({
      data: { accessToken: "t", apiKey: "k", appId: "1" },
      response: { status: 200 },
    });
    mocks.pick.mockResolvedValue(null);
    const { onUploaded, onClose } = renderDialog({ connected: true });

    await userEvent.click(
      screen.getByRole("button", { name: "Scegli da Google Drive" }),
    );

    await waitFor(() => {
      expect(mocks.pick).toHaveBeenCalled();
    });
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(onUploaded).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Rimuovi file di Drive" }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Carica" })).toBeDisabled();
  });

  it("explains a picker that is not configured", async () => {
    mocks.post.mockResolvedValue({
      data: undefined,
      response: { status: 409 },
    });
    renderDialog({ connected: true });

    await userEvent.click(
      screen.getByRole("button", { name: "Scegli da Google Drive" }),
    );

    expect(
      await screen.findByText("Aggiungi la API key in Impostazioni Google"),
    ).toBeVisible();
    expect(mocks.pick).not.toHaveBeenCalled();
  });

  it("refreshes and asks to retry on 401", async () => {
    const refresh = vi.fn();
    mocks.post.mockResolvedValue({
      data: undefined,
      response: { status: 401 },
    });
    renderDialog({ connected: true, refresh });

    await userEvent.click(
      screen.getByRole("button", { name: "Scegli da Google Drive" }),
    );

    expect(
      await screen.findByText(
        "Accesso a Google scaduto: premi di nuovo Scegli da Google Drive",
      ),
    ).toBeVisible();
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the import error when the Drive import fails", async () => {
    mocks.post.mockImplementation((path: string) =>
      Promise.resolve(
        path === "/api/google/picker"
          ? {
              data: { accessToken: "t", apiKey: "k", appId: "1" },
              response: { status: 200 },
            }
          : { data: undefined, response: { status: 422 } },
      ),
    );
    mocks.pick.mockResolvedValue({ id: "drive1", name: "x" });
    renderDialog({ connected: true });

    await userEvent.click(
      screen.getByRole("button", { name: "Scegli da Google Drive" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Carica" }),
    );

    expect(
      await screen.findByText("Formato non supportato o file non valido"),
    ).toBeVisible();
  });
});

describe("UploadReportDialog drafts", () => {
  const saved = {
    title: "Eco salvata",
    date: "2026-10-03",
    provider: "Clinica Prova",
    driveFile: { id: "drive1", name: "eco.pdf" },
    fileName: null,
  };

  beforeEach(() => {
    mocks.post.mockReset();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the saved values and Drive file without submitting", () => {
    window.sessionStorage.setItem(
      "fts-draft:/|upload-report|0123A",
      JSON.stringify({ hash: "", draft: saved }),
    );

    renderDialog({ nre: "0123A", defaults: true });

    expect(screen.getByLabelText("Titolo")).toHaveValue("Eco salvata");
    expect(screen.getByLabelText("Data")).toHaveValue("2026-10-03");
    expect(screen.getByRole("combobox", { name: "Struttura" })).toHaveValue(
      "Clinica Prova",
    );
    expect(screen.getByText("eco.pdf")).toBeVisible();
    expect(screen.getByRole("button", { name: "Carica" })).toBeEnabled();
    expect(mocks.post).not.toHaveBeenCalled();
    expect(window.sessionStorage).toHaveLength(0);
  });

  it("saves the typed values at session end", async () => {
    const reload = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 401 }));
    vi.stubGlobal("location", { pathname: "/", search: "", hash: "", reload });
    renderDialog({ defaults: true });
    await chooseFile(pdf());
    await userEvent.type(screen.getByLabelText("Titolo"), " bis");

    void holdIfSessionEnded();

    await waitFor(() => {
      expect(reload).toHaveBeenCalled();
    });
    expect(takeDraft("upload-report", "")).toEqual({
      title: "Eco addome bis",
      date: "2026-10-01",
      provider: "Ospedale Esempio",
      driveFile: null,
      fileName: "eco.pdf",
    });
  });
});

describe("UploadReportDialog chosen local file", () => {
  beforeEach(() => {
    mocks.post.mockReset();
    window.sessionStorage.clear();
  });

  it("asks for the file again when only a file was chosen", async () => {
    window.sessionStorage.setItem(
      "fts-draft:/|upload-report|",
      JSON.stringify({
        hash: "",
        draft: {
          title: "",
          date: "",
          provider: "",
          driveFile: null,
          fileName: "eco.pdf",
        },
      }),
    );
    renderDialog();

    expect(screen.getByText('Scegli di nuovo il file "eco.pdf"')).toBeVisible();
    expect(screen.getByRole("button", { name: "Carica" })).toBeDisabled();

    await chooseFile(pdf());

    expect(screen.queryByText(/Scegli di nuovo il file/)).toBeNull();
  });
});
