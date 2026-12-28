import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, ExpandableSection, Flex, FlexItem, Label, Tooltip } from "@patternfly/react-core";
import {
  CheckIcon,
  CompressIcon,
  CopyIcon,
  DownloadIcon,
  ExpandIcon,
  ShareAltIcon,
} from "@patternfly/react-icons";
import { LOG_CONTAINER_HEIGHT } from "../constants";
import { _ } from "../i18n";

interface LogViewerProps {
  log: string;
  placeholder?: string;
  className?: string;
  showLineNumbers?: boolean;
  maxHeight?: string;
  "aria-label"?: string;
}

const FOLLOW_THRESHOLD_PX = 24;

const ANSI_PATTERN = /\x1b\[([0-9;]*)m/g;

export interface StyledSpan {
  text: string;
  color?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
}

const ANSI_FG_COLORS: Record<number, string> = {
  30: "#1e293b", // black
  31: "#f87171", // red
  32: "#4ade80", // green
  33: "#fbbf24", // yellow
  34: "#60a5fa", // blue
  35: "#c084fc", // magenta
  36: "#38bdf8", // cyan
  37: "#f1f5f9", // white
  90: "#94a3b8", // bright black / gray
  91: "#fca5a5", // bright red
  92: "#86efac", // bright green
  93: "#fde047", // bright yellow
  94: "#93c5fd", // bright blue
  95: "#e879f9", // bright magenta
  96: "#67e8f9", // bright cyan
  97: "#ffffff", // bright white
};

export function parseAnsiSpans(line: string): StyledSpan[] {
  const spans: StyledSpan[] = [];
  let currentColor: string | undefined;
  let isBold = false;
  let isDim = false;
  let isItalic = false;
  let isUnderline = false;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const regex = new RegExp(ANSI_PATTERN);

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      const text = line.slice(lastIndex, match.index);
      if (text) {
        spans.push({
          text,
          color: currentColor,
          bold: isBold,
          dim: isDim,
          italic: isItalic,
          underline: isUnderline,
        });
      }
    }

    const codeStr = match[1];
    if (!codeStr || codeStr === "0") {
      currentColor = undefined;
      isBold = false;
      isDim = false;
      isItalic = false;
      isUnderline = false;
    } else {
      const codes = codeStr.split(";").map((c) => parseInt(c, 10));
      for (const code of codes) {
        if (code === 0) {
          currentColor = undefined;
          isBold = false;
          isDim = false;
          isItalic = false;
          isUnderline = false;
        } else if (code === 1) {
          isBold = true;
        } else if (code === 2) {
          isDim = true;
        } else if (code === 3) {
          isItalic = true;
        } else if (code === 4) {
          isUnderline = true;
        } else if (code === 22) {
          isBold = false;
          isDim = false;
        } else if (code === 23) {
          isItalic = false;
        } else if (code === 24) {
          isUnderline = false;
        } else if (code === 39) {
          currentColor = undefined;
        } else if (ANSI_FG_COLORS[code]) {
          currentColor = ANSI_FG_COLORS[code];
        }
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    const text = line.slice(lastIndex);
    if (text) {
      spans.push({
        text,
        color: currentColor,
        bold: isBold,
        dim: isDim,
        italic: isItalic,
        underline: isUnderline,
      });
    }
  }

  return spans;
}

function renderSemanticLineText(text: string): React.ReactNode {
  // Error patterns:
  if (
    /(?:==>\s+ERROR:|->\s+error|error:|failed:|undefined reference to|collect2:\s+error:|make\[\d+\]:\s+\*\*\*.*Error \d+)/i.test(
      text
    )
  ) {
    return (
      <span style={{ color: "var(--pf-t--global--color--status--danger--default, #f87171)", fontWeight: 600 }}>
        {text}
      </span>
    );
  }

  // Warning patterns:
  if (/(?:==>\s+WARNING:|warning:|\[warn(?:ing)?\])/i.test(text)) {
    return (
      <span style={{ color: "var(--pf-t--global--color--status--warning--default, #fbbf24)", fontWeight: 600 }}>
        {text}
      </span>
    );
  }

  // AUR / Makepkg step: ==>
  if (/^\s*==>/.test(text)) {
    const arrowMatch = text.match(/^(\s*==>)\s*(.*)$/);
    if (arrowMatch) {
      return (
        <span>
          <span style={{ color: "#38bdf8", fontWeight: 700 }}>{arrowMatch[1]} </span>
          <span style={{ color: "#e2e8f0", fontWeight: 600 }}>{arrowMatch[2]}</span>
        </span>
      );
    }
  }

  // Substep: ->
  if (/^\s*->/.test(text)) {
    const arrowMatch = text.match(/^(\s*->)\s*(.*)$/);
    if (arrowMatch) {
      return (
        <span>
          <span style={{ color: "#60a5fa", fontWeight: 700 }}>{arrowMatch[1]} </span>
          <span style={{ color: "#cbd5e1" }}>{arrowMatch[2]}</span>
        </span>
      );
    }
  }

  // Header: ::
  if (/^\s*::/.test(text)) {
    const headerMatch = text.match(/^(\s*::)\s*(.*)$/);
    if (headerMatch) {
      return (
        <span>
          <span style={{ color: "#c084fc", fontWeight: 700 }}>{headerMatch[1]} </span>
          <span style={{ color: "#e2e8f0", fontWeight: 600 }}>{headerMatch[2]}</span>
        </span>
      );
    }
  }

  // Passed / Skipped / Failed validation lines (e.g. "kgamma-6.7.5.tar.xz ... Passed")
  if (/\s+\.\.\.\s+(Passed|Skipped|Failed)$/i.test(text)) {
    const vMatch = text.match(/^(.*?\s+\.\.\.\s+)(Passed|Skipped|Failed)$/i);
    if (vMatch) {
      const status = vMatch[2];
      const statusColor =
        status.toLowerCase() === "passed"
          ? "#4ade80"
          : status.toLowerCase() === "failed"
          ? "#f87171"
          : "#94a3b8";
      return (
        <span>
          <span style={{ color: "#e2e8f0" }}>{vMatch[1]}</span>
          <span style={{ color: statusColor, fontWeight: 700 }}>{status}</span>
        </span>
      );
    }
  }

  // Compilation progress: [ 82%] Building CXX object ...
  if (/^\s*\[\s*\d+%\s*\]/.test(text)) {
    const pMatch = text.match(/^(\s*\[\s*\d+%\s*\])\s*(.*)$/);
    if (pMatch) {
      return (
        <span>
          <span style={{ color: "#38bdf8", fontWeight: 700 }}>{pMatch[1]} </span>
          <span style={{ color: "#94a3b8" }}>{pMatch[2]}</span>
        </span>
      );
    }
  }

  // General success milestones:
  if (
    /(?:installed|upgraded|reinstalled|transaction completed|completed successfully|finished)/i.test(
      text
    )
  ) {
    return (
      <span style={{ color: "var(--pf-t--global--color--status--success--default, #4ade80)", fontWeight: 500 }}>
        {text}
      </span>
    );
  }

  // Compiler chatter (CC, CXX, CCLD, make):
  if (/^\s*(?:CC|CXX|CCLD|AR|GEN|LD)\s+/i.test(text) || /^\s*make\[\d+\]:/.test(text)) {
    return <span style={{ color: "#64748b" }}>{text}</span>;
  }

  return <span style={{ color: "#e2e8f0" }}>{text}</span>;
}

export function renderLogLine(line: string, index: number, showLineNumber = false): React.ReactNode {
  const lineGutter = showLineNumber ? (
    <span
      style={{
        display: "inline-block",
        width: "2.75rem",
        textAlign: "right",
        marginRight: "0.85rem",
        color: "#484f58",
        userSelect: "none",
        fontSize: "0.75rem",
      }}
    >
      {index + 1}
    </span>
  ) : null;

  if (!line) {
    return (
      <div key={index} style={{ minHeight: "1.25em" }}>
        {lineGutter}
        &nbsp;
      </div>
    );
  }

  // If the line contains ANSI escape codes, render with exact ANSI styles
  if (line.includes("\x1b[")) {
    const spans = parseAnsiSpans(line);
    return (
      <div key={index} style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", lineHeight: 1.6 }}>
        {lineGutter}
        {spans.map((span, sIdx) => (
          <span
            key={sIdx}
            style={{
              color: span.color ?? "#e2e8f0",
              fontWeight: span.bold ? 700 : undefined,
              opacity: span.dim ? 0.7 : undefined,
              fontStyle: span.italic ? "italic" : undefined,
              textDecoration: span.underline ? "underline" : undefined,
            }}
          >
            {span.text}
          </span>
        ))}
      </div>
    );
  }

  // Check for timestamp and initiator tag [TAG]
  const match = line.match(/^(\[\d{4}-\d{2}-\d{2}T[^\]]+\]\s+)?(\[[A-Za-z0-9_-]+\])\s*(.*)$/);
  if (match) {
    const [, timestamp, initiator, msg] = match;
    let initiatorColor = "#60a5fa";
    const tagUpper = initiator.toUpperCase();
    if (tagUpper.includes("ALPM-SCRIPTLET")) {
      initiatorColor = "#34d399";
    } else if (tagUpper.includes("ALPM")) {
      initiatorColor = "#818cf8";
    } else if (tagUpper.includes("AUR") || tagUpper.includes("YAY") || tagUpper.includes("PARU")) {
      initiatorColor = "#c084fc";
    } else if (tagUpper.includes("COCKPIT")) {
      initiatorColor = "#38bdf8";
    } else if (tagUpper.includes("MIRROR")) {
      initiatorColor = "#2dd4bf";
    }

    return (
      <div key={index} style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", lineHeight: 1.6 }}>
        {lineGutter}
        {timestamp && <span style={{ color: "#64748b", marginRight: "0.5rem" }}>{timestamp.trim()}</span>}
        <span style={{ color: initiatorColor, fontWeight: 700, marginRight: "0.5rem" }}>{initiator}</span>
        {renderSemanticLineText(msg)}
      </div>
    );
  }

  return (
    <div key={index} style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", lineHeight: 1.6 }}>
      {lineGutter}
      {renderSemanticLineText(line)}
    </div>
  );
}

