import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useAdminPermission } from "../hooks/useAdminPermission";
import { useTabActive } from "../hooks/useRefreshOnActivate";
import { mutationGate, useActiveTransaction } from "../hooks/useMutationGate";
import { GatedButton } from "./GatedButton";
import { UndoLink } from "./UndoAlert";
import {
	Spinner,
	DescriptionList,
	DescriptionListGroup,
	DescriptionListTerm,
	DescriptionListDescription,
	Title,
	Label,
	LabelGroup,
	Button,
	EmptyState,
	EmptyStateBody,
	EmptyStateFooter,
	EmptyStateActions,
	Alert,
	AlertActionLink,
	AlertGroup,
	List,
	ListItem,
	Dropdown,
	DropdownList,
	MenuToggle,
	Flex,
	FlexItem,
} from '@patternfly/react-core';
import { ArrowLeftIcon, ExclamationCircleIcon, BanIcon } from "@patternfly/react-icons";
import {
  BackendError,
  type ErrorCode,
  PackageDetails,
  SyncPackageDetails,
  SecurityInfoResponse,
  InstallReason,
  formatSize,
  addIgnoredPackage,
  removeIgnoredPackage,
  listIgnoredPackages,
  getSecurityInfo,
  getPackageInfo,
  getSyncPackageInfo,
  getAurInfo,
  installAurPackage,
  setInstallReason,
  type AurPackageDetails,
} from "../api";
import { PKGBUILDModal } from "./PKGBUILDModal";
import { ErrorDetails } from "./ErrorDetails";
import { ErrorAlert } from "./ErrorAlert";
import { toLoadFailure, type LoadFailure } from "./LoadErrorState";
import { severityColor } from "../severity";
import { TimeAgo } from "./TimeAgo";
import { HelpPopover } from "./HelpPopover";
import { _ } from "../i18n";
import { errorText, ignoreNotice, sanitizeUrl, sanitizeErrorMessage } from "../utils";
import { vercmp } from "../vercmp";
import { useDowngrade } from "../contexts/DowngradeContext";
import { PackageActionModal, installConfig, reinstallConfig, uninstallConfig } from "./PackageActionModal";
import { PackageVerbMenuItems, packageVerbs, readSyncVersion, reasonPhrase, type PackageVerb } from "./packageVerbs";
import { useNavigation } from "../contexts/NavigationContext";

type PackageInfo = PackageDetails | SyncPackageDetails | AurPackageDetails;

function isInstalledPackage(pkg: PackageInfo): pkg is PackageDetails {
  return "install_date" in pkg && "reason" in pkg && "validation" in pkg;
}

function isAurPackage(pkg: PackageInfo): pkg is AurPackageDetails {
  return "num_votes" in pkg || "package_base" in pkg;
}

/** Package name of an optdepends entry such as "python-foo>=1.2: for bar". */
export function optdepName(entry: string): string {
  return entry.split(":")[0].split(/[<>=]/)[0].trim();
}

type Target = { name: string; version: string; repository?: string };

interface Notice {
  name: string;
  title: string;
  undo?: () => void;
  orphan?: boolean;
}

const HIGHLIGHT_MS = 2000;

const SPINNER_DELAY_MS = 1000;

let optdepRequests = 0;

const activePanelId = () =>
  document.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')?.id ?? null;

async function readPackage(name: string, repo?: string | null): Promise<PackageInfo> {
  if (repo === "aur") {
    return await getAurInfo(name);
  }
  try {
    return await getPackageInfo(name);
  } catch (error) {
    if (!(error instanceof BackendError) || error.code !== "not_found") throw error;
    return await getSyncPackageInfo(name, repo ?? undefined);
  }
}

const PackageSecuritySection: React.FC<{ name: string; headingLevel: "h2" | "h3" }> = ({ name, headingLevel }) => {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [info, setInfo] = useState<SecurityInfoResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSecurityInfo(name)
      .then((r) => { if (!cancelled) { setInfo(r); setState("ready"); } })
      .catch((e) => {
        if (!cancelled) { setErr(e instanceof Error ? e.message : String(e)); setState("error"); }
      });
    return () => { cancelled = true; };
  }, [name]);

  if (state === "loading") {
    return <Spinner size="md" aria-label={_("Loading advisories")} className="pf-v6-u-mt-md" />;
  }
  if (state === "error") {
    return (
      <p className="pf-v6-u-mt-md pf-v6-u-color-200">
        {_("Could not load security advisories: {error}", { error: sanitizeErrorMessage(err) })}
      </p>
    );
  }
  if (!info || info.disabled || (!info.advisories.length && !info.groups.length && !info.issues.length)) {
    return null;
  }

  const section = <T extends { name: string; severity: string }>(
    term: string,
    items: T[],
    label: (item: T) => string,
  ) =>
    items.length > 0 && (
      <DescriptionListGroup>
        <DescriptionListTerm>{term}</DescriptionListTerm>
        <DescriptionListDescription>
          <LabelGroup numLabels={10}>
            {items.map((x) => (
              <Label key={x.name} isCompact color={severityColor(x.severity)}>
                {label(x)}
              </Label>
            ))}
          </LabelGroup>
        </DescriptionListDescription>
      </DescriptionListGroup>
    );

  return (
    <section aria-label={_("Security advisories")} className="pf-v6-u-mt-md">
      <Title headingLevel={headingLevel} size="md" className="pf-v6-u-mb-sm">{_("Security advisories")}</Title>
      <DescriptionList isCompact>
        {section(_("Advisories"), info.advisories, (a) => `${a.name} (${a.severity}, ${a.date})`)}
        {section(_("Groups"), info.groups, (g) => `${g.name} (${g.status})`)}
        {section(_("Issues"), info.issues, (i) => `${i.name} (${i.issue_type}, ${i.status})`)}
      </DescriptionList>
    </section>
  );
};

