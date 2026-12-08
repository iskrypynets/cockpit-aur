import React, { useState, useEffect } from "react";
import {
  Alert,
  AlertActionLink,
  Card,
  CardBody,
  Dropdown,
  DropdownItem,
  DropdownList,
} from "@patternfly/react-core";
import { UpdateInfo, KeyringStatusResponse, formatSize, getAurHelper, type AurHelperInfo } from "../api";
import { StatBox } from "./StatBox";
import { kebabToggle } from "./KebabToggle";
import { SettingsModal } from "./SettingsModal";
import { useAdminPermission } from "../hooks/useAdminPermission";
import { useNavigation } from "../contexts/NavigationContext";
import { SIGNOFF_TILE_FILTER } from "./SignoffsView";
import { plural } from "../utils";
import { _ } from "../i18n";

const drillName = (subject: string, action: string) => `${subject}, ${action}`;

export const SystemOverviewCard: React.FC<{
  updates: UpdateInfo[];
  securityCount: number;
  securityLoading: boolean;
  securityUnavailable: boolean;
  orphanCount: number | null;
  cacheSize: number | null;
  keyringStatus: KeyringStatusResponse | null;
  summaryLoading: boolean;
  /** Installed, pending packages not yet signed off by the stored ArchWeb user. */
  pendingSignoffs?: number | null;
  securityFilterActive?: boolean;
  onToggleSecurityFilter?: () => void;
  securityEnabled: boolean | null;
  onSetSecurityEnabled: (enabled: boolean) => void;
  securityToggleBusy: boolean;
  /** Why the last advisory toggle failed; `securityEnabled` is the state it was left in. */
  securityToggleError?: string | null;
}> = ({ updates, securityCount, securityLoading, securityUnavailable, orphanCount, cacheSize, keyringStatus, summaryLoading, pendingSignoffs, securityFilterActive, onToggleSecurityFilter, securityEnabled, onSetSecurityEnabled, securityToggleBusy, securityToggleError }) => {
  const securityFilterable = securityEnabled && !!onToggleSecurityFilter && !securityLoading && !securityUnavailable && securityCount > 0;
  const { onViewOrphans, onViewCache, onViewKeyring, onViewSignoffs } = useNavigation();
  const isAdmin = useAdminPermission();
  const mayToggle = isAdmin === true && !securityToggleBusy && securityEnabled !== null;
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [aurHelper, setAurHelper] = useState<AurHelperInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAurHelper()
      .then((info) => { if (!cancelled) setAurHelper(info); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  const settingsMenu = (
    <Dropdown
      isOpen={menuOpen}
      onOpenChange={setMenuOpen}
      popperProps={{ position: "right" }}
      toggle={kebabToggle(_("Overview settings"), menuOpen, () => setMenuOpen(!menuOpen))}
    >
      <DropdownList>
        <DropdownItem
          hasCheckbox={securityEnabled !== null}
          isSelected={securityEnabled === true}
          isDisabled={!mayToggle}
          isAriaDisabled={!mayToggle}
          description={
            securityEnabled === null ? _("Saved advisory setting is unavailable") : isAdmin === false
              ? _("Not permitted to change system settings")
              : _("Queries the Arch Security Tracker for installed packages")
          }
          onClick={() => { if (mayToggle) onSetSecurityEnabled(!securityEnabled); }}
        >
          {_("Check security advisories")}
        </DropdownItem>
        <DropdownItem
          onClick={() => {
            setMenuOpen(false);
            setSettingsModalOpen(true);
          }}
          description={_("Configure AUR cache TTL, operation timeouts, and network settings")}
        >
          {_("AUR & Timeout Settings...")}
        </DropdownItem>
      </DropdownList>
    </Dropdown>
  );
  return (
  <Card component="section" aria-label={_("System overview")} className="pf-v6-u-mb-md">
    <CardBody>
      {securityToggleError && (
        <Alert
          variant="danger"
          isInline
          isPlain
          className="pf-v6-u-mb-md"
          title={securityEnabled
            ? _("Could not turn security advisory checks off. They are still on.")
            : _("Could not turn security advisory checks on. They are still off.")}
          actionLinks={
            <AlertActionLink isDisabled={!mayToggle} onClick={() => onSetSecurityEnabled(!securityEnabled)}>
              {_("Try again")}
            </AlertActionLink>
          }
        >
          {securityToggleError}
        </Alert>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "0.75rem" }}>
        {settingsMenu}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
          gap: "0.75rem",
          alignItems: "stretch",
        }}
      >
        <StatBox
          label={_("Updates")}
          value={(updates.length).toLocaleString()}
          color={updates.length > 0 ? "danger" : "success"}
        />
        {securityEnabled && (
          <StatBox
            label={securityFilterActive ? _("Show all") : _("Security")}
            value={
              securityFilterActive
                ? (updates.length).toLocaleString()
                : securityLoading || securityUnavailable
                  ? "-"
                  : (securityCount).toLocaleString()
            }
            color={!securityFilterActive && !securityUnavailable && securityCount > 0 ? "danger" : "default"}
            isLoading={securityLoading}
            onClick={securityFilterable ? onToggleSecurityFilter : undefined}
            isActive={securityFilterable ? securityFilterActive : undefined}
            ariaLabel={securityFilterActive ? _("Show all updates") : _("Filter to security updates")}
          />
        )}
        <StatBox
          label={_("Orphans")}
          value={orphanCount !== null ? (orphanCount).toLocaleString() : "-"}
          color={orphanCount && orphanCount > 0 ? "warning" : "default"}
          isLoading={summaryLoading}
          onClick={onViewOrphans}
          ariaLabel={drillName(orphanCount !== null && !summaryLoading ? plural(orphanCount, "orphan") : _("Orphans"), _("view orphaned packages"))}
          description={_("Packages installed as dependencies that are no longer required by any other package. Usually safe to remove.")}
        />
        <StatBox
          label={_("Cache")}
          value={cacheSize !== null ? formatSize(cacheSize) : "-"}
          isLoading={summaryLoading}
          onClick={onViewCache}
          ariaLabel={drillName(cacheSize !== null && !summaryLoading ? _("{size} in package cache", { size: formatSize(cacheSize) }) : _("Package cache"), _("view package cache"))}
        />
        <StatBox
          label={_("Keyring")}
          value={keyringStatus ? plural(keyringStatus.total, "key") : "-"}
          color={keyringStatus?.warnings.length ? "warning" : "default"}
          isLoading={summaryLoading}
          onClick={onViewKeyring}
          ariaLabel={drillName(keyringStatus && !summaryLoading ? _("{keys} in keyring", { keys: plural(keyringStatus.total, "key") }) : _("Keyring"), _("view keyring"))}
        />
        {pendingSignoffs != null && onViewSignoffs && (
          <StatBox
            label={_("To sign off")}
            value={(pendingSignoffs).toLocaleString()}
            color={pendingSignoffs > 0 ? "info" : "default"}
            onClick={() => onViewSignoffs(SIGNOFF_TILE_FILTER)}
            ariaLabel={drillName(_("{packages} to sign off", { packages: plural(pendingSignoffs, "package") }), _("view package signoffs"))}
            description={_("Installed packages from [testing] repositories that are still pending and that you have not signed off. Package maintainers sign off tested packages before they move to stable.")}
          />
        )}
        <StatBox
          label={_("AUR Helper")}
          value={aurHelper ? (aurHelper.available ? aurHelper.helper : _("none")) : "…"}
          color={aurHelper?.available ? "success" : "default"}
          description={
            aurHelper?.available
              ? _("{helper} detected at {path} ({version})", { helper: aurHelper.helper, path: aurHelper.path ?? "", version: aurHelper.version || _("active") })
              : _("Neither yay nor paru was detected in PATH. Install yay or paru to enable AUR package management.")
          }
        />
      </div>
      <SettingsModal isOpen={settingsModalOpen} onClose={() => setSettingsModalOpen(false)} />
    </CardBody>
  </Card>
  );
};