/**
 * Scrollable log output with syntax coloring, terminal controls, and auto-scroll.
 * It follows new lines only while scrolled to within FOLLOW_THRESHOLD_PX of the bottom;
 * scrolling up pauses following.
 */
export const LogViewer: React.FC<LogViewerProps> = ({
  log,
  placeholder,
  className,
  showLineNumbers = false,
  maxHeight = LOG_CONTAINER_HEIGHT,
  "aria-label": ariaLabel = _("Output"),
}) => {
  const inlineRef = useRef<HTMLDivElement>(null);
  const fullscreenRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dialogTitleId = useId();
  const followingRef = useRef(true);
  const [following, setFollowing] = useState(true);
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const useDynamicHeight = maxHeight === LOG_CONTAINER_HEIGHT;
  const [measuredHeight, setMeasuredHeight] = useState<string | null>(null);

  const activeLogEl = () => (isFullscreen ? fullscreenRef.current : inlineRef.current);

  const setFollow = (value: boolean) => {
    followingRef.current = value;
    setFollowing(value);
  };

  useLayoutEffect(() => {
    const el = isFullscreen ? fullscreenRef.current : inlineRef.current;
    if (el && followingRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [log, isFullscreen]);

  useLayoutEffect(() => {
    if (isFullscreen || !useDynamicHeight) {
      setMeasuredHeight(null);
      return;
    }

    let lastTop = -1;
    let lastViewport = -1;

    const updateHeight = () => {
      const el = inlineRef.current;
      if (!el) return;
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      if (viewportHeight <= 0) return;

      const rect = el.getBoundingClientRect();
      // Skip unlaid-out elements (e.g. hidden tabs or jsdom) or scrolled-above elements
      if ((rect.top === 0 && rect.width === 0) || rect.top < 0) return;
      if (rect.top === lastTop && viewportHeight === lastViewport) return;
      lastTop = rect.top;
      lastViewport = viewportHeight;

      let bottomReserve = 8;
      let node: HTMLElement | null = el.parentElement;
      while (node && node !== document.body) {
        const cs = window.getComputedStyle(node);
        bottomReserve +=
          (parseFloat(cs.paddingBottom) || 0) +
          (parseFloat(cs.borderBottomWidth) || 0) +
          (parseFloat(cs.marginBottom) || 0);
        if (node.classList.contains("pf-v6-c-modal-box__body") && node.nextElementSibling) {
          bottomReserve += node.nextElementSibling.getBoundingClientRect().height;
        }
        node = node.parentElement;
      }

      const available = Math.floor(viewportHeight - rect.top - bottomReserve);
      if (available > 0) {
        const clamped = Math.min(800, Math.max(200, available));
        setMeasuredHeight(`${clamped}px`);
      }
    };

    updateHeight();

    window.addEventListener("resize", updateHeight);
    window.visualViewport?.addEventListener("resize", updateHeight);
    const parent = inlineRef.current?.parentElement?.parentElement ?? inlineRef.current?.parentElement;
    const ro = typeof ResizeObserver !== "undefined" && parent ? new ResizeObserver(updateHeight) : null;
    if (ro && parent) ro.observe(parent);

    return () => {
      window.removeEventListener("resize", updateHeight);
      window.visualViewport?.removeEventListener("resize", updateHeight);
      ro?.disconnect();
    };
  }, [isFullscreen, useDynamicHeight]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isFullscreen) {
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") {
          dialog.showModal();
        } else {
          dialog.setAttribute("open", "");
        }
      }
      if (fullscreenRef.current && followingRef.current) {
        fullscreenRef.current.scrollTop = fullscreenRef.current.scrollHeight;
      }
    } else if (dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [isFullscreen]);

  const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= FOLLOW_THRESHOLD_PX;
    if (atBottom !== followingRef.current) setFollow(atBottom);
  };

  const jumpToLatest = () => {
    const el = activeLogEl();
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setFollow(true);
    el.focus();
  };

  const lines = useMemo(() => {
    if (!log) return null;
    const rawLines = log.split(/\r?\n|\r/);
    const result: string[] = [];
    let lastKey: string | null = null;
    // Track active ALPM downloads by filename so interleaved downloads (e.g. .pkg.tar.zst + .sig)
    // update their own line in place instead of duplicating lines.
    const activeDownloadIndices = new Map<string, number>();

    // Identify repeatable progress lines that should overwrite the previous line in place.
    // Lines with the same non-null key collapse into a single updating line.
    const progressLineKey = (text: string): string | null => {
      // Unified ALPM progress: "[ALPM] Upgrading xapian-core: 10%", "[ALPM] Checking keyring: 50%"
      const alpmLabeledProgress = text.match(/^\[ALPM\]\s*(.+?):\s*\d+%$/i);
      if (alpmLabeledProgress) {
        return `alpm-progress:${alpmLabeledProgress[1].toLowerCase()}`;
      }

      // Legacy ALPM transaction/check progress: "[ALPM] [upgrade_start] xapian-core 10%"
      const alpmProgress = text.match(/^\[ALPM\]\s*\[([a-z0-9_]+)\]\s*(.*?)\s+\d+%$/i);
      if (alpmProgress) {
        return `alpm:${alpmProgress[1].toLowerCase()}:${alpmProgress[2]}`;
      }

      // Raw download / fetch / compile progress meters (curl, git, AUR helpers)
      if (
        /\[AUR\]\s*(?:\d+\s+[\d.]+[KkMmGg]?|\s*%\s*Total|\s*Dload\s+Upload|(?:Receiving|Resolving|Compressing|Writing)\s+objects:\s*\d+%)/i.test(text) ||
        /^\s*(?:\d+\s+[\d.]+[KkMmGg]?|\s*%\s*Total|\s*Dload\s+Upload|(?:Receiving|Resolving|Compressing|Writing)\s+objects:\s*\d+%)/i.test(text)
      ) {
        return "raw-progress";
      }

      return null;
    };

    for (const raw of rawLines) {
      const clean = raw.trimEnd();
      if (!clean) continue;

      // Handle ALPM download progress/completion by filename even when interleaved with .sig files
      const alpmDownload = clean.match(/^\[ALPM\]\s*Download(ing|ed)\s+(.+?)(?::\s*\d+%)?$/i);
      if (alpmDownload) {
        const isCompleted = alpmDownload[1].toLowerCase() === "ed";
        const filename = alpmDownload[2];
        const existingIdx = activeDownloadIndices.get(filename);
        if (existingIdx !== undefined) {
          result[existingIdx] = clean;
          if (isCompleted) activeDownloadIndices.delete(filename);
        } else {
          result.push(clean);
          if (!isCompleted) activeDownloadIndices.set(filename, result.length - 1);
        }
        lastKey = null;
        continue;
      }

      const key = progressLineKey(clean);
      if (key !== null && key === lastKey && result.length > 0) {
        // Overwrite previous progress line in place so progress updates cleanly on a single line
        result[result.length - 1] = clean;
      } else {
        result.push(clean);
        lastKey = key;
      }
    }

    return result;
  }, [log]);

  const exportText = lines ? lines.join("\n") : log;

  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const copyLog = async () => {
    if (!exportText) return;
    let ok = false;
    if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(exportText);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!ok && typeof document !== "undefined") {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = exportText;
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";
        textarea.style.top = "-9999px";
        textarea.setAttribute("readonly", "");
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        ok = document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const shareLog = async () => {
    if (!exportText || !canShare) return;
    try {
      await navigator.share({
        title: `${ariaLabel || "Cockpit AUR Log"}`,
        text: exportText,
      });
    } catch (e: unknown) {
      if ((e as { name?: string })?.name !== "AbortError") {
        copyLog();
      }
    }
  };

  const downloadLog = () => {
    if (!exportText) return;
    const blob = new Blob([exportText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    link.download = `cockpit-aur-log-${timestamp}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const lineCount = lines ? (lines[lines.length - 1] === "" ? lines.length - 1 : lines.length) : 0;

  const renderTerminalPane = (fullscreen: boolean) => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        ...(fullscreen ? { flex: 1, minHeight: 0, height: "100%" } : {}),
      }}
    >
      {/* Terminal Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.5rem",
          minHeight: "40px",
          padding: "0.35rem 0.75rem",
          background: "var(--pf-t--global--background--color--secondary--default, #1f2937)",
          borderTopLeftRadius: "6px",
          borderTopRightRadius: "6px",
          border: "1px solid var(--pf-t--global--border--color--default, #374151)",
          borderBottom: "none",
          fontSize: "0.75rem",
          flexShrink: 0,
        }}
      >
        <Flex alignItems={{ default: "alignItemsCenter" }} spaceItems={{ default: "spaceItemsSm" }}>
          <FlexItem>
            {fullscreen ? (
              <h1
                id={dialogTitleId}
                style={{
                  margin: 0,
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  color: "var(--pf-t--global--text--color--regular, #f1f5f9)",
                }}
              >
                {ariaLabel}
              </h1>
            ) : (
              <span style={{ fontWeight: 600, color: "var(--pf-t--global--text--color--regular)" }}>
                {ariaLabel}
              </span>
            )}
          </FlexItem>
          {lineCount > 0 && (
            <FlexItem>
              <Badge isRead>
                {lineCount === 1
                  ? _("{count} line", { count: lineCount })
                  : _("{count} lines", { count: lineCount })}
              </Badge>
            </FlexItem>
          )}
          <FlexItem>
            {following ? (
              <Label color="green" isCompact>
                {_("Live")}
              </Label>
            ) : (
              <Label color="orange" isCompact>
                {_("Paused")}
              </Label>
            )}
          </FlexItem>
        </Flex>

        <Flex alignItems={{ default: "alignItemsCenter" }} spaceItems={{ default: "spaceItemsSm" }}>
          {log ? (
            <>
              {canShare && (
                <Tooltip content={_("Share log via system share sheet")}>
                  <Button
                    variant="plain"
                    size="sm"
                    aria-label={_("Share log")}
                    onClick={shareLog}
                    style={{ minHeight: "36px", padding: "0.25rem 0.5rem", fontSize: "0.75rem" }}
                  >
                    <ShareAltIcon />
                    <span style={{ marginLeft: "0.35rem" }}>{_("Share")}</span>
                  </Button>
                </Tooltip>
              )}
              <Tooltip content={copied ? _("Copied!") : _("Copy log to clipboard")}>
                <Button
                  variant="plain"
                  size="sm"
                  aria-label={_("Copy log")}
                  onClick={copyLog}
                  style={{ minHeight: "36px", padding: "0.25rem 0.5rem", fontSize: "0.75rem" }}
                >
                  {copied ? (
                    <CheckIcon style={{ color: "var(--pf-t--global--color--status--success--default)" }} />
                  ) : (
                    <CopyIcon />
                  )}
                  <span style={{ marginLeft: "0.35rem" }}>{copied ? _("Copied") : _("Copy")}</span>
                </Button>
              </Tooltip>
              <Tooltip content={_("Download log as .txt file")}>
                <Button
                  variant="plain"
                  size="sm"
                  aria-label={_("Download log")}
                  onClick={downloadLog}
                  style={{ minHeight: "36px", padding: "0.25rem 0.5rem", fontSize: "0.75rem" }}
                >
                  <DownloadIcon />
                  <span style={{ marginLeft: "0.35rem" }}>{_("Download")}</span>
                </Button>
              </Tooltip>
            </>
          ) : null}
          <Tooltip content={fullscreen ? _("Exit full screen") : _("Full screen")}>
            <Button
              variant="plain"
              size="sm"
              aria-label={fullscreen ? _("Exit full screen") : _("Full screen")}
              onClick={() => setIsFullscreen(!fullscreen)}
              style={{ minHeight: "36px", padding: "0.25rem 0.5rem", fontSize: "0.75rem" }}
            >
              {fullscreen ? <CompressIcon /> : <ExpandIcon />}
              <span style={{ marginLeft: "0.35rem" }}>
                {fullscreen ? _("Exit full screen") : _("Full screen")}
              </span>
            </Button>
          </Tooltip>
        </Flex>
      </div>

      {/* Terminal Log Box */}
      <div
        ref={fullscreen ? fullscreenRef : inlineRef}
        style={{
          ...(fullscreen
            ? { flex: 1, minHeight: 0 }
            : { height: measuredHeight ?? maxHeight, maxHeight: measuredHeight ?? maxHeight }),
          overflow: "auto",
          overscrollBehavior: "contain",
          background: "#0d1117",
          border: "1px solid var(--pf-t--global--border--color--default, #374151)",
          borderBottomLeftRadius: "6px",
          borderBottomRightRadius: "6px",
          padding: "0.75rem 1rem",
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
          fontSize: "0.8125rem",
          lineHeight: 1.5,
          position: "relative",
          userSelect: "text",
          WebkitUserSelect: "text",
        }}
        onScroll={handleScroll}
        tabIndex={0}
        role="log"
        aria-live="off"
        aria-label={ariaLabel}
      >
        {lines && lines.length > 0 ? (
          lines.map((line, idx) => renderLogLine(line, idx, showLineNumbers))
        ) : (
          <span style={{ color: "#64748b" }}>{placeholder || _("No output recorded")}</span>
        )}

        {!following && (
          <div
            style={{
              position: "sticky",
              bottom: 0,
              display: "flex",
              justifyContent: "flex-end",
              paddingTop: "0.5rem",
            }}
          >
            <Button
              variant="secondary"
              size="sm"
              onClick={jumpToLatest}
              style={{
                boxShadow: "0 2px 6px rgba(0,0,0,0.4)",
                background: "var(--pf-t--global--background--color--primary--default)",
              }}
            >
              {_("Jump to latest")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className={className} style={{ display: "flex", flexDirection: "column", width: "100%" }}>
      {renderTerminalPane(false)}
      <dialog
        ref={dialogRef}
        className="cockpit-aur-log-dialog"
        aria-labelledby={dialogTitleId}
        onClose={() => setIsFullscreen(false)}
      >
        {isFullscreen ? renderTerminalPane(true) : null}
      </dialog>
    </div>
  );
};

interface ExpandableLogViewerProps extends Omit<LogViewerProps, "className"> {
  isExpanded: boolean;
  onToggle: (expanded: boolean) => void;
  className?: string;
}

/** LogViewer behind a Show/Hide details toggle. */
export const ExpandableLogViewer: React.FC<ExpandableLogViewerProps> = ({
  isExpanded,
  onToggle,
  className,
  ...logProps
}) => (
  <ExpandableSection
    toggleText={isExpanded ? _("Hide details") : _("Show details")}
    onToggle={(_event, expanded) => onToggle(expanded)}
    isExpanded={isExpanded}
    className={className}
  >
    <LogViewer {...logProps} />
  </ExpandableSection>
);