export interface PackageDetailsPanelProps {
  packageDetails: PackageInfo | null;
  isLoading: boolean;
  onClose: () => void;
  error?: string | null;
  errorCode?: ErrorCode;
  errorDetails?: string;
  onViewDependencies?: (packageName: string) => void;
  onViewHistory?: (packageName: string) => void;
  onPackageRemoved?: () => void;
  onPackageInstalled?: () => void;
  isIgnored?: boolean;
  onIgnored?: () => void;
  isRemoved?: boolean;
  /** Repository version of the shown package; undefined is read from the sync databases. */
  syncVersion?: string | null;
}

export interface PackageDetailsFrame {
  /** The frame is hidden while an action dialog launched from the panel is open (a modal frame). */
  hidesUnderChild: boolean;
  menuAppendTo: () => HTMLElement;
  actionsAtTop?: boolean;
  onUserClose?: () => void;
  /** One heading level below the frame title. */
  headingLevel: "h2" | "h3";
}

export interface PackageDetailsParts {
  title: React.ReactNode;
  body: React.ReactNode;
  footer: React.ReactNode | null;
  notices: React.ReactNode | null;
  name: string | undefined;
  isBusy: boolean;
  /** Action dialogs; render them outside the frame so they outlive it. */
  overlays: React.ReactNode;
  isRequested: boolean;
  isShown: boolean;
  inOptdep: boolean;
  back: () => void;
  close: () => void;
}

