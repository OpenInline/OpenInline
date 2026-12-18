import { cacheLimits } from "./economy";
import type { Settings } from "./settings";

export const steps = [
  "Performance and responsiveness",
  "Go context",
  "Languages and models",
  "Insights and appearance",
];

interface Option {
  label: string;
  detail: string;
  step: number;
  recommended?: boolean;
  requires?: "completionCache" | "definitions" | "additionalLanguages";
}

// Only these switches and model selections can be changed by Guided Setup.
// In particular, it cannot grant remote access or change the destination.
export function setupOptions(cfg: Settings, remote: boolean) {
  return {
    enabled: {
      step: 0,
      label: "Autocomplete",
      detail: "Turn off to pause suggestions and warm-up for all languages.",
    },
    completionCache: {
      step: 0,
      label: "Completion Cache",
      get detail() {
        const { count, lifetime } = cacheLimits(cfg.economyMode);
        const duration =
          lifetime < 60_000 ? lifetime / 1000 + " seconds" : lifetime / 60_000 + " minutes";
        return (
          "Keep up to " + count + " suggestions and nearby text in memory for " + duration + "."
        );
      },
    },
    resumePartialCompletions: {
      step: 0,
      label: "Resume Partial Completions",
      detail: "Restore the remainder when you return to the same spot in this editor.",
      recommended: true,
      requires: "completionCache",
    },
    crossEditorCache: {
      step: 0,
      label: "Cross Editor Cache",
      detail: "Keep finished suggestions across tab switches until their cache entries expire.",
      recommended: true,
      requires: "completionCache",
    },
    streamHandoff: {
      step: 0,
      label: "Stream Handoff",
      detail: "Wait up to 8 ms for a matching suggestion as you type ahead.",
      requires: "completionCache",
    },
    pauseOnBattery: {
      step: 0,
      label: "Pause on Battery",
      detail: "Pause on battery or unknown power on the extension host.",
    },
    warmUpModel: {
      step: 0,
      label: "Warm Up Model",
      detail: "Send a one-token request to load the model. Charges may apply.",
    },
    definitions: {
      step: 1,
      label: "Definitions",
      detail: remote
        ? "Send up to two other Go files to the remote server, excerpts or whole."
        : "Include up to two other Go files. Small files may be sent whole.",
      recommended: !remote,
    },
    goRelatedTypes: {
      step: 1,
      label: "Go Related Types",
      detail: "Add signatures and a related type. May increase latency.",
      recommended: !remote,
      requires: "definitions",
    },
    markdown: {
      step: 2,
      label: "Markdown",
      detail: "Send nearby text and unsaved edits. Exclude sensitive notes first.",
    },
    additionalLanguages: {
      step: 2,
      label: "Additional Languages",
      detail:
        "Send text from JS, TS, JSX, TSX, Python, Java" +
        (cfg.genericLanguages.length ? ", Rust and Generic Languages." : " and Rust."),
    },
    additionalDefinitions: {
      step: 2,
      label: "Additional Language Definitions",
      detail: remote
        ? "Send declarations from up to two other workspace files to the remote server."
        : "Use a language provider to include declarations from up to two other workspace files.",
      requires: "additionalLanguages",
    },
    metrics: {
      step: 3,
      label: "Performance Dashboard",
      detail: "Keep stats and recent activity in memory without prompts. Turn off to clear.",
    },
    showModelInStatusBar: {
      step: 3,
      label: "Show Model in Status Bar",
      detail: "Display the active model ID beside OpenInline.",
    },
  } satisfies Partial<Record<keyof Settings, Option>>;
}

export type Switch = keyof ReturnType<typeof setupOptions>;
export type Options = Record<Switch, Option>;
