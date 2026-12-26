import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PdfViewerModal } from "./PdfViewerModal";
import { render } from "../test/render";

const mocks = vi.hoisted(() => ({
  loadPdf: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock("../lib/pdf", () => ({ loadPdf: mocks.loadPdf }));

function fakePage(): unknown {
  return {
    getViewport: () => ({ width: 100, height: 200 }),
    render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
  };
}

describe("PdfViewerModal", () => {
  beforeEach(() => {
    mocks.loadPdf.mockReset();
    mocks.destroy.mockReset();
    mocks.destroy.mockResolvedValue(undefined);
  });

  it("shows the loader then one canvas per page", async () => {
    mocks.loadPdf.mockReturnValue({
      promise: Promise.resolve({
        numPages: 2,
        getPage: () => Promise.resolve(fakePage()),
      }),
      destroy: mocks.destroy,
    });
    render(
      <PdfViewerModal url="/x.pdf" title="Ricetta" opened onClose={vi.fn()} />,
    );

    expect(screen.getByLabelText("Caricamento PDF")).toBeInTheDocument();
    expect(await screen.findByLabelText("Pagina 1 di 2")).toBeInTheDocument();
    expect(screen.getByLabelText("Pagina 2 di 2")).toBeInTheDocument();
    expect(screen.queryByLabelText("Caricamento PDF")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Ricetta" })).toBeInTheDocument();
  });

  it("cancels the render task bound to itself when closed", async () => {
    const cancelled = vi.fn();
    class RenderTask {
      promise = new Promise<void>(() => undefined);
      private readonly internal = { cancel: cancelled };
      cancel(): void {
        this.internal.cancel();
      }
    }
    mocks.loadPdf.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getPage: () =>
          Promise.resolve({
            getViewport: () => ({ width: 100, height: 200 }),
            render: () => new RenderTask(),
          }),
      }),
      destroy: mocks.destroy,
    });
    const view = render(
      <PdfViewerModal url="/x.pdf" title="Ricetta" opened onClose={vi.fn()} />,
    );
    await screen.findByLabelText("Pagina 1 di 1");
    await waitFor(() => {
      expect(mocks.loadPdf).toHaveBeenCalled();
    });

    view.unmount();

    expect(cancelled).toHaveBeenCalled();
  });

  it("shows an error with a new tab link when loading fails", async () => {
    mocks.loadPdf.mockReturnValue({
      promise: Promise.reject(new Error("401")),
      destroy: mocks.destroy,
    });
    render(
      <PdfViewerModal url="/x.pdf" title="Ricetta" opened onClose={vi.fn()} />,
    );

    expect(
      await screen.findByText("Impossibile aprire il PDF"),
    ).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Apri in una nuova scheda" });
    expect(link).toHaveAttribute("href", "/x.pdf");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("calls onClose and destroys the task on unmount", async () => {
    mocks.loadPdf.mockReturnValue({
      promise: new Promise<never>(() => undefined),
      destroy: mocks.destroy,
    });
    const onClose = vi.fn();
    const { rerender } = render(
      <PdfViewerModal url="/x.pdf" title="Ricetta" opened onClose={onClose} />,
    );
    await userEvent
      .setup()
      .click(await screen.findByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <PdfViewerModal
        url="/x.pdf"
        title="Ricetta"
        opened={false}
        onClose={onClose}
      />,
    );
    await waitFor(() => {
      expect(mocks.destroy).toHaveBeenCalled();
    });
  });

  it("does not load while closed", () => {
    render(
      <PdfViewerModal
        url="/x.pdf"
        title="Ricetta"
        opened={false}
        onClose={vi.fn()}
      />,
    );
    expect(mocks.loadPdf).not.toHaveBeenCalled();
  });
});

describe("PdfViewerModal without a session", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks the proxy when the document answers 401", async () => {
    const probe = vi.fn().mockResolvedValue({ status: 202 });
    vi.stubGlobal("fetch", probe);
    mocks.loadPdf.mockReturnValue({
      promise: Promise.reject(
        Object.assign(new Error("no session"), { status: 401 }),
      ),
      destroy: () => Promise.resolve(),
    });

    render(
      <PdfViewerModal url="/x.pdf" title="Ricetta" opened onClose={vi.fn()} />,
    );

    expect(await screen.findByText("Impossibile aprire il PDF")).toBeVisible();
    expect(probe).toHaveBeenCalledWith("/oauth2/auth", { cache: "no-store" });
  });
});
