import React from "react";
import {
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateBody,
  EmptyStateFooter,
} from "@patternfly/react-core";
import { DisconnectedIcon } from "@patternfly/react-icons";
import { ARCH_STATUS_URL } from "../constants";
import { _, t } from "../i18n";

interface NetworkErrorStateProps {
  /** What couldn't be loaded, e.g. "updates", "mirror status". */
  resource?: string;
  onRetry?: () => void;
  retryLabel?: string;
  onDismiss?: () => void;
  headingLevel?: "h1" | "h2" | "h3" | "h4";
  onViewMirrors?: () => void;
}

/**
 * Unified empty state for connectivity failures reaching Arch Linux services.
 * Network calls run on the managed host, so this means the host is offline or
 * the upstream service is down, not the browser.
 */
export const NetworkErrorState: React.FunctionComponent<NetworkErrorStateProps> = ({
  resource,
  onRetry,
  retryLabel = _("Try again"),
  onDismiss,
  headingLevel = "h2",
  onViewMirrors,
}) => (
  <EmptyState
    headingLevel={headingLevel}
    icon={DisconnectedIcon}
    titleText={_("Can't reach Arch Linux services")}
    status="warning"
  >
    <EmptyStateBody>
      {resource ? `${_("Couldn't load {resource}.", { resource })} ` : null}
      {_("Check the host's network connection or the")}{" "}
      <a href={ARCH_STATUS_URL} target="_blank" rel="noopener noreferrer">
        {_("Arch Linux status page")}
      </a>
      .
      {onViewMirrors && (
        <span className="pf-v6-u-display-block pf-v6-u-mt-sm">
          {t("mirrorRecommendation")}
        </span>
      )}
    </EmptyStateBody>
    {(onRetry || onDismiss || onViewMirrors) && (
      <EmptyStateFooter>
        <EmptyStateActions>
          {onRetry && (
            <Button variant="primary" onClick={() => onRetry()}>
              {retryLabel}
            </Button>
          )}
          {onViewMirrors && (
            <Button variant="secondary" onClick={onViewMirrors}>
              {t("openMirrors")}
            </Button>
          )}
          {onDismiss && (
            <Button variant="link" onClick={onDismiss}>
              {_("Dismiss")}
            </Button>
          )}
        </EmptyStateActions>
      </EmptyStateFooter>
    )}
  </EmptyState>
);
