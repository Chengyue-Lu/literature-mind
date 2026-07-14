import { invoke } from "@tauri-apps/api/core";

import type {
  ConnectionReport,
  FtsProbeResult,
  ProbeReport,
} from "../../types/zotero";

export function isTauriRuntime(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

export async function checkZoteroConnection(): Promise<ConnectionReport> {
  return invoke<ConnectionReport>("zotero_check_connection");
}

export async function runZoteroProbe(): Promise<ProbeReport> {
  return invoke<ProbeReport>("zotero_run_probe");
}

export async function runFtsProbe(): Promise<FtsProbeResult> {
  return invoke<FtsProbeResult>("run_fts5_probe");
}

export function toErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return "发生了无法识别的本地错误。";
}

