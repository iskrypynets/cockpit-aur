import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { LogViewer } from "./LogViewer";

const SCROLL_HEIGHT = 1000;
const CLIENT_HEIGHT = 300;

function sizeLog(el: HTMLElement, scrollHeight = SCROLL_HEIGHT) {
  Object.defineProperty(el, "scrollHeight", { configurable: true, get: () => scrollHeight });
  Object.defineProperty(el, "clientHeight", { configurable: true, get: () => CLIENT_HEIGHT });
}

function scrollTo(el: HTMLElement, top: number) {
  el.scrollTop = top;
  fireEvent.scroll(el);
}

describe("LogViewer", () => {
  afterEach(() => cleanup());

  it("is a focusable, silent log region with a label", () => {
    render(<LogViewer log="line" aria-label="Upgrade output" />);
    const log = screen.getByRole("log", { name: "Upgrade output" });
    expect(log).toHaveAttribute("tabindex", "0");
    expect(log).toHaveAttribute("aria-live", "off");
  });

  it("defaults the label to Output", () => {
    render(<LogViewer log="line" />);
    expect(screen.getByRole("log", { name: "Output" })).toBeInTheDocument();
  });

  it("follows new output while at the bottom", () => {
    const { rerender } = render(<LogViewer log="a" />);
    const log = screen.getByRole("log");
    sizeLog(log);
    rerender(<LogViewer log={"a\nb"} />);
    expect(log.scrollTop).toBe(SCROLL_HEIGHT);
    expect(screen.queryByRole("button", { name: "Jump to latest" })).not.toBeInTheDocument();
  });

  it("keeps following within 24 px of the bottom", () => {
    const { rerender } = render(<LogViewer log="a" />);
    const log = screen.getByRole("log");
    sizeLog(log);
    scrollTo(log, SCROLL_HEIGHT - CLIENT_HEIGHT - 20);
    rerender(<LogViewer log={"a\nb"} />);
    expect(log.scrollTop).toBe(SCROLL_HEIGHT);
  });

  it("keeps scrollTop and offers Jump to latest after scrolling up, and resumes on click", () => {
    const { rerender } = render(<LogViewer log="a" />);
    const log = screen.getByRole("log");
    sizeLog(log);
    scrollTo(log, 100);

    sizeLog(log, SCROLL_HEIGHT + 200);
    rerender(<LogViewer log={"a\nb"} />);
    expect(log.scrollTop).toBe(100);

    fireEvent.click(screen.getByRole("button", { name: "Jump to latest" }));
    expect(log.scrollTop).toBe(SCROLL_HEIGHT + 200);
    expect(screen.queryByRole("button", { name: "Jump to latest" })).not.toBeInTheDocument();
    expect(log).toHaveFocus();

    sizeLog(log, SCROLL_HEIGHT + 400);
    rerender(<LogViewer log={"a\nb\nc"} />);
    expect(log.scrollTop).toBe(SCROLL_HEIGHT + 400);
  });

  it("copies log to clipboard and displays Copied state", async () => {
    let clipboardText = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          clipboardText = text;
        },
      },
    });
    // Set isSecureContext
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: true,
    });

    render(<LogViewer log="sample log output" />);
    const copyBtn = screen.getByRole("button", { name: "Copy log" });
    expect(copyBtn).toBeInTheDocument();

    fireEvent.click(copyBtn);
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(clipboardText).toBe("sample log output");
  });

  it("falls back to execCommand copy when clipboard API is unavailable", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: undefined,
    });
    let execCommandCalled = false;
    let commandArg = "";
    document.execCommand = (cmd: string) => {
      execCommandCalled = true;
      commandArg = cmd;
      return true;
    };

    render(<LogViewer log="fallback log output" />);
    const copyBtn = screen.getByRole("button", { name: "Copy log" });

    fireEvent.click(copyBtn);
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(execCommandCalled).toBe(true);
    expect(commandArg).toBe("copy");
  });

  it("downloads log as txt file on clicking Download button", () => {
    let clickedHref = "";
    let downloadAttr = "";
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = () => "blob:test";
    URL.revokeObjectURL = () => {};

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clickedHref = this.href;
      downloadAttr = this.download;
    });

    render(<LogViewer log="downloadable log" />);
    const downloadBtn = screen.getByRole("button", { name: "Download log" });
    fireEvent.click(downloadBtn);

    expect(clickSpy).toHaveBeenCalled();
    expect(clickedHref).toBe("blob:test");
    expect(downloadAttr).toMatch(/^cockpit-aur-log-.*\.txt$/);

    clickSpy.mockRestore();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it("shares log via navigator.share when available", async () => {
    let sharedPayload: { title?: string; text?: string } | null = null;
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (payload: { title?: string; text?: string }) => {
        sharedPayload = payload;
      },
    });

    render(<LogViewer log="shareable log" aria-label="Build Output" />);
    const shareBtn = screen.getByRole("button", { name: "Share log" });
    expect(shareBtn).toBeInTheDocument();

    fireEvent.click(shareBtn);
    expect(sharedPayload).toEqual({
      title: "Build Output",
      text: "shareable log",
    });
  });

  it("renders ANSI colored and styled spans", () => {
    const ansiLog = "\x1b[1;31mFatal compilation error\x1b[0m\n\x1b[32mSuccess milestone\x1b[0m";
    render(<LogViewer log={ansiLog} />);
    const errorSpan = screen.getByText("Fatal compilation error");
    expect(errorSpan).toBeInTheDocument();
    expect(errorSpan.style.color).toBe("rgb(248, 113, 113)");
    expect(errorSpan.style.fontWeight).toBe("700");

    const successSpan = screen.getByText("Success milestone");
    expect(successSpan).toBeInTheDocument();
    expect(successSpan.style.color).toBe("rgb(74, 222, 128)");
  });

  it("colorizes semantic AUR and makepkg log lines", () => {
    const aurLog = ":: Searching AUR for updates...\n==> Making package: mypkg\n==> ERROR: check() failed\n==> WARNING: unverified signature\narchive.tar.gz ... Passed";
    render(<LogViewer log={aurLog} />);
    expect(screen.getByText("::")).toBeInTheDocument();
    expect(screen.getByText("==>")).toBeInTheDocument();
    expect(screen.getByText("==> ERROR: check() failed")).toBeInTheDocument();
    expect(screen.getByText("==> WARNING: unverified signature")).toBeInTheDocument();
    expect(screen.getByText("Passed")).toBeInTheDocument();
  });

  it("renders line numbers when showLineNumbers is true", () => {
    const multiLine = "pkgname=foo\npkgver=1.0\npkgrel=1";
    render(<LogViewer log={multiLine} showLineNumbers />);
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("collapses consecutive ALPM progress percentages for the same package in place", () => {
    const progressLog = [
      "[ALPM] Upgrading xapian-core: 10%",
      "[ALPM] Upgrading xapian-core: 12%",
      "[ALPM] Upgrading xapian-core: 69%",
      "[ALPM] Upgrading xapian-core: 100%",
      "[ALPM] Upgrading linux: 25%",
      "[ALPM] Upgrading linux: 100%",
      "[ALPM] Checking package integrity: 50%",
      "[ALPM] Checking package integrity: 100%",
    ].join("\n");

    render(<LogViewer log={progressLog} />);
    expect(screen.queryByText("Upgrading xapian-core: 10%")).not.toBeInTheDocument();
    expect(screen.queryByText("Upgrading xapian-core: 69%")).not.toBeInTheDocument();
    expect(screen.getByText("Upgrading xapian-core: 100%")).toBeInTheDocument();
    expect(screen.queryByText("Upgrading linux: 25%")).not.toBeInTheDocument();
    expect(screen.getByText("Upgrading linux: 100%")).toBeInTheDocument();
    expect(screen.queryByText("Checking package integrity: 50%")).not.toBeInTheDocument();
    expect(screen.getByText("Checking package integrity: 100%")).toBeInTheDocument();
  });

  it("collapses consecutive and interleaved ALPM download progress lines per file", async () => {
    let clipboardText = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          clipboardText = text;
        },
      },
    });
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: true,
    });

    const downloadLog = [
      "[ALPM] Downloading core.db",
      "[ALPM] Downloading core.db.sig",
      "[ALPM] Downloaded core.db",
      "[ALPM] Downloaded core.db.sig",
      "[ALPM] Downloading opencv-5.1.0-5-x86_64.pkg.tar.zst",
      "[ALPM] Downloading opencv-5.1.0-5-x86_64.pkg.tar.zst: 50%",
      "[ALPM] Downloading opencv-5.1.0-5-x86_64.pkg.tar.zst: 100%",
      "[ALPM] Downloading opencv-5.1.0-5-x86_64.pkg.tar.zst.sig",
      "[ALPM] Downloaded opencv-5.1.0-5-x86_64.pkg.tar.zst",
      "[ALPM] Downloading opencv-5.1.0-5-x86_64.pkg.tar.zst.sig: 100%",
      "[ALPM] Downloaded opencv-5.1.0-5-x86_64.pkg.tar.zst.sig",
    ].join("\n");

    render(<LogViewer log={downloadLog} />);
    expect(screen.queryByText(/Downloading core\.db/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Downloading opencv/)).not.toBeInTheDocument();
    expect(screen.getByText("Downloaded core.db")).toBeInTheDocument();
    expect(screen.getByText("Downloaded core.db.sig")).toBeInTheDocument();
    expect(screen.getByText("Downloaded opencv-5.1.0-5-x86_64.pkg.tar.zst")).toBeInTheDocument();
    expect(screen.getByText("Downloaded opencv-5.1.0-5-x86_64.pkg.tar.zst.sig")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Copy log" }));
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(clipboardText).toBe([
      "[ALPM] Downloaded core.db",
      "[ALPM] Downloaded core.db.sig",
      "[ALPM] Downloaded opencv-5.1.0-5-x86_64.pkg.tar.zst",
      "[ALPM] Downloaded opencv-5.1.0-5-x86_64.pkg.tar.zst.sig",
    ].join("\n"));
  });

  it("opens inline console at fixed full-viewport height with large-monitor cap and toggles full-screen mode", () => {
    render(<LogViewer log="line 1\nline 2" aria-label="Console output" />);
    const inlineLog = screen.getByRole("log", { name: "Console output" });
    const expectedHeight = "clamp(320px, calc(100dvh - var(--cockpit-aur-log-offset, 22rem)), 800px)";
    expect(inlineLog.style.height).toBe(expectedHeight);
    expect(inlineLog.style.maxHeight).toBe(expectedHeight);

    const fullScreenBtn = screen.getByRole("button", { name: "Full screen" });
    expect(fullScreenBtn).toBeInTheDocument();

    fireEvent.click(fullScreenBtn);
    const exitBtn = screen.getByRole("button", { name: "Exit full screen" });
    expect(exitBtn).toBeInTheDocument();

    fireEvent.click(exitBtn);
    expect(screen.queryByRole("button", { name: "Exit full screen" })).not.toBeInTheDocument();
  });

  it("measures remaining viewport height dynamically from element position", () => {
    const originalInnerHeight = window.innerHeight;
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute("role") === "log") {
        return { top: 480, left: 0, right: 800, bottom: 800, width: 800, height: 320, x: 0, y: 480, toJSON: () => ({}) } as DOMRect;
      }
      return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });

    try {
      render(<LogViewer log="line 1\nline 2" aria-label="Dynamic height log" />);
      const inlineLog = screen.getByRole("log", { name: "Dynamic height log" });
      // 900 - 480 - 8 (breathing room) = 412px
      expect(inlineLog.style.height).toBe("412px");
      expect(inlineLog.style.maxHeight).toBe("412px");

      // Shrink viewport: should recalculate and clamp to min 200px when very tight
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
      fireEvent(window, new Event("resize"));
      expect(inlineLog.style.height).toBe("200px");
      expect(inlineLog.style.maxHeight).toBe("200px");
    } finally {
      rectSpy.mockRestore();
      Object.defineProperty(window, "innerHeight", { configurable: true, value: originalInnerHeight });
    }
  });
});
