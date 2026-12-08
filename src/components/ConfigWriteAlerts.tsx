import { ErrorDetails } from "./ErrorDetails";
import React, { useEffect, useId, useRef, useState } from "react";
import {
  Alert,
  AlertActionCloseButton,
  Button,
  CodeBlock,
  CodeBlockCode,
  Content,
  ContentVariants,
  ExpandableSection,
  Flex,
  FlexItem,
  List,
  ListItem,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalVariant,
  Spinner,
} from "@patternfly/react-core";
import type { ConfigFileEditor, OutsideNotice } from "../hooks/useConfigFileEditor";
import type { MutationGate } from "../hooks/useMutationGate";
import { useBackdropClose } from "../hooks/useBackdropClose";
import { _ } from "../i18n";
import { sanitizeErrorMessage } from "../utils";
import { GatedButton } from "./GatedButton";
import { RefreshFailedAlert } from "./LoadErrorState";
import { UndoAlert } from "./UndoAlert";

interface ConfigWriteAlertsProps<T> {
  editor: ConfigFileEditor<T>;
  /** Short file name for titles and buttons, such as "pacman.conf". */
  fileLabel: string;
  notSavedTitle: string;
  saveBlockedReason: string | null;
  restoreGate: MutationGate;
}

function timeOf(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function ConfigWriteAlerts<T>({
  editor, fileLabel, notSavedTitle, saveBlockedReason, restoreGate,
}: ConfigWriteAlertsProps<T>) {
  const forceTitleId = useId();
  const restoreTitleId = useId();
  const noticeChangesId = useId();
  const reappliedRef = useRef<HTMLDivElement>(null);
  const [expandedNotice, setExpandedNotice] = useState<OutsideNotice | null>(null);
  const forceOpen = editor.outsideChange !== null;
  const {
    saveError, configChanged, restoreError, reapplied, lastWrite, discarded, outsideChange,
    outsideNotice, refreshError, restoreConflict,
  } = editor;
  const sources = _("for example {sources}", { sources: editor.changeSources });
  const showNoticeChanges = outsideNotice !== null && expandedNotice === outsideNotice;
  useBackdropClose(forceOpen, editor.closeForceSave);
  useBackdropClose(restoreConflict !== null, editor.cancelRestore);

  // The reapply action unmounts with its alert; keep focus near the result.
  // An outside change arrives unasked, so focus stays where the user is.
  useEffect(() => {
    if (reapplied && !reapplied.outside) reappliedRef.current?.querySelector<HTMLElement>("button")?.focus();
  }, [reapplied]);

  return (
    <>
      {saveError && (
        <Alert
          variant="danger"
          isInline
          title={configChanged ? _("{file} changed since you started editing", { file: editor.file }) : notSavedTitle}
          className="pf-v6-u-mb-md"
          actionLinks={configChanged ? (
            <>
              <Button variant="link" isInline onClick={editor.reapply}>
                {editor.pendingChanges.length === 1
                  ? _("Reload and reapply my {count} change", { count: editor.pendingChanges.length })
                  : _("Reload and reapply my {count} changes", { count: editor.pendingChanges.length })}
              </Button>
              <GatedButton disabledReason={saveBlockedReason} variant="link" isInline onClick={editor.openForceSave}>
                {_("Save my version anyway")}
              </GatedButton>
            </>
          ) : (
            <GatedButton disabledReason={saveBlockedReason} variant="link" isInline onClick={() => editor.save()}>
              {_("Try again")}
            </GatedButton>
          )}
        >
          {configChanged
            ? _("The change may come from this page or elsewhere ({sources}). Nothing was written. Reapplying reads the file as it is now and makes your changes again on top of it.", { sources })
            : sanitizeErrorMessage(saveError.message)}{" "}
          {_("Your changes are still here.")}
          <ErrorDetails details={saveError.details} />
        </Alert>
      )}
      {refreshError && (
        <RefreshFailedAlert
          what={fileLabel}
          error={editor.hasChanges
            ? (editor.pendingChanges.length === 1
              ? _("{error} Your {count} unsaved change is still here.", { error: refreshError, count: editor.pendingChanges.length })
              : _("{error} Your {count} unsaved changes are still here.", { error: refreshError, count: editor.pendingChanges.length }))
            : refreshError}
          details={editor.refreshErrorDetails}
          onRetry={editor.retryRefresh}
        />
      )}
      {outsideNotice && !reapplied && (
        <Alert
          variant="info"
          isInline
          isPlain
          title={_("{file} changed at {time}", { file: fileLabel, time: timeOf(outsideNotice.at) })}
          className="pf-v6-u-mb-md"
          actionClose={<AlertActionCloseButton title={_("{file} changed", { file: fileLabel })} onClose={editor.dismissOutsideNotice} />}
          actionLinks={outsideNotice.changes.length > 0 ? (
            <Button
              variant="link"
              isInline
              aria-expanded={showNoticeChanges}
              aria-controls={noticeChangesId}
              onClick={() => setExpandedNotice(showNoticeChanges ? null : outsideNotice)}
            >
              {showNoticeChanges ? _("Hide changes") : _("Show changes")}
            </Button>
          ) : undefined}
        >
          {_("The table shows the file as it is now ({sources}).", { sources })}
          {outsideNotice.changes.length === 0 && ` ${_("The change is in lines this page does not show, such as comments or options.")}`}
          <div id={noticeChangesId} hidden={!showNoticeChanges}>
            <List className="pf-v6-u-mt-sm">
              {outsideNotice.changes.map((c) => <ListItem key={c}>{c}</ListItem>)}
            </List>
          </div>
        </Alert>
      )}
      {restoreError && (
        <Alert
          variant="danger"
          isInline
          title={_("{file} not restored", { file: editor.file })}
          className="pf-v6-u-mb-md"
          actionClose={<AlertActionCloseButton title={_("{file} not restored", { file: editor.file })} onClose={editor.dismissRestoreError} />}
          actionLinks={
            <GatedButton gate={restoreGate} disabledReason={editor.lockReason} variant="link" isInline onClick={editor.retryRestore}>
              {_("Try again")}
            </GatedButton>
          }
        >
          {_("{message} The file was not changed.", { message: sanitizeErrorMessage(restoreError.message) })}
          <ErrorDetails details={restoreError.details} />
        </Alert>
      )}
      {reapplied && (
        <div ref={reappliedRef}>
          <Alert
            variant={reapplied.skipped.length > 0 ? "warning" : "info"}
            isInline
            title={reapplied.outside
              ? _("{file} changed since you started editing", { file: fileLabel })
              : reapplied.skipped.length > 0
                ? (reapplied.skipped.length === 1
                  ? _("{count} change no longer applies", { count: reapplied.skipped.length })
                  : _("{count} changes no longer apply", { count: reapplied.skipped.length }))
                : (reapplied.applied === 1
                  ? _("Reapplied {count} change to the current file", { count: reapplied.applied })
                  : _("Reapplied {count} changes to the current file", { count: reapplied.applied }))}
            className="pf-v6-u-mb-md"
            actionClose={<AlertActionCloseButton onClose={editor.dismissReapplied} />}
          >
            {reapplied.outside && (
              <Content component={ContentVariants.p} className="pf-v6-u-mb-sm">
                {_("The change may come from this page or elsewhere ({sources}).", { sources })}
              </Content>
            )}
            {reapplied.outside && reapplied.applied > 0 && (
              <Content component={ContentVariants.p} className="pf-v6-u-mb-sm">
                {reapplied.applied === 1
                  ? _("Your {count} change was reapplied to the file as it is now.", { count: reapplied.applied })
                  : _("Your {count} changes were reapplied to the file as it is now.", { count: reapplied.applied })}
              </Content>
            )}
            {reapplied.outside && reapplied.skipped.length > 0 && (
              <Content component={ContentVariants.p}>
                {reapplied.skipped.length === 1
                  ? _("{count} change no longer applies:", { count: reapplied.skipped.length })
                  : _("{count} changes no longer apply:", { count: reapplied.skipped.length })}
              </Content>
            )}
            {reapplied.skipped.length > 0 && (
              <List className="pf-v6-u-mb-sm">
                {reapplied.skipped.map((s) => <ListItem key={s}>{s}</ListItem>)}
              </List>
            )}
            {reapplied.applied === 0
              ? _("Nothing is left to save.")
              : !reapplied.outside &&
                (reapplied.applied === 1
                  ? _("{count} change is ready to save on top of the current file.", { count: reapplied.applied })
                  : _("{count} changes are ready to save on top of the current file.", { count: reapplied.applied }))}
          </Alert>
        </div>
      )}
      <UndoAlert
        variant={discarded ? "info" : "success"}
        title={discarded ? _("Changes discarded") : lastWrite?.title ?? null}
        onUndo={discarded ? editor.undoDiscard : lastWrite?.backupTimestamp != null && lastWrite.revision ? editor.undo : undefined}
        gate={discarded ? undefined : restoreGate}
        disabledReason={discarded
          ? editor.hasChanges && _("You have made new changes since discarding")
          : editor.hasChanges ? _("Save or discard your changes first") : editor.lockReason}
        onClose={discarded ? editor.dismissDiscarded : editor.dismissLastWrite}
      />
      <Modal
        variant={ModalVariant.small}
        isOpen={forceOpen}
        onClose={editor.closeForceSave}
        aria-labelledby={forceTitleId}
      >
        <ModalHeader title={_("Replace {file}?", { file: fileLabel })} labelId={forceTitleId} titleIconVariant="warning" />
        <ModalBody>
          <Content component={ContentVariants.p}>
            <code>{editor.file}</code>{" "}
            {_("changed since you started editing ({sources}). Saving your version replaces those changes. The current file is backed up first.", { sources })}
          </Content>
          {outsideChange?.status === "loading" ? (
            <Spinner size="md" aria-label={_("Reading {file}", { file: editor.file })} />
          ) : outsideChange?.status === "failed" ? (
            <>
              <Content component={ContentVariants.p}>
                {_("The current file could not be read: {message}", { message: sanitizeErrorMessage(outsideChange.message) })}
              </Content>
              <ErrorDetails details={outsideChange.details} />
            </>
          ) : outsideChange?.status === "ready" && outsideChange.changes.length > 0 ? (
            <>
              <Content component={ContentVariants.p}>{_("Changed since you started editing:")}</Content>
              <List>
                {outsideChange.changes.map((c) => <ListItem key={c}>{c}</ListItem>)}
              </List>
            </>
          ) : outsideChange?.status === "ready" ? (
            <Content component={ContentVariants.p}>
              {_("The outside change is in lines this page does not show, such as comments or options.")}
            </Content>
          ) : null}
        </ModalBody>
        <ModalFooter>
          <GatedButton disabledReason={saveBlockedReason ?? (outsideChange?.status !== "ready" ? _("Read the current file before replacing it") : null)} variant="danger" onClick={editor.forceSave}>
            {_("Replace {file}", { file: fileLabel })}
          </GatedButton>
          <Button variant="link" onClick={editor.closeForceSave}>{_("Cancel")}</Button>
        </ModalFooter>
      </Modal>
      <Modal
        variant={ModalVariant.small}
        isOpen={restoreConflict !== null}
        onClose={editor.cancelRestore}
        aria-labelledby={restoreTitleId}
      >
        <ModalHeader title={_("Restore over the changed {file}?", { file: fileLabel })} labelId={restoreTitleId} titleIconVariant="warning" />
        <ModalBody>
          <Content component={ContentVariants.p}>
            <code>{editor.file}</code>{" "}
            {_("changed since this page last read it ({sources}). Restoring replaces these changes:", { sources })}
          </Content>
          <List className="pf-v6-u-my-sm">
            {restoreConflict?.changes.map((c) => <ListItem key={c}>{c}</ListItem>)}
          </List>
          <Content component={ContentVariants.p}>{_("The current file is backed up first.")}</Content>
        </ModalBody>
        <ModalFooter>
          <GatedButton gate={restoreGate} disabledReason={editor.lockReason} variant="danger" onClick={editor.confirmRestore}>
            {_("Replace changes and restore")}
          </GatedButton>
          <Button variant="link" onClick={editor.cancelRestore}>{_("Cancel")}</Button>
        </ModalFooter>
      </Modal>
    </>
  );
}

interface ConfigPendingChangesProps<T> {
  editor: ConfigFileEditor<T>;
  renderText: () => string;
  textCaption: string;
  onDiscard: () => void;
}

export function ConfigPendingChanges<T>({ editor, renderText, textCaption, onDiscard }: ConfigPendingChangesProps<T>) {
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const [textExpanded, setTextExpanded] = useState(false);
  const n = editor.pendingChanges.length;
  if (n === 0) return null;
  return (
    <Flex
      alignItems={{ default: "alignItemsFlexStart" }}
      spaceItems={{ default: "spaceItemsMd" }}
      className="pf-v6-u-mb-md"
    >
      <FlexItem grow={{ default: "grow" }}>
        <ExpandableSection
          toggleText={_("Pending changes ({count})", { count: n })}
          isExpanded={expanded ?? n <= 5}
          onToggle={(_event, value) => setExpanded(value)}
        >
          <List isPlain>
            {editor.pendingChanges.map((change) => (
              <ListItem key={change}>{change}</ListItem>
            ))}
          </List>
          <ExpandableSection
            toggleText={_("View result as text")}
            isExpanded={textExpanded}
            onToggle={(_event, value) => setTextExpanded(value)}
            className="pf-v6-u-mt-sm"
          >
            <Content component={ContentVariants.p} className="pf-v6-u-mb-sm">{textCaption}</Content>
            {textExpanded && (
              <CodeBlock>
                <CodeBlockCode>{renderText()}</CodeBlockCode>
              </CodeBlock>
            )}
          </ExpandableSection>
        </ExpandableSection>
      </FlexItem>
      <FlexItem>
        <GatedButton variant="link" disabledReason={editor.lockReason} onClick={onDiscard}>
          {_("Discard changes")}
        </GatedButton>
      </FlexItem>
    </Flex>
  );
}

interface RestoreGuardModalProps {
  isOpen: boolean;
  file: string;
  fileLabel: string;
  changes: string[];
  backupDate: string | undefined;
  onConfirm: () => void;
  onCancel: () => void;
}

export const RestoreGuardModal: React.FC<RestoreGuardModalProps> = ({
  isOpen, file, fileLabel, changes, backupDate, onConfirm, onCancel,
}) => {
  const titleId = useId();
  useBackdropClose(isOpen, onCancel);
  return (
    <Modal variant={ModalVariant.small} isOpen={isOpen} onClose={onCancel} aria-labelledby={titleId}>
      <ModalHeader title={_("Restore {file} backup?", { file: fileLabel })} labelId={titleId} titleIconVariant="warning" />
      <ModalBody>
        {changes.length === 1
          ? _("Your {count} unsaved change to {file} will be lost:", { count: changes.length, file: fileLabel })
          : _("Your {count} unsaved changes to {file} will be lost:", { count: changes.length, file: fileLabel })}
        <List className="pf-v6-u-my-sm">
          {changes.map((change) => <ListItem key={change}>{change}</ListItem>)}
        </List>
        {backupDate
          ? _("The current {file} is backed up first, then replaced with the backup from {date}.", { file, date: backupDate })
          : _("The current {file} is backed up first.", { file })}
      </ModalBody>
      <ModalFooter>
        <Button variant="danger" onClick={onConfirm}>{_("Discard changes and restore")}</Button>
        <Button variant="link" onClick={onCancel}>{_("Cancel")}</Button>
      </ModalFooter>
    </Modal>
  );
};
