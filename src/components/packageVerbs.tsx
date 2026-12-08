import React from "react";
import { Divider } from "@patternfly/react-core";
import {
  ArrowDownIcon,
  BanIcon,
  HistoryIcon,
  InfoCircleIcon,
  PlusCircleIcon,
  RedoIcon,
  TagIcon,
  TopologyIcon,
  TrashIcon,
} from "@patternfly/react-icons";
import { getSyncPackageInfo, type InstallReason } from "../api";
import type { MutationGate } from "../hooks/useMutationGate";
import { _ } from "../i18n";
import { vercmp } from "../vercmp";
import { GatedDropdownItem } from "./GatedButton";

export type PackageVerbId =
  | "details"
  | "dependencies"
  | "history"
  | "ignore"
  | "reason"
  | "reinstall"
  | "downgradeTo"
  | "downgrade"
  | "install"
  | "remove";

export type PackageVerbGroup = "view" | "mutate" | "remove";

export interface PackageVerb {
  id: PackageVerbId;
  group: PackageVerbGroup;
  label: string;
  icon: React.ReactNode;
  gate?: MutationGate;
  disabledReason?: string;
  /** disabledReason is a check still running; the verb may become runnable without user action. */
  pending?: boolean;
  isDanger?: boolean;
  run: () => void;
}

/** Version of `name` in the sync databases (in `repo` when given); null when it cannot be read. */
export async function readSyncVersion(name: string, repo?: string): Promise<string | null> {
  try {
    return (await (repo ? getSyncPackageInfo(name, repo) : getSyncPackageInfo(name))).version;
  } catch {
    return null;
  }
}

export const reasonPhrase = (reason: InstallReason) =>
  reason === "dependency" ? _("a dependency") : _("explicitly installed");

export interface PackageVerbState {
  name: string;
  /** Installed version; null when not installed, undefined while that is checked. */
  installedVersion: string | null | undefined;
  /** Repository the package is available from; null for none, undefined while checked. */
  repository: string | null | undefined;
  /** Version in `repository`; null when it could not be read, undefined while it is read. */
  syncVersion: string | null | undefined;
  ignored: boolean | undefined;
  /** Install reason of the installed package as the local db reports it; null when unreadable, undefined while it is read. */
  reason: string | null | undefined;
  canDowngrade: boolean;
  /** Defined, even as null, to give "Downgrade <name> to <version>" a slot; null when there is no such version. */
  downgradeTo?: string | null;
  gate: (action: string) => MutationGate;
  ignoreGate?: MutationGate;
  removeGate?: MutationGate;
  busyReason?: string;
  on: {
    viewDetails?: () => void;
    viewDependencies?: () => void;
    viewHistory?: () => void;
    setIgnored: (ignore: boolean) => void;
    setReason: (reason: InstallReason) => void;
    reinstall: () => void;
    downgrade: (preselectVersion?: string) => void;
    install: () => void;
    remove: () => void;
  };
}

function reinstallBlock(s: PackageVerbState, installed: string): string | undefined {
  const { name, repository, syncVersion } = s;
  if (repository === undefined) return _("Checking the repositories for {name}…", { name });
  if (repository === null) return _("{name} is in no configured repository, so there is no build to reinstall", { name });
  if (syncVersion === undefined) return _("Checking the repository version…");
  if (syncVersion === null) return _("Could not read the {repo} version of {name}", { repo: repository, name });
  if (syncVersion === installed) return undefined;
  // Installing a different repository build would change this one package outside the system upgrade.
  return vercmp(syncVersion, installed) > 0
    ? _("{repo} has {version}; reinstalling would upgrade {name} alone. Upgrade it from Updates", { repo: repository, version: syncVersion, name })
    : _("{repo} has {version}; reinstalling would replace {name} {installed} with that older build", { repo: repository, version: syncVersion, name, installed });
}

