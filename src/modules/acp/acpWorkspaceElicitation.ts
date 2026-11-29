import type { AssistantElicitationForm } from "../../shared/assistantInteractionContract";
import type { CancellationSignal } from "../../utils/wait";
import {
  validateAcpElicitationResponse,
  type AcpElicitationResponse,
} from "./transport/acpElicitation";

type Owner = {
  source: "acp-chat" | "acp-skills";
  ownerKey: string;
};

type PendingForm = {
  form: AssistantElicitationForm;
  settle: (response: AcpElicitationResponse) => void;
};

const forms = new Map<string, Map<string, PendingForm>>();

function ownerKey(owner: Owner) {
  return `${owner.source}\n${owner.ownerKey}`;
}

export function getAcpWorkspaceElicitation(owner: Owner) {
  return forms.get(ownerKey(owner))?.values().next().value?.form ?? null;
}

export function createAcpWorkspaceElicitationHandler(
  owner: Owner,
  onChange: (pending: boolean) => void,
) {
  const key = ownerKey(owner);
  function publish() {
    try {
      onChange(forms.has(key));
    } catch {
      console.error("Failed to publish ACP form state");
    }
  }

  return (form: AssistantElicitationForm, signal: CancellationSignal) =>
    new Promise<AcpElicitationResponse>((resolve) => {
      if (signal.aborted) {
        resolve({ action: "cancel" });
        return;
      }
      const queue = forms.get(key) ?? new Map<string, PendingForm>();
      const wasEmpty = queue.size === 0;
      const cancel = () => settle({ action: "cancel" });
      const settle = (response: AcpElicitationResponse) => {
        const wasVisible = queue.keys().next().value === form.id;
        if (!queue.delete(form.id)) return;
        signal.removeEventListener("abort", cancel);
        if (queue.size === 0) forms.delete(key);
        resolve(response);
        if (wasVisible) publish();
      };
      queue.set(form.id, { form, settle });
      forms.set(key, queue);
      signal.addEventListener("abort", cancel, { once: true });
      if (wasEmpty) publish();
    });
}

export function resolveAcpWorkspaceElicitation(
  owner: Owner,
  elicitationId: unknown,
  outcome: unknown,
  content: unknown,
) {
  const pending = forms.get(ownerKey(owner))?.values().next().value;
  if (!pending || pending.form.id !== elicitationId) return false;
  pending.settle(
    validateAcpElicitationResponse(pending.form, outcome, content),
  );
  return true;
}
