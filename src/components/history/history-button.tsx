"use client";

import { History, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { timeAgo } from "@/lib/history/format";
import {
  clearHistory,
  deleteHistoryEntry,
  type HistoryEntry,
} from "@/lib/history/store";
import { openHistoryEntry, useHistory } from "@/lib/history/use-history";
import { TARGET_INFO } from "@/lib/session/schemas";

interface Confirmation {
  title: string;
  body: string;
  confirmLabel: string;
  run: () => void;
}

/**
 * The History button in the header and its side panel. History lives in this
 * browser only. Native <dialog> elements give focus handling and Escape for
 * free.
 */
export function HistoryButton() {
  const entries = useHistory();
  const panel = useRef<HTMLDialogElement>(null);
  const confirmDialog = useRef<HTMLDialogElement>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const open = (entry: HistoryEntry) => {
    panel.current?.close();
    openHistoryEntry(entry);
  };

  const ask = (next: Confirmation) => {
    setConfirmation(next);
    confirmDialog.current?.showModal();
  };

  const sharedCount = (list: HistoryEntry[]) =>
    list.reduce((sum, e) => sum + Object.keys(e.shares).length, 0);

  const SHARE_NOTE =
    " Links you shared stay online, and you won't be able to stop them from this browser afterwards.";

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => panel.current?.showModal()}
        aria-haspopup="dialog"
      >
        <History aria-hidden="true" />
        History
        {entries.length > 0 && (
          <span
            className="text-muted-foreground"
            aria-label={`${entries.length} saved`}
          >
            {entries.length}
          </span>
        )}
      </Button>

      <dialog
        ref={panel}
        aria-labelledby="history-title"
        onClick={(event) => {
          if (event.target === panel.current) panel.current?.close();
        }}
        className="drawer fixed inset-y-0 right-0 m-0 ml-auto h-dvh max-h-none w-[min(26rem,100vw)] max-w-none border-l border-line bg-surface p-0 text-foreground backdrop:bg-black/60"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line p-4">
            <h2 id="history-title" className="text-lg font-semibold">
              History
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close history"
              onClick={() => panel.current?.close()}
            >
              <X aria-hidden="true" />
            </Button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {entries.length === 0 ? (
              <p className="text-muted-foreground">
                Your forged prompts will show up here.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {entries.map((entry) => (
                  <li
                    key={entry.sessionId}
                    className="flex items-stretch gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => open(entry)}
                      className="flex min-w-0 flex-1 flex-col gap-1 rounded-md border border-line bg-raised p-3 text-left transition-colors duration-150 hover:border-ink"
                    >
                      <span className="line-clamp-2 text-base font-medium">
                        {entry.title}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {TARGET_INFO[entry.target].name}
                        {entry.score !== null && ` · Score ${entry.score}`}
                        {Object.keys(entry.shares).length > 0 && " · Shared"}
                        {` · ${timeAgo(entry.updatedAt)}`}
                      </span>
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete "${entry.title}" from history`}
                      onClick={() => {
                        const shared = Object.keys(entry.shares).length > 0;
                        if (!shared) {
                          deleteHistoryEntry(entry.sessionId);
                          return;
                        }
                        ask({
                          title: "Delete this prompt from history?",
                          body: `It has a share link.${SHARE_NOTE}`,
                          confirmLabel: "Delete",
                          run: () => deleteHistoryEntry(entry.sessionId),
                        });
                      }}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-line p-4">
            <Button
              type="button"
              variant="outline"
              disabled={entries.length === 0}
              onClick={() =>
                ask({
                  title: "Clear all history?",
                  body: `This removes ${entries.length} saved prompt${entries.length === 1 ? "" : "s"} from this browser.${
                    sharedCount(entries) > 0 ? SHARE_NOTE : ""
                  }`,
                  confirmLabel: "Clear history",
                  run: clearHistory,
                })
              }
            >
              Clear history
            </Button>
          </div>
        </div>
      </dialog>

      <dialog
        ref={confirmDialog}
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-lg border border-line-strong bg-surface p-5 text-foreground backdrop:bg-black/70"
      >
        <div className="flex flex-col gap-4">
          <h2 id="confirm-title" className="text-lg font-semibold">
            {confirmation?.title}
          </h2>
          <p id="confirm-body" className="text-muted-foreground">
            {confirmation?.body}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => confirmDialog.current?.close()}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                confirmation?.run();
                confirmDialog.current?.close();
              }}
            >
              {confirmation?.confirmLabel}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