/** Package details and actions shared by modal and drawer frames. */
export function usePackageDetailsPanel({
  packageDetails,
  isLoading,
  onClose,
  error,
  errorCode,
  errorDetails,
  onViewDependencies: onViewDependenciesProp,
  onViewHistory: onViewHistoryProp,
  onPackageRemoved,
  onPackageInstalled,
  isIgnored,
  onIgnored,
  isRemoved,
  syncVersion: syncVersionProp,
}: PackageDetailsPanelProps, { hidesUnderChild, menuAppendTo, actionsAtTop, onUserClose, headingLevel }: PackageDetailsFrame): PackageDetailsParts {
  const nav = useNavigation();
  const downgrade = useDowngrade();
  const onViewDependencies = onViewDependenciesProp ?? nav.onViewDependencies;
  const onViewHistory = onViewHistoryProp ?? nav.onViewHistory;
  const [uninstallTarget, setUninstallTarget] = useState<Target | null>(null);
  const [installTarget, setInstallTarget] = useState<Target | null>(null);
  const [reinstallTarget, setReinstallTarget] = useState<Target | null>(null);
  const [downgradeFrom, setDowngradeFrom] = useState<(Target & { panel: string | null }) | null>(null);
  const [readBack, setReadBack] = useState<(Target & { panel: string | null }) | null>(null);
  const [actionError, setActionError] = useState<(LoadFailure & { name: string; title: string }) | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [highlight, setHighlight] = useState<{ name: string; field: "reason" | "ignore" } | null>(null);
  const [fresh, setFresh] = useState<Record<string, PackageInfo>>({});
  const [localIgnore, setLocalIgnore] = useState<Record<string, boolean>>({});
  const [fetchedIgnore, setFetchedIgnore] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<"ignore" | "reason" | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  // Tie optional-dependency reads to the panel showing that requested them.
  const [optdep, setOptdep] = useState<{ name: string; details: PackageInfo | null; error: string | null; code?: ErrorCode; context?: string; request: number } | null>(null);
  const returnFocusTo = useRef<string | null>(null);
  const backRef = useRef<React.ComponentRef<"button">>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const canAdminister = useAdminPermission();
  const transaction = useActiveTransaction();
  const [pkgbuildOpen, setPkgbuildOpen] = useState(false);
  const [aurInstalling, setAurInstalling] = useState(false);
  const detailsRequested = packageDetails !== null || isLoading || !!error;
  const childOpen = !!(installTarget || reinstallTarget || uninstallTarget || downgrade?.isOpen || pkgbuildOpen);
  const tabActive = useTabActive();
  const isOpen = detailsRequested && tabActive && !(hidesUnderChild && childOpen);
  const reduceMotion = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  const sessionKey = detailsRequested ? packageDetails?.name ?? "" : null;
  const [session, setSession] = useState(sessionKey);
  if (session !== sessionKey) {
    setSession(sessionKey);
    // An Undo outlives a switch to another package, so the change can still be reverted from there.
    setNotice((n) => (n?.undo && sessionKey !== null ? n : null));
    setActionError(null);
    setFresh({});
    setLocalIgnore({});
    setHighlight(null);
    setOptdep(null);
    setDowngradeFrom(null);
    setReadBack(null);
  }

  const [syncRead, setSyncRead] = useState<{ key: string; version: string | null } | null>(null);
  const [freshBase, setFreshBase] = useState(packageDetails);
  if (freshBase !== packageDetails) {
    setFreshBase(packageDetails);
    setFresh({});
    setSyncRead(null);
  }

  const [loadGen, setLoadGen] = useState(0);
  const [wasLoading, setWasLoading] = useState(isLoading);
  if (wasLoading !== isLoading) {
    setWasLoading(isLoading);
    if (isLoading) setLoadGen((g) => g + 1);
  }
  const [slowGen, setSlowGen] = useState(-1);
  useEffect(() => {
    if (!isLoading) return;
    const timer = setTimeout(() => setSlowGen(loadGen), SPINNER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isLoading, loadGen]);
  const rootSpinner = isLoading && (!packageDetails || slowGen === loadGen);

  const rootName = packageDetails?.name;
  const rootDetails: PackageInfo | null = packageDetails && (fresh[packageDetails.name] ?? packageDetails);
  const details: PackageInfo | null = optdep
    ? optdep.details && (fresh[optdep.details.name] ?? optdep.details)
    : rootDetails;
  const shownLoading = optdep ? !optdep.details && !optdep.error : rootSpinner;
  const isBusy = !optdep && isLoading;
  const shownError = optdep ? optdep.error : error;
  const shownErrorCode = optdep ? optdep.code : errorCode;
  const shownErrorContext = optdep ? optdep.context : errorDetails;
  const isInstalled = details ? (isInstalledPackage(details) || (isAurPackage(details) && details.installed)) : false;
  const name = details?.name;
  const otherInstalledVersion = details && !isInstalledPackage(details) && details.installed_version && details.installed_version !== details.version
    ? details.installed_version
    : undefined;

  const hostKnowsIgnore = optdep === null && isIgnored !== undefined;
  const fetchedForName = name !== undefined ? fetchedIgnore[name] : undefined;
  useEffect(() => {
    if (hostKnowsIgnore || !name || fetchedForName !== undefined) return;
    let cancelled = false;
    listIgnoredPackages()
      .then((r) => { if (!cancelled) setFetchedIgnore((m) => ({ ...m, [name]: (r.packages ?? []).includes(name) })); })
      .catch(() => { if (!cancelled) setFetchedIgnore((m) => ({ ...m, [name]: false })); });
    return () => { cancelled = true; };
  }, [name, hostKnowsIgnore, fetchedForName]);

  const repository = details ? (isAurPackage(details) ? "aur" : details.repository || null) : null;
  const hostSync = optdep === null ? syncVersionProp : undefined;
  const syncKey = details && isInstalled && repository && hostSync === undefined ? `${details.name}\0${repository}` : null;
  const readSync = syncKey !== null && syncRead?.key === syncKey ? syncRead.version : undefined;
  useEffect(() => {
    if (syncKey === null || readSync !== undefined || !name || !repository) return;
    let cancelled = false;
    readSyncVersion(name, repository).then((version) => {
      if (!cancelled) setSyncRead({ key: syncKey, version });
    });
    return () => { cancelled = true; };
  }, [syncKey, readSync, name, repository]);

  const ignored = name === undefined
    ? undefined
    : localIgnore[name] ?? (hostKnowsIgnore ? isIgnored : fetchedForName);
  const ignoredRef = useRef<Record<string, boolean | undefined>>({});
  useEffect(() => {
    if (name !== undefined) ignoredRef.current[name] = ignored;
  });

  useEffect(() => {
    if (!highlight) return;
    const timer = setTimeout(() => setHighlight(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlight]);

  useEffect(() => {
    if (notice && isOpen) noticeRef.current?.scrollIntoView?.({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
  }, [notice, isOpen, reduceMotion]);

  const shownOptdep = optdep?.name;
  useEffect(() => {
    if (shownOptdep !== undefined) backRef.current?.focus();
  }, [shownOptdep]);

  useEffect(() => {
    const target = returnFocusTo.current;
    if (optdep !== null || target === null) return;
    returnFocusTo.current = null;
    Array.from(document.querySelectorAll<HTMLElement>("[data-optdep]"))
      .find((el) => el.dataset.optdep === target)
      ?.focus();
  }, [optdep]);

  const gateFor = (action: string) => mutationGate(action, canAdminister, transaction);
  const busyReason = busy === "ignore"
    ? (ignored ? _("Unignoring {name}…", { name: name ?? "" }) : _("Ignoring {name}…", { name: name ?? "" }))
    : busy === "reason" ? _("Changing the install reason of {name}…", { name: name ?? "" }) : undefined;
  const undoBlockedReason = busy === "ignore"
    ? (ignored ? _("Wait for unignoring {name} to finish", { name: name ?? "" }) : _("Wait for ignoring {name} to finish", { name: name ?? "" }))
    : busy === "reason" ? _("Wait for the install reason change of {name} to finish", { name: name ?? "" }) : undefined;

  const refreshAfter = async (pkg: string, title: string) => {
    const reads = [pkg];
    if (packageDetails && packageDetails.name !== pkg) reads.push(packageDetails.name);
    const results = await Promise.all(reads.map((n) =>
      readPackage(n, n === packageDetails?.name ? (isAurPackage(packageDetails) ? "aur" : ("repository" in packageDetails ? packageDetails.repository : undefined)) : undefined).catch(() => null)));
    setFresh((m) => {
      const next = { ...m };
      results.forEach((r) => { if (r) next[r.name] = r; });
      return next;
    });
    setNotice({ name: pkg, title });
  };

  const changeReason = async (target: PackageDetails, reason: InstallReason, isUndo: boolean) => {
    setActionError(null);
    setBusy("reason");
    try {
      const result = await setInstallReason(target.name, reason);
      const next = await getPackageInfo(target.name).catch(() => ({ ...target, reason: result.reason }));
      setFresh((m) => ({ ...m, [target.name]: next }));
      setHighlight({ name: target.name, field: "reason" });
      setNotice({
        name: target.name,
        title: _("{name} is now marked as {reason}", { name: target.name, reason: reasonPhrase(result.reason) }),
        undo: isUndo ? undefined : () => changeReason(next, result.previous, true),
        orphan: result.reason === "dependency" && next.required_by.length === 0 && next.optional_for.length === 0,
      });
    } catch (err) {
      setActionError({ name: target.name, title: _("Could not change the install reason of {name}", { name: target.name }), ...toLoadFailure(err) });
    } finally {
      setBusy(null);
    }
  };

  const ignoreChanged = (pkg: string, ignore: boolean) => {
    setLocalIgnore((m) => ({ ...m, [pkg]: ignore }));
    setFetchedIgnore((m) => (pkg in m ? { ...m, [pkg]: ignore } : m));
    setHighlight({ name: pkg, field: "ignore" });
    if (pkg === rootName) onIgnored?.();
  };

  const changeIgnore = async (pkg: string, ignore: boolean, isUndo: boolean) => {
    setActionError(null);
    setBusy("ignore");
    try {
      if (ignore) {
        await addIgnoredPackage(pkg);
      } else {
        await removeIgnoredPackage(pkg);
      }
      ignoreChanged(pkg, ignore);
      setNotice({
        name: pkg,
        title: ignoreNotice(pkg, ignore),
        undo: isUndo ? undefined : () => changeIgnore(pkg, !ignore, true),
      });
    } catch (err) {
      setActionError({ name: pkg, title: ignore ? _("Could not ignore {name}", { name: pkg }) : _("Could not unignore {name}", { name: pkg }), ...toLoadFailure(err) });
    } finally {
      setBusy(null);
    }
  };

  const openOptdep = async (entry: string) => {
    const target = optdepName(entry);
    const request = ++optdepRequests;
    if (!optdep) returnFocusTo.current = target;
    setOptdep({ name: target, details: null, error: null, request });
    let result: { details: PackageInfo | null; error: string | null; code?: ErrorCode; context?: string };
    try {
      result = { details: await readPackage(target), error: null };
    } catch (err) {
      result = { details: null, error: errorText(err), code: err instanceof BackendError ? err.code : undefined, context: err instanceof BackendError ? err.details : undefined };
    }
    setOptdep((current) => (current?.request === request ? { ...current, ...result } : current));
  };

  const backToRoot = () => {
    setOptdep(null);
  };

  const leaveAll = () => {
    setOptdep(null);
    onClose();
  };

  const shownTarget = (): Target | null => (details ? { name: details.name, version: details.version, repository: repository ?? undefined } : null);

  const handleDowngrade = () => {
    if (!details || !isInstalledPackage(details) || !downgrade || downgrade.isOpen) return;
    const from = { name: details.name, version: details.version, repository: details.repository ?? undefined };
    setDowngradeFrom({ ...from, panel: activePanelId() });
    downgrade.open(from);
  };

  const downgradeOpen = downgrade?.isOpen ?? false;
  const [wasDowngradeOpen, setWasDowngradeOpen] = useState(downgradeOpen);
  if (wasDowngradeOpen !== downgradeOpen) {
    setWasDowngradeOpen(downgradeOpen);
    if (!downgradeOpen && downgradeFrom) {
      setReadBack(downgradeFrom);
      setDowngradeFrom(null);
    }
  }
  useLayoutEffect(() => {
    if (!readBack || activePanelId() !== readBack.panel) return;
    let cancelled = false;
    Promise.all([getPackageInfo(readBack.name), listIgnoredPackages().catch(() => null)]).then(
      ([next, ignoredList]) => {
        if (cancelled) return;
        setReadBack(null);
        setFresh((m) => ({ ...m, [next.name]: next }));
        const nowIgnored = ignoredList?.packages?.includes(readBack.name);
        if (nowIgnored !== undefined && nowIgnored !== ignoredRef.current[readBack.name]) ignoreChanged(readBack.name, nowIgnored);
        if (next.version !== readBack.version) {
          const isDowngrade = vercmp(next.version, readBack.version) < 0;
          setNotice({
            name: readBack.name,
            title: isDowngrade
              ? _("{name} downgraded to {version}", { name: readBack.name, version: next.version })
              : _("{name} upgraded to {version}", { name: readBack.name, version: next.version }),
          });
        }
      },
      () => {
        if (!cancelled) setReadBack(null);
      },
    );
    return () => {
      cancelled = true;
    };
    // ignoreChanged is recreated every render; the read runs once per closed dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readBack]);

  const handleUninstall = () => {
    if (!details) return;
    setUninstallTarget(shownTarget());
    leaveAll();
  };

  const handleReinstall = () => setReinstallTarget(shownTarget());
  const handleInstall = () => setInstallTarget(shownTarget());

  const handleAurInstall = () => {
    if (!details) return;
    const pkgName = details.name;
    setAurInstalling(true);
    installAurPackage(
      {
        onComplete: () => {
          setAurInstalling(false);
          setPkgbuildOpen(false);
          void refreshAfter(pkgName, _("Successfully installed {name}", { name: pkgName }));
          onPackageInstalled?.();
        },
        onError: (err) => {
          setAurInstalling(false);
          setActionError({
            name: pkgName,
            title: _("Could not install {name}", { name: pkgName }),
            ...toLoadFailure(err),
          });
        },
      },
      pkgName,
    );
  };

  const verbs: PackageVerb[] = details && !isAurPackage(details) ? packageVerbs({
    name: details.name,
    installedVersion: isInstalledPackage(details) ? details.version : null,
    repository,
    syncVersion: hostSync !== undefined ? hostSync : readSync,
    ignored,
    reason: isInstalledPackage(details) ? details.reason : null,
    canDowngrade: !!downgrade,
    gate: gateFor,
    busyReason,
    on: {
      viewDependencies: onViewDependencies && (() => {
        onViewDependencies(details.name);
        leaveAll();
      }),
      viewHistory: onViewHistory && (() => {
        onViewHistory(details.name);
        leaveAll();
      }),
      setIgnored: (ignore) => changeIgnore(details.name, ignore, false),
      setReason: (reason) => { if (isInstalledPackage(details)) changeReason(details, reason, false); },
      reinstall: handleReinstall,
      downgrade: handleDowngrade,
      install: handleInstall,
      remove: handleUninstall,
    },
  }) : [];
  const viewVerbs = verbs.filter((v) => v.group === "view");
  const menuVerbs = verbs.filter((v) => v.group === "mutate" && v.id !== "install");
  const installVerb = verbs.find((v) => v.id === "install");
  const removeVerb = verbs.find((v) => v.id === "remove");

  const highlightStyle = (on: boolean): React.CSSProperties => ({
    display: "inline-block",
    borderRadius: "var(--pf-t--global--border--radius--small)",
    outline: "2px solid",
    outlineOffset: "2px",
    outlineColor: on ? "var(--pf-t--global--border--color--status--warning--default)" : "transparent",
    transition: reduceMotion ? undefined : "outline-color 0.3s ease-in-out",
  });
  const highlighted = (field: "reason" | "ignore") => highlight !== null && highlight.name === name && highlight.field === field;
  const title = (
        details
          ? <>{details.name} <Label isCompact variant="outline">{details.version}</Label> <Label isCompact color="grey">{repository || _("user")}</Label>{otherInstalledVersion && <> <Label isCompact variant="outline" color="blue">{_("Installed: {version}", { version: otherInstalledVersion })}</Label></>}{isInstalled && !repository && " "}{isInstalled && !repository && (
              <HelpPopover
                label={_("user package")}
                header={_("User package")}
                body={_("This package is not from an official repository. It may have been installed from the AUR, built manually with makepkg, or installed from a local PKGBUILD.")}
              />
            )}</>
          : (shownError ? _("Package details") : _("Loading…"))
  );

  const body = (
      <>
        {optdep && rootName && (
          <Button
            ref={backRef}
            variant="link"
            isInline
            icon={<ArrowLeftIcon />}
            aria-label={_("Back to {name}", { name: rootName })}
            onClick={backToRoot}
            className="pf-v6-u-mb-md"
          >
            {rootName}
          </Button>
        )}
        {shownLoading ? (
          <Spinner />
        ) : shownError && isRemoved && !optdep ? (
          <EmptyState headingLevel={headingLevel} icon={ExclamationCircleIcon} titleText={shownError}>
            <EmptyStateFooter>
              <EmptyStateActions>
                <Button variant="primary" onClick={onUserClose ?? leaveAll}>{_("Close")}</Button>
              </EmptyStateActions>
            </EmptyStateFooter>
          </EmptyState>
        ) : shownError && !details ? (
          <EmptyState headingLevel={headingLevel} icon={ExclamationCircleIcon} titleText={shownErrorCode === "not_found" ? _("Package not found") : _("Could not load package details")}>
            <EmptyStateBody>
              {sanitizeErrorMessage(shownError)}
              <ErrorDetails details={shownErrorContext} />
            </EmptyStateBody>
          </EmptyState>
        ) : details ? (
          <>
          {shownError && (
            <Alert component={headingLevel} variant="warning" isInline title={_("Could not refresh package details")} className="pf-v6-u-mb-md">
              {sanitizeErrorMessage(shownError)}
              <ErrorDetails details={shownErrorContext} />
            </Alert>
          )}
          {viewVerbs.length > 0 && (
            <Flex className="pf-v6-u-mb-md">
              {viewVerbs.map((verb) => (
                <FlexItem key={verb.id}>
                  <Button variant="link" isInline icon={verb.icon} onClick={verb.run}>
                    {verb.label}
                  </Button>
                </FlexItem>
              ))}
            </Flex>
          )}
          <DescriptionList>


          <DescriptionListGroup>
            <DescriptionListTerm>{_("Description")}</DescriptionListTerm>
            <DescriptionListDescription>
              {details.description || "-"}
            </DescriptionListDescription>
          </DescriptionListGroup>

          {(() => {
            const safeUrl = sanitizeUrl(details.url);
            return safeUrl ? (
              <DescriptionListGroup>
                <DescriptionListTerm>{_("URL")}</DescriptionListTerm>
                <DescriptionListDescription>
                  <a href={safeUrl} target="_blank" rel="noopener noreferrer">
                    {safeUrl}
                  </a>
                </DescriptionListDescription>
              </DescriptionListGroup>
            ) : null;
          })()}

          {repository && ["core", "extra", "multilib"].includes(repository) && (
            <DescriptionListGroup>
              <DescriptionListTerm>{_("Package source")}</DescriptionListTerm>
              <DescriptionListDescription>
                <a
                  href={`https://gitlab.archlinux.org/archlinux/packaging/packages/${encodeURIComponent(details.name)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {_("View on Arch GitLab")}
                </a>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {details.licenses.length > 0 && (
            <DescriptionListGroup>
              <DescriptionListTerm>{_("Licenses")}</DescriptionListTerm>
              <DescriptionListDescription>
                <LabelGroup>
                  {details.licenses.map((license: string) => (
                    <Label
                      key={license}
                      render={({ className, content, componentRef }) => (
                        <a
                          ref={componentRef}
                          className={className}
                          href={`https://spdx.org/licenses/${encodeURIComponent(license)}.html`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {content}
                        </a>
                      )}
                    >
                      {license}
                    </Label>
                  ))}
                </LabelGroup>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {"groups" in details && details.groups.length > 0 && (
            <DescriptionListGroup>
              <DescriptionListTerm>
                {_("Groups")}{" "}
                <HelpPopover
                  label={_("package groups")}
                  header={_("Package groups")}
                  body={_("Named collections of related packages. Installing a group (e.g. 'base-devel') installs all its members at once. Membership is defined by the packager, not by dependencies.")}
                />
              </DescriptionListTerm>
              <DescriptionListDescription>
                <LabelGroup>
                  {details.groups.map((g: string) => (
                    <Label key={g} color="teal">{g}</Label>
                  ))}
                </LabelGroup>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {"architecture" in details && details.architecture && (
            <DescriptionListGroup>
              <DescriptionListTerm>
                {_("Architecture")}{" "}
                <HelpPopover
                  label={_("package architecture")}
                  header={_("Package architecture")}
                  body={_("The CPU architecture this package was built for. 'x86_64' is compiled native code. 'any' means the package is architecture-independent (scripts, data, fonts, etc.).")}
                />
              </DescriptionListTerm>
              <DescriptionListDescription>
                {details.architecture}
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {isAurPackage(details) && (
            <>
              <DescriptionListGroup>
                <DescriptionListTerm>{_("Maintainer")}</DescriptionListTerm>
                <DescriptionListDescription>
                  {details.maintainer ? (
                    <a
                      href={`https://aur.archlinux.org/packages?K=${encodeURIComponent(details.maintainer)}&SeB=m`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {details.maintainer}
                    </a>
                  ) : (
                    <Label color="red">{_("Orphan (unmaintained)")}</Label>
                  )}
                </DescriptionListDescription>
              </DescriptionListGroup>

              <DescriptionListGroup>
                <DescriptionListTerm>{_("Votes & Popularity")}</DescriptionListTerm>
                <DescriptionListDescription>
                  <Label isCompact color="blue">
                    {_("{count} votes", { count: details.num_votes })}
                  </Label>{" "}
                  <Label isCompact variant="outline">
                    {_("{popularity} popularity", { popularity: details.popularity.toFixed(2) })}
                  </Label>
                </DescriptionListDescription>
              </DescriptionListGroup>

              {details.first_submitted && (
                <DescriptionListGroup>
                  <DescriptionListTerm>{_("First submitted")}</DescriptionListTerm>
                  <DescriptionListDescription>
                    <TimeAgo timestamp={details.first_submitted} />
                  </DescriptionListDescription>
                </DescriptionListGroup>
              )}

              {details.last_modified && (
                <DescriptionListGroup>
                  <DescriptionListTerm>{_("Last modified")}</DescriptionListTerm>
                  <DescriptionListDescription>
                    <TimeAgo timestamp={details.last_modified} />
                  </DescriptionListDescription>
                </DescriptionListGroup>
              )}

              <DescriptionListGroup>
                <DescriptionListTerm>{_("AUR Page")}</DescriptionListTerm>
                <DescriptionListDescription>
                  <a
                    href={`https://aur.archlinux.org/packages/${encodeURIComponent(details.name)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {_("View on aur.archlinux.org")}
                  </a>
                </DescriptionListDescription>
              </DescriptionListGroup>
            </>
          )}

          {!isInstalled && "download_size" in details && (
            <DescriptionListGroup>
              <DescriptionListTerm>{_("Download size")}</DescriptionListTerm>
              <DescriptionListDescription>
                {formatSize(details.download_size)}
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {"installed_size" in details && (
            <DescriptionListGroup>
              <DescriptionListTerm>{_("Installed size")}</DescriptionListTerm>
              <DescriptionListDescription>
                {formatSize(details.installed_size)}
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {ignored !== undefined && (
            <DescriptionListGroup>
              <DescriptionListTerm>{_("Upgrades")}</DescriptionListTerm>
              <DescriptionListDescription>
                <span style={highlightStyle(highlighted("ignore"))} data-highlighted={highlighted("ignore") || undefined}>
                  {ignored
                    ? <Label color="orange" icon={<BanIcon />}>{_("Ignored")}</Label>
                    : <Label variant="outline">{_("Included")}</Label>}
                </span>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {"build_date" in details && details.build_date && (
            <DescriptionListGroup>
              <DescriptionListTerm>{_("Build date")}</DescriptionListTerm>
              <DescriptionListDescription>
                <TimeAgo timestamp={details.build_date} />
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {isInstalledPackage(details) && (
            <>
              <DescriptionListGroup>
                <DescriptionListTerm>{_("Install date")}</DescriptionListTerm>
                <DescriptionListDescription>
                  <TimeAgo timestamp={details.install_date} />
                </DescriptionListDescription>
              </DescriptionListGroup>

              <DescriptionListGroup>
                <DescriptionListTerm>
                  {_("Install reason")}{" "}
                  <HelpPopover
                    label={_("install reason")}
                    header={_("Install reason")}
                    body={_("'Explicit' means you installed this package directly. 'Dependency' means it was pulled in as a requirement of another package. Dependencies no longer required by anything become orphans.")}
                  />
                </DescriptionListTerm>
                <DescriptionListDescription>
                  <span style={highlightStyle(highlighted("reason"))} data-highlighted={highlighted("reason") || undefined}>
                    <Label color={details.reason === "explicit" ? "blue" : "grey"}>
                      {_(details.reason)}
                    </Label>
                  </span>
                </DescriptionListDescription>
              </DescriptionListGroup>
            </>
          )}

          {isInstalledPackage(details) && details.update_stats && (
            <>
              <DescriptionListGroup>
                <DescriptionListTerm>{_("Updates")}</DescriptionListTerm>
                <DescriptionListDescription>
                  {details.update_stats.update_count === 0
                    ? _("Never updated")
                    : details.update_stats.update_count === 1
                      ? _("{count} update", { count: details.update_stats.update_count })
                      : _("{count} updates", { count: details.update_stats.update_count })}
                  {details.update_stats.avg_days_between_updates !== null && (
                    <> {_("(avg. every {days} days)", { days: details.update_stats.avg_days_between_updates.toFixed(0) })}</>
                  )}
                </DescriptionListDescription>
              </DescriptionListGroup>

              {details.update_stats.first_installed && (
                <DescriptionListGroup>
                  <DescriptionListTerm>{_("First installed")}</DescriptionListTerm>
                  <DescriptionListDescription>
                    <TimeAgo timestamp={details.update_stats.first_installed} />
                  </DescriptionListDescription>
                </DescriptionListGroup>
              )}

              {details.update_stats.last_updated && (
                <DescriptionListGroup>
                  <DescriptionListTerm>{_("Last updated")}</DescriptionListTerm>
                  <DescriptionListDescription>
                    <TimeAgo timestamp={details.update_stats.last_updated} />
                  </DescriptionListDescription>
                </DescriptionListGroup>
              )}
            </>
          )}


          {details.depends.length > 0 && (
            <DescriptionListGroup>
              <DescriptionListTerm>{_("Dependencies")}</DescriptionListTerm>
              <DescriptionListDescription>
                <LabelGroup numLabels={10}>
                  {details.depends.map((dep: string) => (
                    <Label key={dep} variant="outline">{dep}</Label>
                  ))}
                </LabelGroup>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {(() => {
            const optDepends = "optdepends" in details ? details.optdepends : ("opt_depends" in details ? details.opt_depends : []);
            const installedOpts = "installed_optdepends" in details ? details.installed_optdepends : [];
            if (optDepends.length === 0) return null;
            return (
              <DescriptionListGroup>
                <DescriptionListTerm>{_("Optional dependencies")}</DescriptionListTerm>
                <DescriptionListDescription>
                  <List isPlain>
                    {optDepends.map((dep: string) => {
                      const depName = optdepName(dep);
                      const rest = dep.slice(dep.indexOf(depName) + depName.length);
                      return (
                        <ListItem key={dep}>
                          <Button variant="link" isInline data-optdep={depName} onClick={() => openOptdep(dep)}>
                            {depName}
                          </Button>
                          {rest}
                          {installedOpts?.includes(depName) && (
                            <>{" "}<Label isCompact color="green">{_("installed")}</Label></>
                          )}
                        </ListItem>
                      );
                    })}
                  </List>
                </DescriptionListDescription>
              </DescriptionListGroup>
            );
          })()}

          {"make_depends" in details && details.make_depends.length > 0 && (
            <DescriptionListGroup>
              <DescriptionListTerm>{_("Build dependencies (makedepends)")}</DescriptionListTerm>
              <DescriptionListDescription>
                <LabelGroup numLabels={10}>
                  {details.make_depends.map((dep: string) => (
                    <Label key={dep} variant="outline" color="blue">{dep}</Label>
                  ))}
                </LabelGroup>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {details.provides.length > 0 && (
            <DescriptionListGroup>
              <DescriptionListTerm>
                {_("Provides")}{" "}
                <HelpPopover
                  label={_("virtual packages")}
                  header={_("Virtual packages")}
                  body={_("Other package names that this package satisfies. If another package depends on a name listed here, this package fulfills that dependency.")}
                />
              </DescriptionListTerm>
              <DescriptionListDescription>
                <LabelGroup numLabels={10}>
                  {details.provides.map((p: string) => (
                    <Label key={p} variant="outline" color="green">{p}</Label>
                  ))}
                </LabelGroup>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {details.conflicts.length > 0 && (
            <DescriptionListGroup>
              <DescriptionListTerm>
                {_("Conflicts")}{" "}
                <HelpPopover
                  label={_("package conflicts")}
                  header={_("Package conflicts")}
                  body={_("Packages that cannot be installed alongside this one. Pacman will refuse to install both simultaneously and will prompt you to remove the conflicting package.")}
                />
              </DescriptionListTerm>
              <DescriptionListDescription>
                <LabelGroup numLabels={10}>
                  {details.conflicts.map((c: string) => (
                    <Label key={c} variant="outline" color="orange">{c}</Label>
                  ))}
                </LabelGroup>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {"replaces" in details && details.replaces && details.replaces.length > 0 && (
            <DescriptionListGroup>
              <DescriptionListTerm>
                {_("Replaces")}{" "}
                <HelpPopover
                  label={_("package replacement")}
                  header={_("Package replacement")}
                  body={_("Packages that this one supersedes. During a system upgrade, pacman will automatically remove the listed packages and install this one instead.")}
                />
              </DescriptionListTerm>
              <DescriptionListDescription>
                <LabelGroup numLabels={10}>
                  {details.replaces.map((r: string) => (
                    <Label key={r} variant="outline" color="orange">{r}</Label>
                  ))}
                </LabelGroup>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {isInstalledPackage(details) && details.required_by.length > 0 && (
            <DescriptionListGroup>
              <DescriptionListTerm>{_("Required by")}</DescriptionListTerm>
              <DescriptionListDescription>
                <LabelGroup numLabels={10}>
                  {details.required_by.map((r: string) => (
                    <Label key={r} variant="outline" color="purple">{r}</Label>
                  ))}
                </LabelGroup>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {isInstalledPackage(details) && details.optional_for.length > 0 && (
            <DescriptionListGroup>
              <DescriptionListTerm>{_("Optional for")}</DescriptionListTerm>
              <DescriptionListDescription>
                <LabelGroup numLabels={10}>
                  {details.optional_for.map((o: string) => (
                    <Label key={o} variant="outline" color="grey">{o}</Label>
                  ))}
                </LabelGroup>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}


          {isInstalledPackage(details) && details.packager && (
            <DescriptionListGroup>
              <DescriptionListTerm>{_("Packager")}</DescriptionListTerm>
              <DescriptionListDescription>
                {details.packager}{" "}
                {details.packager === "Unknown Packager" && (
                  <HelpPopover
                    label={_("unknown packager")}
                    header={_("Unknown packager")}
                    body={_('This package was built locally without a PACKAGER configured in makepkg.conf. This is common for AUR packages. To set your packager identity, add PACKAGER="Your Name <email>" to ~/.makepkg.conf')}
                  />
                )}
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          {isInstalledPackage(details) && details.validation.length > 0 && (
            <DescriptionListGroup>
              <DescriptionListTerm>
                {_("Validation")}{" "}
                <HelpPopover
                  label={_("package validation")}
                  header={_("Package validation")}
                  body={_("How this package was verified at install time. PGP means its signature was checked against the pacman keyring. SHA256 means file integrity was verified via hash. 'none' means no verification was performed.")}
                />
              </DescriptionListTerm>
              <DescriptionListDescription>
                <LabelGroup>
                  {details.validation.map((v: string) => (
                    <Label key={v} variant="outline">{v}</Label>
                  ))}
                </LabelGroup>
              </DescriptionListDescription>
            </DescriptionListGroup>
          )}

          </DescriptionList>
          <PackageSecuritySection key={details.name} name={details.name} headingLevel={headingLevel} />
          </>
        ) : null}
      </>
  );

  const notices = details && !shownLoading ? (
    <div ref={noticeRef}>
      {actionError?.name === details.name && (
        <ErrorAlert
          headingLevel={headingLevel}
          isInline
          title={actionError.title}
          error={sanitizeErrorMessage(actionError.message)}
          code={actionError.code}
          details={actionError.details}
          className="pf-v6-u-mt-md"
        />
      )}
      <AlertGroup isLiveRegion className="pf-v6-u-mt-md">
        {notice && (notice.name === details.name || notice.undo) && (
          <Alert
            component={headingLevel}
            variant="success"
            isInline
            title={notice.title}
            actionLinks={(notice.undo || (notice.orphan && nav.onViewOrphans)) && (
              <>
                {notice.undo && (
                  <UndoLink label={_("Undo")} reason={undoBlockedReason} onClick={notice.undo} />
                )}
                {notice.orphan && nav.onViewOrphans && (
                  <AlertActionLink
                    onClick={() => {
                      nav.onViewOrphans?.();
                      leaveAll();
                    }}
                  >
                    {_("View orphans")}
                  </AlertActionLink>
                )}
              </>
            )}
          >
            {notice.orphan && _("Nothing requires it, so it is now an orphan.")}
          </Alert>
        )}
      </AlertGroup>
    </div>
  ) : null;

  const footer = details && !shownLoading ? (
        <>
          {isAurPackage(details) && (
            <>
              <Button
                variant="secondary"
                onClick={() => setPkgbuildOpen(true)}
              >
                {_("Review PKGBUILD")}
              </Button>
              <Button
                variant="primary"
                onClick={() => setPkgbuildOpen(true)}
              >
                {details.installed ? _("Reinstall with Yay") : _("Install with Yay")}
              </Button>
            </>
          )}
          {installVerb && (
            <GatedButton
              gate={installVerb.gate}
              disabledReason={installVerb.disabledReason}
              variant="primary"
              icon={installVerb.icon}
              onClick={installVerb.run}
            >
              {installVerb.label}
            </GatedButton>
          )}
          {menuVerbs.length > 0 && (
            <Dropdown
              isOpen={actionsOpen}
              onOpenChange={setActionsOpen}
              onSelect={() => setActionsOpen(false)}
              shouldFocusToggleOnSelect
              popperProps={{ direction: actionsAtTop ? "down" : "up", appendTo: menuAppendTo }}
              toggle={(toggleRef) => (
                <MenuToggle
                  ref={toggleRef}
                  onClick={() => setActionsOpen((open) => !open)}
                  isExpanded={actionsOpen}
                  aria-busy={busy !== null || undefined}
                  icon={busy !== null ? <span aria-hidden="true"><Spinner size="sm" /></span> : undefined}
                >
                  {_("Actions")}
                </MenuToggle>
              )}
            >
              <DropdownList>
                <PackageVerbMenuItems verbs={menuVerbs} />
              </DropdownList>
            </Dropdown>
          )}
          {removeVerb && (
            <div className="pf-v6-u-ml-auto">
              <GatedButton
                gate={removeVerb.gate}
                disabledReason={removeVerb.disabledReason}
                variant="secondary"
                isDanger
                icon={removeVerb.icon}
                onClick={removeVerb.run}
              >
                {removeVerb.label}
              </GatedButton>
            </div>
          )}
        </>
  ) : null;

  const overlays = (
    <>
    {uninstallTarget && (
      <PackageActionModal
        config={uninstallConfig}
        packageName={uninstallTarget.name}
        packageVersion={uninstallTarget.version}
        isOpen={true}
        onClose={() => setUninstallTarget(null)}
        onSuccess={onPackageRemoved}
      />
    )}
    {reinstallTarget && (
      <PackageActionModal
        config={reinstallConfig}
        packageName={reinstallTarget.name}
        packageVersion={reinstallTarget.version}
        packageRepository={reinstallTarget.repository}
        isOpen={true}
        onClose={() => setReinstallTarget(null)}
        onSuccess={() => {
          onPackageInstalled?.();
          void refreshAfter(reinstallTarget.name, _("{name} reinstalled", { name: reinstallTarget.name }));
        }}
      />
    )}
    {installTarget && (
      <PackageActionModal
        config={installConfig}
        packageName={installTarget.name}
        packageVersion={installTarget.version}
        packageRepository={installTarget.repository}
        isOpen={true}
        onClose={() => setInstallTarget(null)}
        onSuccess={() => {
          onPackageInstalled?.();
          void refreshAfter(installTarget.name, _("{name} installed", { name: installTarget.name }));
        }}
      />
    )}
    {details && isAurPackage(details) && (
      <PKGBUILDModal
        isOpen={pkgbuildOpen}
        packageName={details.name}
        onClose={() => setPkgbuildOpen(false)}
        onInstall={handleAurInstall}
        isInstalling={aurInstalling}
      />
    )}
    </>
  );

  return {
    title,
    body,
    footer,
    notices,
    name: details?.name,
    isBusy,
    overlays,
    isRequested: detailsRequested,
    isShown: isOpen,
    inOptdep: optdep !== null,
    back: backToRoot,
    close: leaveAll,
  };
}
