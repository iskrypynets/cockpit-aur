import React, { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  EmptyState,
  EmptyStateBody,
  Flex,
  FlexItem,
  Label,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalVariant,
  SearchInput,
  Spinner,
  Toolbar,
  ToolbarContent,
  ToolbarItem,
} from "@patternfly/react-core";
import { Table, Thead, Tbody, Tr, Th, Td } from "@patternfly/react-table";
import {
  AngleDownIcon,
  AngleUpIcon,
  ArrowUpIcon,
  CheckCircleIcon,
  CodeIcon,
  ExclamationCircleIcon,
  HistoryIcon,
  PlusIcon,
} from "@patternfly/react-icons";
import { AurHistoryEntry, getAurHistoryLog } from "../api";
import { TimeAgo } from "./TimeAgo";
import { formatDuration } from "./ScheduleModal";
import { LogViewer } from "./LogViewer";
import { _ } from "../i18n";

export interface AurHistoryCardProps {
  entries: AurHistoryEntry[];
  searchQuery?: string;
  isLoading?: boolean;
  embedded?: boolean;
}

export const AurHistoryCard: React.FC<AurHistoryCardProps> = ({
  entries,
  searchQuery = "",
  isLoading = false,
  embedded = false,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [localSearch, setLocalSearch] = useState("");
  const [selectedEntry, setSelectedEntry] = useState<AurHistoryEntry | null>(null);
  const [activeLog, setActiveLog] = useState<string | null>(null);
  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);

  const effectiveSearch = embedded ? localSearch : searchQuery;
  const normalizedQuery = effectiveSearch.trim().toLowerCase();
  const filteredEntries = normalizedQuery
    ? entries.filter(
        (e) =>
          e.packages.some((p) => p.toLowerCase().includes(normalizedQuery)) ||
          e.operation.toLowerCase().includes(normalizedQuery) ||
          (e.target && e.target.toLowerCase().includes(normalizedQuery))
      )
    : entries;

  const failedCount = entries.filter((e) => e.status === "failed").length;

  const handleOpenLog = async (entry: AurHistoryEntry) => {
    setSelectedEntry(entry);
    setActiveLog(null);
    setLogError(null);
    setLogLoading(true);
    try {
      const res = await getAurHistoryLog(entry.id);
      setActiveLog(res.log || _("(Log is empty)"));
    } catch (err: unknown) {
      setLogError(err instanceof Error ? err.message : String(err));
    } finally {
      setLogLoading(false);
    }
  };

  const handleCloseModal = () => {
    setSelectedEntry(null);
    setActiveLog(null);
    setLogError(null);
  };

  if (!embedded && entries.length === 0 && !isLoading) {
    return null;
  }

  const tableContent = isLoading && entries.length === 0 ? (
    <EmptyState headingLevel="h3" icon={Spinner} titleText={_("Loading AUR history")} />
  ) : filteredEntries.length === 0 ? (
    embedded ? (
      <EmptyState headingLevel="h3" icon={HistoryIcon} titleText={effectiveSearch ? _("No matching AUR operations") : _("No AUR operations recorded")}>
        <EmptyStateBody>
          {effectiveSearch
            ? _('No AUR operations matching "{query}".', { query: effectiveSearch })
            : _("AUR installs and upgrades performed through Cockpit will appear here.")}
        </EmptyStateBody>
      </EmptyState>
    ) : (
      <p className="pf-v6-u-color-subtle">
        {effectiveSearch
          ? _('No AUR operations matching "{query}".', { query: effectiveSearch })
          : _("No AUR operations recorded.")}
      </p>
    )
  ) : (
    <Table aria-label={_("AUR operations history table")} variant="compact">
      <Thead>
        <Tr>
          <Th width={20}>{_("Time")}</Th>
          <Th width={15}>{_("Operation")}</Th>
          <Th width={30}>{_("Packages")}</Th>
          <Th width={15}>{_("Status")}</Th>
          <Th width={10}>{_("Duration")}</Th>
          <Th width={10} screenReaderText={_("Actions")} />
        </Tr>
      </Thead>
      <Tbody>
        {filteredEntries.map((entry) => {
          const isSuccess = entry.status === "completed";
          const isFailed = entry.status === "failed";
          const isCancelled = entry.status === "cancelled";
          const isInterrupted = entry.status === "interrupted";

          return (
            <Tr key={entry.id}>
              <Td dataLabel={_("Time")}>
                <span title={entry.timestamp}>
                  <TimeAgo timestamp={entry.timestamp} />
                </span>
              </Td>
              <Td dataLabel={_("Operation")}>
                {entry.operation === "install" ? (
                  <Label color="green" isCompact icon={<PlusIcon />}>
                    {_("Install")}
                  </Label>
                ) : (
                  <Label color="blue" isCompact icon={<ArrowUpIcon />}>
                    {_("Upgrade")}
                  </Label>
                )}
              </Td>
              <Td dataLabel={_("Packages")}>
                <Flex spaceItems={{ default: "spaceItemsXs" }} flexWrap={{ default: "wrap" }}>
                  {entry.packages && entry.packages.length > 0 ? (
                    entry.packages.map((pkg) => (
                      <FlexItem key={pkg}>
                        <Label color={isFailed ? "red" : "blue"} isCompact variant="outline">
                          {pkg}
                        </Label>
                      </FlexItem>
                    ))
                  ) : (
                    <span className="pf-v6-u-color-subtle">{_("All packages")}</span>
                  )}
                </Flex>
                {isFailed && entry.error && (
                  <div
                    className="pf-v6-u-mt-xs pf-v6-u-color-danger pf-v6-u-font-size-xs"
                    style={{ wordBreak: "break-word" }}
                  >
                    {entry.error}
                  </div>
                )}
              </Td>
              <Td dataLabel={_("Status")}>
                {isSuccess && (
                  <Label color="green" icon={<CheckCircleIcon />}>
                    {_("Success")}
                  </Label>
                )}
                {isFailed && (
                  <Label color="red" icon={<ExclamationCircleIcon />}>
                    {entry.exit_code !== undefined && entry.exit_code !== null
                      ? _("Failed ({code})", { code: entry.exit_code })
                      : _("Failed")}
                  </Label>
                )}
                {isCancelled && <Label color="orange">{_("Cancelled")}</Label>}
                {isInterrupted && <Label color="orange">{_("Interrupted")}</Label>}
              </Td>
              <Td dataLabel={_("Duration")}>
                {entry.duration_secs !== undefined && entry.duration_secs !== null
                  ? formatDuration(entry.duration_secs)
                  : "—"}
              </Td>
              <Td dataLabel={_("Actions")} className="pf-v6-u-text-align-right">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<CodeIcon />}
                  onClick={() => void handleOpenLog(entry)}
                  aria-label={_("View build log for {id}", { id: entry.id })}
                >
                  {_("Build log")}
                </Button>
              </Td>
            </Tr>
          );
        })}
      </Tbody>
    </Table>
  );

  return (
    <>
      {embedded ? (
        <div className="pf-v6-u-pt-md">
          {entries.length > 0 && (
            <Toolbar>
              <ToolbarContent>
                <ToolbarItem>
                  <SearchInput
                    placeholder={_("Filter AUR operations…")}
                    value={localSearch}
                    onChange={(_event, value) => setLocalSearch(value)}
                    onClear={() => setLocalSearch("")}
                    aria-label={_("Filter AUR operations history")}
                  />
                </ToolbarItem>
                {failedCount > 0 && (
                  <ToolbarItem alignSelf="center">
                    <Label color="red" isCompact icon={<ExclamationCircleIcon />}>
                      {_("{count} failed", { count: failedCount })}
                    </Label>
                  </ToolbarItem>
                )}
                {isLoading && (
                  <ToolbarItem alignSelf="center">
                    <Spinner size="sm" aria-label={_("Loading AUR history")} />
                  </ToolbarItem>
                )}
              </ToolbarContent>
            </Toolbar>
          )}
          {tableContent}
        </div>
      ) : (
        <Card className="pf-v6-u-mb-lg">
          <CardHeader
            actions={{
              actions: (
                <Button
                  variant="plain"
                  onClick={() => setIsExpanded(!isExpanded)}
                  aria-label={isExpanded ? _("Collapse AUR operations history") : _("Expand AUR operations history")}
                >
                  {isExpanded ? <AngleUpIcon /> : <AngleDownIcon />}
                </Button>
              ),
              hasNoOffset: false,
            }}
          >
            <CardTitle>
              <Flex spaceItems={{ default: "spaceItemsSm" }} alignItems={{ default: "alignItemsCenter" }}>
                <FlexItem>
                  <span style={{ fontWeight: 600, fontSize: "1.05rem" }}>{_("AUR Operations History")}</span>
                </FlexItem>
                <FlexItem>
                  <Badge isRead={failedCount === 0}>{filteredEntries.length}</Badge>
                </FlexItem>
                {failedCount > 0 && (
                  <FlexItem>
                    <Label color="red" isCompact icon={<ExclamationCircleIcon />}>
                      {_("{count} failed", { count: failedCount })}
                    </Label>
                  </FlexItem>
                )}
                {isLoading && (
                  <FlexItem>
                    <Spinner size="sm" aria-label={_("Loading AUR history")} />
                  </FlexItem>
                )}
              </Flex>
            </CardTitle>
          </CardHeader>

          {isExpanded && <CardBody>{tableContent}</CardBody>}
        </Card>
      )}

      {selectedEntry && (
        <Modal
          variant={ModalVariant.large}
          isOpen={true}
          onClose={handleCloseModal}
          aria-labelledby="aur-history-modal-title"
        >
          <ModalHeader
            labelId="aur-history-modal-title"
            title={_("AUR Build Log: {target}", { target: selectedEntry.packages.join(", ") || selectedEntry.operation })}
            description={
              selectedEntry.exit_code !== undefined && selectedEntry.exit_code !== null
                ? _("Operation: {operation} • Status: {status} (exit code {code}) • Time: {time}", {
                    operation: selectedEntry.operation,
                    status: selectedEntry.status,
                    code: selectedEntry.exit_code,
                    time: selectedEntry.timestamp,
                  })
                : _("Operation: {operation} • Status: {status} • Time: {time}", {
                    operation: selectedEntry.operation,
                    status: selectedEntry.status,
                    time: selectedEntry.timestamp,
                  })
            }
          />
          <ModalBody>
            {logLoading ? (
              <Flex justifyContent={{ default: "justifyContentCenter" }} className="pf-v6-u-p-xl">
                <Spinner size="lg" aria-label={_("Loading build log...")} />
              </Flex>
            ) : logError ? (
              <div className="pf-v6-u-color-danger pf-v6-u-p-md">
                {_("Failed to load build log: {error}", { error: logError })}
              </div>
            ) : (
              <LogViewer
                log={activeLog ?? ""}
                aria-label={_("AUR Build Log: {target}", { target: selectedEntry.packages.join(", ") || selectedEntry.operation })}
              />
            )}
          </ModalBody>
          <ModalFooter>
            <Button variant="link" onClick={handleCloseModal}>
              {_("Close")}
            </Button>
          </ModalFooter>
        </Modal>
      )}
    </>
  );
};