/** Package actions in stable order, with pending checks disabled in place. */
export function packageVerbs(s: PackageVerbState): PackageVerb[] {
  const { name, on } = s;
  const verbs: PackageVerb[] = [];
  if (on.viewDetails) {
    verbs.push({ id: "details", group: "view", label: _("View {name} details", { name }), icon: <InfoCircleIcon />, run: on.viewDetails });
  }
  if (on.viewDependencies) {
    verbs.push({ id: "dependencies", group: "view", label: _("View {name} dependencies", { name }), icon: <TopologyIcon />, run: on.viewDependencies });
  }
  if (on.viewHistory) {
    verbs.push({ id: "history", group: "view", label: _("View {name} history", { name }), icon: <HistoryIcon />, run: on.viewHistory });
  }

  if (s.installedVersion === null) {
    if (s.repository !== null) {
      verbs.push({
        id: "install",
        group: "mutate",
        label: _("Install {name}", { name }),
        icon: <PlusCircleIcon />,
        gate: s.gate(_("install {name}", { name })),
        disabledReason: s.repository === undefined ? _("Checking the repositories for {name}…", { name }) : undefined,
        pending: s.repository === undefined,
        run: on.install,
      });
    }
    return verbs;
  }

  const checking = s.installedVersion === undefined ? _("Checking whether {name} is installed…", { name }) : undefined;
  const installed = s.installedVersion ?? "";

  verbs.push({
    id: "ignore",
    group: "mutate",
    label: s.ignored ? _("Unignore {name}", { name }) : _("Ignore {name}", { name }),
    icon: <BanIcon />,
    gate: s.ignoreGate ?? s.gate(s.ignored ? _("unignore {name}", { name }) : _("ignore {name}", { name })),
    disabledReason: checking ?? s.busyReason ?? (s.ignored === undefined ? _("Checking whether {name} is ignored…", { name }) : undefined),
    pending: !!checking || s.ignored === undefined,
    run: () => on.setIgnored(!s.ignored),
  });

  const target: InstallReason | null = s.reason ? (s.reason === "dependency" ? "explicit" : "dependency") : null;
  verbs.push({
    id: "reason",
    group: "mutate",
    label: target ? _("Mark {name} as {reason}", { name, reason: reasonPhrase(target) }) : _("Change the install reason of {name}", { name }),
    icon: <TagIcon />,
    gate: s.gate(target ? _("mark {name} as {reason}", { name, reason: reasonPhrase(target) }) : _("change the install reason of {name}", { name })),
    disabledReason: checking ?? s.busyReason ?? (s.reason === undefined
      ? _("Checking the install reason of {name}…", { name })
      : s.reason === null ? _("Could not read the install reason of {name}", { name }) : undefined),
    pending: !!checking || s.reason === undefined,
    run: () => { if (target) on.setReason(target); },
  });

  verbs.push({
    id: "reinstall",
    group: "mutate",
    label: _("Reinstall {name}", { name }),
    icon: <RedoIcon />,
    gate: s.gate(_("reinstall {name}", { name })),
    disabledReason: checking ?? reinstallBlock(s, installed),
    pending: !!checking || (!!s.repository && s.syncVersion === undefined) || s.repository === undefined,
    run: on.reinstall,
  });

  if (s.canDowngrade && s.downgradeTo !== undefined) {
    const to = s.downgradeTo;
    verbs.push({
      id: "downgradeTo",
      group: "mutate",
      label: to ? _("Downgrade {name} to {version}", { name, version: to }) : _("Downgrade {name} to the replaced version", { name }),
      icon: <ArrowDownIcon />,
      gate: s.gate(_("downgrade {name}", { name })),
      disabledReason: checking ?? (!to
        ? _("This entry did not replace an earlier version of {name}", { name })
        : vercmp(to, installed) >= 0 ? _("{version} is not older than the installed {installed}", { version: to, installed }) : undefined),
      pending: !!checking,
      run: () => { if (to) on.downgrade(to); },
    });
  }

  if (s.canDowngrade) {
    verbs.push({
      id: "downgrade",
      group: "mutate",
      label: _("Downgrade {name}…", { name }),
      icon: <ArrowDownIcon />,
      gate: s.gate(_("downgrade {name}", { name })),
      disabledReason: checking,
      pending: !!checking,
      run: () => on.downgrade(),
    });
  }

  verbs.push({
    id: "remove",
    group: "remove",
    label: _("Remove {name}", { name }),
    icon: <TrashIcon />,
    gate: s.removeGate ?? s.gate(_("remove {name}", { name })),
    disabledReason: checking,
    pending: !!checking,
    isDanger: true,
    run: on.remove,
  });
  return verbs;
}

/** Grouped menu actions; data-pending lets command shortcuts wait for checks. */
export const PackageVerbMenuItems: React.FC<{ verbs: PackageVerb[] }> = ({ verbs }) => (
  <>
    {verbs.map((verb, i) => (
      <React.Fragment key={verb.id}>
        {i > 0 && verbs[i - 1].group !== verb.group && <Divider component="li" />}
        <GatedDropdownItem
          gate={verb.gate}
          disabledReason={verb.disabledReason}
          isDanger={verb.isDanger}
          data-pending={verb.pending || undefined}
          icon={verb.icon}
          onClick={verb.run}
        >
          {verb.label}
        </GatedDropdownItem>
      </React.Fragment>
    ))}
  </>
);
