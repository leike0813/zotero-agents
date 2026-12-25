import { getStringOrFallback } from "../utils/locale";
import { isPiFailureCode } from "../shared/piFailureContract";

export function piFailureLabels(code: string, httpStatus?: number) {
  if (code === "skill_result_not_submitted") return ["NotSubmitted", "Inspect"];
  return code === "runtime_capability_missing"
    ? ["MissingClock", "Update"]
    : code === "writeback_failed"
      ? ["Writeback", "CheckWriteback"]
      : httpStatus === 401 ||
          httpStatus === 403 ||
          code.includes("credential") ||
          code.includes("auth")
        ? ["Credentials", "CheckSettings"]
        : httpStatus === 429 || code.includes("rate_limit")
          ? ["RateLimit", "RetryLater"]
          : code.includes("timeout")
            ? ["Timeout", "RetryLater"]
            : code.includes("network")
              ? ["Network", "CheckNetwork"]
              : httpStatus || code.startsWith("provider_")
                ? ["Provider", "Inspect"]
                : [isPiFailureCode(code) ? "Failed" : "Unknown", "Inspect"];
}

export function piFailureSummary(code: string, httpFailure?: string) {
  const status = Number(httpFailure?.match(/HTTP (\d{3})/)?.[1]);
  const [reason] = piFailureLabels(code, status);
  const key = reason.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
  const summary = getStringOrFallback(
    ("task-dashboard-pi-ops" + key) as never,
    reason === "NotSubmitted"
      ? "The agent ended without submitting a Skill result"
      : reason === "MissingClock"
        ? "The runtime is missing performance.now()"
        : "Built-in agent request failed",
  );
  return [summary, code, httpFailure].filter(Boolean).join(" · ");
}
