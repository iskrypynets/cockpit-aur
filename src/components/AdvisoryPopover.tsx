import React from "react";
import { Label, Popover } from "@patternfly/react-core";
import { ShieldAltIcon } from "@patternfly/react-icons";
import { PackageSecurityAdvisory } from "../api";
import { _ } from "../i18n";
import { severityColor } from "../severity";
import { NO_FIX_CAVEAT, PartitionedAdvisories, UNOFFERED_FIX_CAVEAT, highestOf } from "../security";

const subtleText: React.CSSProperties = {
  color: "var(--pf-t--global--text--color--subtle)",
  fontSize: "0.85em",
};

const AdvisoryLine: React.FC<{ advisory: PackageSecurityAdvisory }> = ({ advisory }) => (
  <div style={{ marginBottom: "0.5rem" }}>
    <a
      href={`https://security.archlinux.org/${advisory.avg_name}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {advisory.avg_name}
    </a>
    {" "}<Label isCompact color={severityColor(advisory.severity)}>{advisory.severity}</Label>
    <div style={subtleText}>
      {advisory.advisory_type}
      {advisory.cve_ids.length > 0 && ` (${advisory.cve_ids.join(", ")})`}
    </div>
    <div style={subtleText}>
      {advisory.fixed_version
        ? _("fixed in {fixed}, installed {installed}", { fixed: advisory.fixed_version, installed: advisory.installed_version })
        : _("filed against {affected}, installed {installed}", { affected: advisory.affected_version, installed: advisory.installed_version })}
    </div>
  </div>
);

export const AdvisoryPopover: React.FC<{ partition: PartitionedAdvisories }> = ({ partition }) => {
  const { actionable, unresolved } = partition;
  const unavailable = unresolved.filter((advisory) => advisory.fixed_version != null);
  const unfixed = unresolved.filter((advisory) => advisory.fixed_version == null);
  const total = actionable.length + unresolved.length;
  const highest = highestOf(actionable);
  return (
    <Popover
      headerContent={total === 1 ? _("{count} security advisory", { count: total }) : _("{count} security advisories", { count: total })}
      bodyContent={
        <div onClick={(e) => e.stopPropagation()}>
          {actionable.length > 0 && (
            <div style={{ marginBottom: "0.75rem" }}>
              <strong>{_("Fixed by updating")}</strong>
              {actionable.map((a) => (
                <AdvisoryLine key={a.avg_name} advisory={a} />
              ))}
            </div>
          )}
          {unavailable.length > 0 && (
            <div style={{ marginBottom: "0.75rem" }}>
              <strong>{_("Fix not offered by the configured repositories")}</strong>
              {unavailable.map((a) => (
                <AdvisoryLine key={a.avg_name} advisory={a} />
              ))}
              <div style={{ ...subtleText, marginTop: "0.25rem" }}>
                {_(UNOFFERED_FIX_CAVEAT)}
              </div>
            </div>
          )}
          {unfixed.length > 0 && (
            <div>
              <strong>{_("No fix recorded")}</strong>
              {unfixed.map((a) => (
                <AdvisoryLine key={a.avg_name} advisory={a} />
              ))}
              <div style={{ ...subtleText, marginTop: "0.25rem" }}>
                {_(NO_FIX_CAVEAT)}
              </div>
            </div>
          )}
        </div>
      }
    >
      <Label
        isCompact
        color={highest ? severityColor(highest.severity) : "grey"}
        icon={<ShieldAltIcon />}
        className="pf-v6-u-ml-sm"
        style={{ cursor: "pointer" }}
        onClick={(e) => e.stopPropagation()}
      >
        {highest ? _(highest.severity) : unavailable.length > 0 ? _("Fix not offered") : _("No fix")}
        {total > 1 && ` +${total - 1}`}
      </Label>
    </Popover>
  );
};
