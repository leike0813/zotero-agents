// Shared clipboard helper for sidebar regions (Transcript & Details Drawer).
// Prefers window.navigator.clipboard (sandbox/jsdom friendly) and falls back
// to document.execCommand("copy") for older Gecko contexts.

export function copyTextToClipboard(text: string): Promise<void> {
  const value = String(text || "");
  const nav =
    (typeof window !== "undefined" && window.navigator) ||
    (typeof navigator !== "undefined" ? navigator : null);
  if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
    return nav.clipboard.writeText(value);
  }
  return new Promise<void>((resolve, reject) => {
    if (
      typeof document === "undefined" ||
      !document.body ||
      typeof document.execCommand !== "function"
    ) {
      reject(new Error("Clipboard API unavailable"));
      return;
    }
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    textarea.style.top = "0";
    document.body.appendChild(textarea);
    textarea.select();
    try {
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      if (copied) resolve();
      else reject(new Error("Copy command rejected"));
    } catch (error) {
      document.body.removeChild(textarea);
      reject(error);
    }
  });
}
