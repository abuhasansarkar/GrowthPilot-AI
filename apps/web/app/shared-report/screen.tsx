"use client";
import { useEffect, useState } from "react";
import { FileX2, Printer } from "lucide-react";
import { Button } from "../../../../packages/ui/components/button";
import {
  sharedLink,
  type SharedReport,
} from "../../../../packages/contracts/office";
import { when } from "../../../../packages/ui/lib/when";
import { request } from "../request";
import { ReportView } from "../report-view";
export function SharedReportScreen() {
  const [report, set] = useState<SharedReport>(),
    [error, fail] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const open = () => {
      set(undefined);
      fail("");
      const link = sharedLink.safeParse(
        Object.fromEntries(new URLSearchParams(location.hash.slice(1))),
      );
      if (!link.success) return fail("Open the full link you received.");
      request<SharedReport>(
        "/v1/shared-reports",
        link.data,
        undefined,
        controller.signal,
      )
        .then((r) => !controller.signal.aborted && set(r))
        .catch((e: Error) => !controller.signal.aborted && fail(e.message));
    };
    open();
    addEventListener("hashchange", open);
    return () => {
      controller.abort();
      removeEventListener("hashchange", open);
    };
  }, []);
  return (
    <main className="page stack max-w-5xl">
      <h1 className="sr-only">Shared report</h1>
      {error && (
        <div className="empty">
          <FileX2 aria-hidden />
          <h2>This report cannot be opened</h2>
          <p role="alert">{error}</p>
        </div>
      )}
      {!report && !error && <p role="status">Opening the report…</p>}
      {report && (
        <>
          <div className="row between print:hidden">
            <p className="hint">
              This link works until {when(report.expires)}.
            </p>
            <Button variant="outline" onClick={() => print()}>
              <Printer aria-hidden /> Print or save as PDF
            </Button>
          </div>
          <ReportView {...report} />
        </>
      )}
    </main>
  );
}
