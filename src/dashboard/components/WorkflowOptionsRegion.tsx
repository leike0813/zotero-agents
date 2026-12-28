/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";

import {
  equalBySignature,
  stableRegionSignature,
} from "../../shared/regionEquality";
import { CustomSelect } from "../../shared/customSelect";
import type {
  DashboardActionHandler,
  DashboardHostActionName,
  DashboardWorkflowSettingsDescriptor,
} from "../../shared/dashboardWireContract";

// Workflow options surface of the dashboard page: the inline workflow
// settings form engine. Ported from the legacy implementation
// (addon/content/dashboard/app.js renderWorkflowOptions /
// renderWorkflowSettingsSection / renderWorkflowField). Action names and
// payload shapes are frozen protocol:
//   select-workflow-settings-workflow  { workflowId }
//   workflow-settings-draft            { workflowId,
//                                        executionOptions: { backendId, workflowParams, providerOptions, hostOptions },
//                                        changedSection, changedKey, changedOrigin }
//
// The form draft is component-local state (useRef) rebuilt from the
// descriptor whenever the descriptor's draft-bearing content changes; field
// edits mutate the draft in place and emit workflow-settings-draft actions.
// Debounced persistence lives on the host (420 ms save timer in
// Dashboard Host), which echoes applied drafts back through the
// descriptor — an echo with changed draft content resets local state and
// remounts the settings shell, matching the legacy full-form rebuild.
//
// All user-visible copy arrives pre-resolved in selection.texts. The panel
// model resolves them from host labels via labelText with these keys:
//   pageTitle                    tabWorkflowOptions
//   noConfigurableText           workflowSettingsNoConfigurable
//   workflowLabelText            workflowSettingsWorkflowLabel
//   providerLabelText            workflowSettingsProviderLabel
//   profileLabelText             workflowSettingsProfileLabel
//   blockedNoProfileText         workflowSettingsBlockedNoProfile
//   workflowParamsTitleText      workflowSettingsWorkflowParamsTitle
//   noWorkflowParamsText         workflowSettingsNoWorkflowParams
//   providerOptionsTitleText     workflowSettingsProviderOptionsTitle
//   noProviderOptionsText        workflowSettingsNoProviderOptions
//   parameterRequiredText        workflowSettingsParameterRequired (fallback "This field is required.")
//   numberInvalidText            workflowSettingsNumberInvalid
//   positiveIntegerRequiredText  workflowSettingsPositiveIntegerRequired
//   noSelectableOptionsText      workflowSettingsNoSelectableOptions (fallback "No selectable options are available.")
//
// The selection deliberately excludes view.saveState / view.saveError: the
// legacy surface never renders the save indicator, so those high-frequency
// fields must not enter this region's render key.

export type WorkflowSettingsFieldOption = {
  value: string;
  label: string;
  description?: string;
  separatorAfter?: boolean;
};

// Narrowed page-side projection of the wire's unknown
// workflowSettingsDescriptor host slot. Every field is optional because the
// page treats the host payload as untrusted, mirroring the legacy guards.
export type WorkflowSettingsSchemaEntry = {
  key: string;
  type?: string;
  title?: string;
  description?: string;
  placeholder?: string;
  enumValues?: unknown[];
  options?: Array<{
    value?: unknown;
    label?: unknown;
    description?: unknown;
  } | null>;
  allowCustom?: boolean;
  defaultValue?: unknown;
  observedValue?: string;
  allowUnset?: boolean;
  required?: boolean;
  disabled?: boolean;
  visibleIfProviderOption?: {
    key?: string;
    equals?: boolean;
  };
  diagnostics?: Array<{
    code?: string;
    message?: string;
  } | null>;
  min?: number;
  max?: number;
  integer?: boolean;
};

export type WorkflowSettingsProfileOption = {
  id?: string;
  label?: string;
};

export type WorkflowSettingsDescriptorView = {
  workflowId?: string;
  workflowLabel?: string;
  providerId?: string;
  requiresBackendProfile?: boolean;
  profiles?: WorkflowSettingsProfileOption[];
  profileEditable?: boolean;
  profileMissing?: boolean;
  selectedProfile?: string;
  workflowParams?: Record<string, unknown>;
  providerOptions?: Record<string, unknown>;
  runtimeCatalogState?: "unknown" | "loading" | "ready" | "error";
  runtimeCatalogError?: string;
  runtimeCatalogCacheState?: DashboardWorkflowSettingsDescriptor["runtimeCatalogCacheState"];
  runtimeCatalogCacheNotice?: string;
  hostOptions?: Record<string, unknown>;
  workflowSchemaEntries?: WorkflowSettingsSchemaEntry[];
  providerSchemaEntries?: WorkflowSettingsSchemaEntry[];
};

// Texts consumed by a single field row; the reusable surface for the A3
// workflow-settings-dialog, which renders the same fields outside the
// dashboard tab.
export type WorkflowFieldTexts = {
  parameterRequiredText: string;
  numberInvalidText: string;
  positiveIntegerRequiredText: string;
  noSelectableOptionsText: string;
  defaultOptionText?: string;
};

export type DashboardWorkflowOptionsTexts = WorkflowFieldTexts & {
  refreshCatalogText?: string;
  catalogLoadingText?: string;
  workflowSearchPlaceholder?: string;
  workflowSearchEmptyText?: string;
  pageTitle: string;
  noConfigurableText: string;
  workflowLabelText: string;
  providerLabelText: string;
  profileLabelText: string;
  blockedNoProfileText: string;
  workflowParamsTitleText: string;
  noWorkflowParamsText: string;
  providerOptionsTitleText: string;
  noProviderOptionsText: string;
};

export type DashboardWorkflowOptionsWorkflowTab = {
  workflowId: string;
  label: string;
  providerId?: string;
  active: boolean;
};

export type DashboardWorkflowOptionsSelection = {
  texts: DashboardWorkflowOptionsTexts;
  workflows: DashboardWorkflowOptionsWorkflowTab[];
  selectedWorkflowId: string;
  descriptor: WorkflowSettingsDescriptorView | null;
};

export type WorkflowSettingsDraft = {
  providerOptionsMode?: "replace";
  backendId: string;
  workflowParams: Record<string, unknown>;
  providerOptions: Record<string, unknown>;
  hostOptions: Record<string, unknown>;
};

export type WorkflowFieldChangeMeta = {
  changedKey: string;
  changedOrigin?: string;
};

export type WorkflowSettingsDraftChangeMeta = {
  changedSection?: string;
  changedKey?: string;
  changedOrigin?: string;
};

export type DashboardWorkflowOptionsAction = Extract<
  DashboardHostActionName,
  | "select-workflow-settings-workflow"
  | "workflow-settings-draft"
  | "workflow-settings-refresh-catalog"
>;

// The selection is already the minimal user-visible content of this region,
// so the equality input is the selection itself (memo compares it with
// equalBySignature). The panel model must keep saveState/saveError and any
// other high-frequency snapshot fields out of the projection.
export function dashboardWorkflowOptionsEqualityInput(
  selection: DashboardWorkflowOptionsSelection | null,
): DashboardWorkflowOptionsSelection | null {
  return selection;
}

// ---------------------------------------------------------------------------
// Vendor globals (loaded by the page HTML; same contracts the legacy surface
// consumes)
// ---------------------------------------------------------------------------

type WorkflowNumberFieldValidationContract = {
  valid: boolean;
  remove?: boolean;
  value?: number;
  message?: string;
};

type WorkflowNumberFieldsVendor = {
  formatLabel(entry: WorkflowSettingsSchemaEntry & { title: string }): string;
  validate(args: {
    entry: WorkflowSettingsSchemaEntry;
    rawValue: string;
  }): WorkflowNumberFieldValidationContract;
};

type DashboardVendorGlobals = {
  zoteroAgentsWorkflowNumberFields?: WorkflowNumberFieldsVendor;
};

function dashboardVendorGlobals(): DashboardVendorGlobals {
  if (typeof window === "undefined") {
    return {};
  }
  return window as unknown as DashboardVendorGlobals;
}

// ---------------------------------------------------------------------------
// Pure helpers (ported 1:1 from the legacy closures)
// ---------------------------------------------------------------------------

export function cloneWorkflowSettingsRecord(
  raw: unknown,
): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  return JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
}

export function coerceWorkflowBoolean(
  value: unknown,
  fallback?: boolean,
): boolean {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (!normalized) {
      return fallback === true;
    }
    return ["1", "true", "yes", "on"].indexOf(normalized) >= 0;
  }
  return fallback === true;
}

// Commit-time normalization by schema type: array fields store a deduped
// string array split on newlines/commas (the dialog semantics; the dashboard
// inline form shares it so both surfaces produce identical wire values).
export function normalizeWorkflowTypeValue(
  type: string | undefined,
  value: unknown,
): unknown {
  if (type === "boolean") {
    return value === true;
  }
  if (type === "array") {
    const seen = new Set<string>();
    const result: string[] = [];
    const raw = String(value == null ? "" : value);
    for (const piece of raw.split(/[\n,]/)) {
      const entry = piece.trim();
      if (!entry || seen.has(entry)) {
        continue;
      }
      seen.add(entry);
      result.push(entry);
    }
    return result;
  }
  return String(value == null ? "" : value);
}

// Provider-conditional visibility evaluates against the given value bag. The
// dashboard inline form passes the owning section's values; the settings
// dialog always passes draft.providerOptions (cross-section), matching each
// legacy surface.
export function isProviderConditionalWorkflowFieldVisible(
  entry: WorkflowSettingsSchemaEntry,
  values: Record<string, unknown>,
): boolean {
  const condition = entry && entry.visibleIfProviderOption;
  const key = String((condition && condition.key) || "").trim();
  if (!key) {
    return true;
  }
  const providerValues =
    values && typeof values === "object" && !Array.isArray(values)
      ? values
      : {};
  const expected = condition ? condition.equals === true : false;
  return coerceWorkflowBoolean(providerValues[key], false) === expected;
}

export function isPositiveIntegerWorkflowField(
  entry: WorkflowSettingsSchemaEntry,
): boolean {
  const key = String((entry && entry.key) || "")
    .trim()
    .toLowerCase();
  if (!key) {
    return false;
  }
  return key.includes("timeout");
}

export function isNonNegativeIntegerWorkflowField(
  entry: WorkflowSettingsSchemaEntry,
): boolean {
  const key = String((entry && entry.key) || "")
    .trim()
    .toLowerCase();
  return key === "interactive_reply_timeout_sec";
}

export function isWarningProviderOptionKey(key: string): boolean {
  return (
    key === "autoApproveAcpPermissions" || key === "autoApprovePiPermissions"
  );
}

// ACP ids are backend-declared: their stored value must survive the mount.
const ACP_SELECTION_OPTION_KEYS = [
  "acpModeId",
  "acpModelProvider",
  "acpModelId",
  "acpReasoningEffort",
];

export function resolveWorkflowFieldOptions(
  entry: WorkflowSettingsSchemaEntry,
): WorkflowSettingsFieldOption[] {
  const structured = Array.isArray(entry.options)
    ? entry.options
        .filter((option) => option && typeof option === "object")
        .map((option) => ({
          value: String(option!.value == null ? "" : option!.value),
          label: String(option!.label || option!.value || ""),
          description: String(option!.description || ""),
        }))
    : [];
  if (structured.length > 0) {
    return structured;
  }
  const enumValues = Array.isArray(entry.enumValues) ? entry.enumValues : [];
  return enumValues.map((value) => ({
    value: String(value),
    label: String(value),
  }));
}

export function formatWorkflowFieldLabel(
  entry: WorkflowSettingsSchemaEntry,
): string {
  const titled = { ...entry, title: entry.title || entry.key };
  const vendor = dashboardVendorGlobals().zoteroAgentsWorkflowNumberFields;
  if (vendor) {
    return vendor.formatLabel(titled);
  }
  // Degraded path for a missing vendor script: reproduce the vendor's
  // min–max suffix semantics so the label stays stable.
  const title = String(titled.title || "");
  const min =
    typeof entry.min === "number" && Number.isFinite(entry.min)
      ? entry.min
      : null;
  const max =
    typeof entry.max === "number" && Number.isFinite(entry.max)
      ? entry.max
      : null;
  return min !== null && max !== null ? `${title} (${min}–${max})` : title;
}

export type WorkflowNumberFieldValidation =
  | { ok: true; remove: true }
  | { ok: true; value: number }
  | { ok: false; message: string };

export function validateWorkflowNumberFieldValue(args: {
  entry: WorkflowSettingsSchemaEntry;
  rawValue: unknown;
  texts: WorkflowFieldTexts;
}): WorkflowNumberFieldValidation {
  const raw = String(args.rawValue == null ? "" : args.rawValue).trim();
  const vendor = dashboardVendorGlobals().zoteroAgentsWorkflowNumberFields;
  // Degraded path for a missing vendor script: only the raw-parse semantics
  // are reproduced (bounds/integer hints come from the vendor contract).
  const contract = vendor
    ? vendor.validate({ entry: args.entry, rawValue: raw })
    : raw
      ? Number.isFinite(Number(raw))
        ? { valid: true, value: Number(raw) }
        : { valid: false, message: "" }
      : { valid: true, remove: true };
  if (!contract.valid) {
    return {
      ok: false,
      message: String(contract.message || "") || args.texts.numberInvalidText,
    };
  }
  if (contract.remove === true) {
    return { ok: true, remove: true };
  }
  const parsed = Number(contract.value);
  if (isNonNegativeIntegerWorkflowField(args.entry)) {
    if (!Number.isInteger(parsed) || parsed < 0) {
      return { ok: false, message: args.texts.positiveIntegerRequiredText };
    }
  } else if (isPositiveIntegerWorkflowField(args.entry)) {
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return { ok: false, message: args.texts.positiveIntegerRequiredText };
    }
  }
  return { ok: true, value: parsed };
}

export function createWorkflowSettingsDraft(
  descriptor: WorkflowSettingsDescriptorView | null | undefined,
): WorkflowSettingsDraft {
  return {
    backendId: String((descriptor && descriptor.selectedProfile) || "").trim(),
    workflowParams: cloneWorkflowSettingsRecord(
      descriptor && descriptor.workflowParams,
    ),
    providerOptions: cloneWorkflowSettingsRecord(
      descriptor && descriptor.providerOptions,
    ),
    hostOptions: cloneWorkflowSettingsRecord(
      descriptor && descriptor.hostOptions,
    ),
  };
}

export function cloneWorkflowSettingsDraft(
  draft: WorkflowSettingsDraft,
): WorkflowSettingsDraft {
  return {
    backendId: draft.backendId,
    workflowParams: cloneWorkflowSettingsRecord(draft.workflowParams),
    providerOptions: cloneWorkflowSettingsRecord(draft.providerOptions),
    hostOptions: cloneWorkflowSettingsRecord(draft.hostOptions),
  };
}

// Draft reset key: the draft is rebuilt exactly when the descriptor content
// that feeds it changes (selected workflow, selected profile, or any of the
// three value bags — including host echoes of applied drafts and host-side
// provider-option rebases after a backend switch).
export function workflowOptionsDraftResetKey(
  selection: DashboardWorkflowOptionsSelection,
): string {
  const descriptor = selection.descriptor;
  return stableRegionSignature([
    selection.selectedWorkflowId,
    descriptor ? String(descriptor.selectedProfile || "") : "",
    descriptor ? (descriptor.workflowParams ?? null) : null,
    descriptor ? (descriptor.providerOptions ?? null) : null,
    descriptor ? (descriptor.hostOptions ?? null) : null,
  ]);
}

// ---------------------------------------------------------------------------
// Custom select wrapper: renders the shared controlled CustomSelect
// (src/shared/customSelect.tsx) with the workflow-settings chrome props.
// The select value is normalized against the options (first option when the
// raw value matches none); the normalized value is reported through
// onMountedValue once per change so the draft picks up the default without
// emitting, matching the legacy render side effect.
// ---------------------------------------------------------------------------

export type CustomSelectIslandProps = {
  options: WorkflowSettingsFieldOption[];
  value: string;
  controlClassName?: string;
  controlStyle?: string;
  ariaRequired?: boolean;
  // data-workflow-settings-control-key anchor (dialog surface focus hooks).
  controlKey?: string;
  // The dialog disables its select controls in place (legacy
  // markCustomSelectDisabled) instead of swapping in a placeholder.
  markDisabled?: boolean;
  // Forwarded to CustomSelect: an unmatched value keeps its trigger label.
  preserveUnmatchedValue?: boolean;
  // Forwarded to CustomSelect: an allowUnset field must be able to pin the
  // option it already displays (the observed default) as an explicit choice.
  notifyOnReselect?: boolean;
  onValueChange?: (value: string) => void;
  // Fired with the option-normalized value at mount and whenever it changes;
  // the legacy renderer wrote it back into the draft without emitting a
  // change, and this wrapper keeps that side effect.
  onMountedValue?: (value: string) => void;
};

export function CustomSelectIsland(props: CustomSelectIslandProps) {
  const options = Array.isArray(props.options) ? props.options : [];
  const matched = options.find(
    (option) =>
      String(option.value) === String(props.value == null ? "" : props.value),
  );
  const unmatched =
    !matched && options.length > 0 && props.preserveUnmatchedValue === true;
  const normalizedValue = unmatched
    ? String(props.value == null ? "" : props.value)
    : String((matched || options[0] || { value: "" }).value);
  const onMountedValueRef = useRef(props.onMountedValue);
  onMountedValueRef.current = props.onMountedValue;
  useLayoutEffect(() => {
    if (!unmatched && onMountedValueRef.current) {
      onMountedValueRef.current(normalizedValue);
    }
  }, [normalizedValue, unmatched]);
  return (
    <CustomSelect
      options={options}
      value={normalizedValue}
      className={props.controlClassName}
      style={props.controlStyle}
      ariaRequired={props.ariaRequired}
      preserveUnmatchedValue={unmatched}
      notifyOnReselect={props.notifyOnReselect}
      dataControlKey={props.controlKey}
      disabled={props.markDisabled}
      onChange={(value) => {
        if (props.onValueChange) {
          props.onValueChange(value);
        }
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Field row
// ---------------------------------------------------------------------------

// Markup flavor of a field row. The dashboard inline form (defaults) and the
// workflow settings dialog share one engine but render different chrome:
// class names, label element, control wrapping, disabled presentation and the
// dialog's control-key anchors all come from this object.
export type WorkflowFieldRowPresentation = {
  rowClassName?: string;
  labelClassName?: string;
  labelWarningClassName?: string;
  descriptionClassName?: string;
  controlClassName?: string;
  errorClassName?: string;
  // Class applied to custom-select field controls; defaults to controlClassName.
  // The dialog leaves its select controls unclassed.
  selectControlClassName?: string;
  // Wrap control + error node in a column container (dialog).
  wrapControl?: boolean;
  controlWrapClassName?: string;
  labelElement?: "label" | "div";
  showDescription?: boolean;
  // "placeholder" (dashboard): a disabled entry collapses to a diagnostics
  // message plus a dead input. "disable-control" (dialog): the real control
  // renders with its disabled state.
  disabledMode?: "placeholder" | "disable-control";
  // The dialog sets the required attribute on plain text inputs; the
  // dashboard inline form does not.
  plainTextRequiredAttr?: boolean;
  // The dialog renders a bare checkbox control; the dashboard wraps it in a
  // labelled line with the field title span.
  booleanBare?: boolean;
  checkboxClassName?: string;
  checkboxLineClassName?: string;
  comboClassName?: string;
  // The dialog's shared control tail adds the numeric class to combo number
  // inputs; the dashboard combo branch does not.
  comboNumericClass?: boolean;
  // When set (dialog), rows carry data-workflow-settings-field-section and
  // controls carry data-workflow-settings-control-key anchors.
  controlKeyPrefix?: string;
  // Dashboard prototype two-column aligned form row & toggle switch style.
  splitMetaColumn?: boolean;
  switchBoolean?: boolean;
};

type ResolvedFieldRowPresentation = {
  rowClassName: string;
  labelClassName: string;
  labelWarningClassName: string;
  descriptionClassName: string;
  controlClassName: string;
  errorClassName: string;
  selectControlClassName: string;
  wrapControl: boolean;
  controlWrapClassName: string;
  labelElement: "label" | "div";
  showDescription: boolean;
  disabledMode: "placeholder" | "disable-control";
  plainTextRequiredAttr: boolean;
  booleanBare: boolean;
  checkboxClassName: string;
  checkboxLineClassName: string;
  comboClassName: string;
  comboNumericClass: boolean;
  controlKeyPrefix: string;
  splitMetaColumn: boolean;
  switchBoolean: boolean;
};

function resolveFieldRowPresentation(
  presentation?: WorkflowFieldRowPresentation,
): ResolvedFieldRowPresentation {
  return {
    rowClassName: presentation?.rowClassName || "workflow-settings-field",
    labelClassName:
      presentation?.labelClassName || "workflow-settings-field-label",
    labelWarningClassName:
      presentation?.labelWarningClassName ||
      "workflow-settings-field-label-warning",
    descriptionClassName:
      presentation?.descriptionClassName || "workflow-settings-field-desc",
    controlClassName:
      presentation?.controlClassName || "workflow-settings-field-control",
    errorClassName:
      presentation?.errorClassName || "workflow-settings-field-error",
    selectControlClassName:
      presentation && presentation.selectControlClassName !== undefined
        ? presentation.selectControlClassName
        : presentation?.controlClassName || "workflow-settings-field-control",
    wrapControl: presentation?.wrapControl === true,
    controlWrapClassName:
      presentation?.controlWrapClassName || "field-input-col",
    labelElement: presentation?.labelElement === "div" ? "div" : "label",
    showDescription: presentation?.showDescription !== false,
    disabledMode:
      presentation?.disabledMode === "disable-control"
        ? "disable-control"
        : "placeholder",
    plainTextRequiredAttr: presentation?.plainTextRequiredAttr === true,
    booleanBare: presentation?.booleanBare === true,
    checkboxClassName:
      presentation?.checkboxClassName || "field-checkbox-control",
    checkboxLineClassName:
      presentation?.checkboxLineClassName || "workflow-settings-field-checkbox",
    comboClassName:
      presentation && presentation.comboClassName !== undefined
        ? presentation.comboClassName
        : "workflow-settings-field-combo",
    comboNumericClass: presentation?.comboNumericClass === true,
    controlKeyPrefix: String(presentation?.controlKeyPrefix || "").trim(),
    splitMetaColumn: presentation?.splitMetaColumn === true,
    switchBoolean: presentation?.switchBoolean === true,
  };
}

// Registers a silent commit/flush callback (dialog confirm + cache-refresh
// buttons drain pending control edits before sending their payloads). The
// registrar may return an unregister callback invoked on unmount.
export type WorkflowFieldCommitterRegistrar = (
  commit: () => boolean,
) => void | (() => void);

export type WorkflowFieldRowProps = {
  entry: WorkflowSettingsSchemaEntry;
  changedSection?: string;
  values: Record<string, unknown>;
  texts: WorkflowFieldTexts;
  // Overrides the value bag used for provider-conditional visibility. The
  // dashboard inline form evaluates against the owning section's values
  // (default); the dialog evaluates against draft.providerOptions for every
  // section.
  visibilityValues?: Record<string, unknown>;
  presentation?: WorkflowFieldRowPresentation;
  registerCommitter?: WorkflowFieldCommitterRegistrar;
  // null means "the draft mutated, re-evaluate visibility, but do not emit"
  // (successful commits whose value did not change, mirroring the legacy
  // card-level change listener that always re-applied visibility).
  onChange: (meta: WorkflowFieldChangeMeta | null) => void;
};

export function WorkflowFieldRow(props: WorkflowFieldRowProps) {
  const { entry, values, texts, onChange } = props;
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastCommittedRawRef = useRef<string | null>(null);

  const presentation = resolveFieldRowPresentation(props.presentation);
  const key = String(entry.key || "");
  const warning = isWarningProviderOptionKey(key);
  const conditional = entry.visibleIfProviderOption;
  const visible = isProviderConditionalWorkflowFieldVisible(
    entry,
    props.visibilityValues || values,
  );
  // allowUnset splits display from override: with no stored value the field
  // shows the host-observed effective default as a normal option instead of a
  // synthetic empty/"Default" entry, and mounting never writes it into the
  // draft. A choice field left with no catalogue entries has nothing to pick,
  // so it must not degrade into a free-text control.
  const currentValue = Object.prototype.hasOwnProperty.call(values, key)
    ? values[key]
    : entry.allowUnset
      ? entry.observedValue
      : entry.defaultValue;
  const optionEntries = resolveWorkflowFieldOptions(entry);
  const unavailable =
    entry.disabled === true ||
    (entry.allowUnset === true && optionEntries.length === 0);
  const disabledControl =
    unavailable && presentation.disabledMode === "disable-control";
  const isCombo = optionEntries.length > 0 && entry.allowCustom === true;
  const isPlainSelect = optionEntries.length > 0 && !isCombo;
  const initialRaw =
    entry.type === "array" && Array.isArray(currentValue)
      ? currentValue.join(", ")
      : String(currentValue == null ? "" : currentValue);
  if (lastCommittedRawRef.current === null) {
    lastCommittedRawRef.current = initialRaw;
  }
  const controlKey = presentation.controlKeyPrefix
    ? `${presentation.controlKeyPrefix}.${key}`
    : undefined;

  const commitControlValue = (emitChange: boolean): boolean => {
    if (unavailable) return true;
    const input = inputRef.current;
    if (!input) {
      return false;
    }
    const rawValue = String(input.value == null ? "" : input.value);
    let changed = false;
    if (entry.required === true && rawValue.trim().length === 0) {
      setError(texts.parameterRequiredText);
      return false;
    }
    if (entry.type === "number") {
      const validation = validateWorkflowNumberFieldValue({
        entry,
        rawValue,
        texts,
      });
      if (!validation.ok) {
        setError(validation.message);
        return false;
      }
      setError("");
      if ("remove" in validation && validation.remove) {
        changed = values[key] !== null;
        values[key] = null;
      } else if ("value" in validation) {
        changed = values[key] !== validation.value;
        values[key] = validation.value;
      }
    } else {
      setError("");
      const nextValue = normalizeWorkflowTypeValue(entry.type, rawValue);
      changed = values[key] !== nextValue;
      values[key] = nextValue;
    }
    if (emitChange && (changed || rawValue !== lastCommittedRawRef.current)) {
      onChange({ changedKey: key, changedOrigin: "text" });
    } else {
      onChange(null);
    }
    lastCommittedRawRef.current = rawValue;
    return true;
  };

  const handleInput = () => {
    const input = inputRef.current;
    if (!input) {
      return;
    }
    if (entry.type === "number") {
      // Number fields validate on commit; typing only clears a stale error.
      setError("");
      const validation = validateWorkflowNumberFieldValue({
        entry,
        rawValue: input.value,
        texts,
      });
      if (validation.ok && "value" in validation)
        values[key] = validation.value;
      else if (validation.ok && "remove" in validation) values[key] = null;
      return;
    }
    values[key] = input.value;
  };

  // preact/compat (pulled in transitively by memo) remaps the onChange prop
  // of text inputs to the input event, which would turn the commit into a
  // per-keystroke validation/emit. The legacy commit semantics need the
  // native change/blur events, so those two listeners attach imperatively on
  // the control (the legacy renderer wired them with addEventListener too).
  const commitRef = useRef(commitControlValue);
  commitRef.current = commitControlValue;
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) {
      return;
    }
    const commit = () => commitRef.current(true);
    input.addEventListener("change", commit);
    input.addEventListener("blur", commit);
    return () => {
      input.removeEventListener("change", commit);
      input.removeEventListener("blur", commit);
    };
  }, []);

  // Boolean and select controls sync the draft on every change already, so
  // their flush is a no-op; text-ish controls commit silently.
  const registerCommitter = props.registerCommitter;
  useLayoutEffect(() => {
    if (!registerCommitter) {
      return;
    }
    return registerCommitter(() => {
      if (!inputRef.current) {
        return true;
      }
      return commitRef.current(false);
    });
  }, [registerCommitter]);

  const rowProps = {
    class: presentation.rowClassName,
    "data-workflow-settings-field-section":
      presentation.controlKeyPrefix || undefined,
    "data-workflow-settings-field-key": key,
    "data-workflow-settings-visible-provider-key": conditional
      ? String(conditional.key || "")
      : undefined,
    "data-workflow-settings-visible-provider-equals": conditional
      ? conditional.equals === true
        ? "true"
        : "false"
      : undefined,
    "aria-hidden": conditional && !visible ? true : undefined,
    style: conditional && !visible ? "display:none" : undefined,
  };

  const labelClass = warning
    ? `${presentation.labelClassName} ${presentation.labelWarningClassName}`
    : presentation.labelClassName;
  const labelText =
    formatWorkflowFieldLabel(entry) + (entry.required === true ? " *" : "");
  const labelNode =
    presentation.labelElement === "div" ? (
      <div class={labelClass}>{labelText}</div>
    ) : (
      <label class={labelClass}>{labelText}</label>
    );

  if (unavailable && presentation.disabledMode === "placeholder") {
    const diagnostics = Array.isArray(entry.diagnostics)
      ? entry.diagnostics
      : [];
    const first = diagnostics.length > 0 ? diagnostics[0] : null;
    const message = first
      ? String(first.message || first.code || "")
      : texts.noSelectableOptionsText;
    return (
      <div {...rowProps}>
        {labelNode}
        <div class={presentation.descriptionClassName}>{message}</div>
        <input
          type="text"
          disabled
          value=""
          class={presentation.controlClassName}
        />
      </div>
    );
  }

  const descriptionNode =
    presentation.showDescription && entry.description ? (
      <div class={presentation.descriptionClassName}>{entry.description}</div>
    ) : null;

  const assemble = (
    control: ComponentChildren,
    errorNode: ComponentChildren,
  ) => {
    if (presentation.splitMetaColumn) {
      return (
        <div {...rowProps}>
          <div class="workflow-settings-field-meta">
            {labelNode}
            {descriptionNode}
          </div>
          <div class="workflow-settings-field-input-wrap">
            {control}
            {errorNode}
          </div>
        </div>
      );
    }
    const content = presentation.wrapControl ? (
      <div class={presentation.controlWrapClassName}>
        {control}
        {errorNode}
      </div>
    ) : (
      <>
        {control}
        {errorNode}
      </>
    );
    return (
      <div {...rowProps}>
        {labelNode}
        {descriptionNode}
        {content}
      </div>
    );
  };

  if (entry.type === "boolean") {
    const checkbox = (
      <input
        type="checkbox"
        class={
          presentation.booleanBare ? presentation.checkboxClassName : undefined
        }
        data-workflow-settings-control-key={controlKey}
        aria-required={entry.required === true ? "true" : undefined}
        checked={currentValue === true}
        disabled={disabledControl}
        onChange={(event) => {
          values[key] = event.currentTarget.checked;
          onChange({ changedKey: key });
        }}
      />
    );
    return assemble(
      presentation.booleanBare ? (
        checkbox
      ) : presentation.switchBoolean ? (
        <label class="dash-switch">
          {checkbox}
          <span class="dash-switch-track" aria-hidden="true" />
          <span class={warning ? presentation.labelWarningClassName : ""}>
            {entry.title || key}
          </span>
        </label>
      ) : (
        <label class={presentation.checkboxLineClassName}>
          {checkbox}
          <span class={warning ? presentation.labelWarningClassName : ""}>
            {entry.title || key}
          </span>
        </label>
      ),
      null,
    );
  }

  if (isPlainSelect) {
    const preservesStoredValue =
      ACP_SELECTION_OPTION_KEYS.indexOf(key) >= 0 ||
      (props.changedSection === "providerOptions" &&
        Object.prototype.hasOwnProperty.call(values, key));
    const fallbackValue = preservesStoredValue
      ? ""
      : optionEntries[0].value || "";
    const currentValueStr = String(
      currentValue == null ? fallbackValue : currentValue,
    );
    return assemble(
      <CustomSelectIsland
        options={optionEntries}
        value={currentValueStr}
        controlClassName={presentation.selectControlClassName}
        ariaRequired={entry.required === true}
        controlKey={controlKey}
        markDisabled={disabledControl}
        preserveUnmatchedValue={preservesStoredValue}
        notifyOnReselect={entry.allowUnset === true}
        onMountedValue={
          entry.allowUnset
            ? undefined
            : (value) => {
                values[key] = value;
              }
        }
        onValueChange={(value) => {
          values[key] = value;
          onChange({ changedKey: key });
        }}
      />,
      null,
    );
  }

  const errorNode = error ? (
    <div class={presentation.errorClassName}>{error}</div>
  ) : null;

  if (isCombo) {
    return assemble(
      <div
        class={presentation.comboClassName || undefined}
        style="display:flex;gap:8px;align-items:center;"
      >
        <CustomSelectIsland
          options={optionEntries}
          value={initialRaw}
          controlClassName={presentation.selectControlClassName}
          controlStyle="flex:1 1 55%;"
          controlKey={controlKey ? `${controlKey}.recommendation` : undefined}
          markDisabled={disabledControl}
          onValueChange={(value) => {
            const next = String(value == null ? "" : value);
            if (inputRef.current) {
              inputRef.current.value = next;
            }
            values[key] = next;
            onChange({ changedKey: key });
          }}
        />
        <input
          ref={inputRef}
          type="text"
          class={
            (entry.type === "number" && presentation.comboNumericClass
              ? `${presentation.controlClassName} numeric`
              : presentation.controlClassName) + (error ? " invalid" : "")
          }
          style="flex:1 1 45%;"
          data-workflow-settings-control-key={controlKey}
          defaultValue={initialRaw}
          placeholder={String(entry.placeholder || "")}
          required={entry.required === true}
          disabled={disabledControl}
          onInput={handleInput}
        />
      </div>,
      errorNode,
    );
  }

  const numberInputMode =
    entry.integer === true || isPositiveIntegerWorkflowField(entry)
      ? "numeric"
      : "decimal";
  return assemble(
    <input
      ref={inputRef}
      type="text"
      class={
        (entry.type === "number"
          ? `${presentation.controlClassName} numeric`
          : presentation.controlClassName) + (error ? " invalid" : "")
      }
      data-workflow-settings-control-key={controlKey}
      placeholder={String(entry.placeholder || "")}
      defaultValue={initialRaw}
      inputMode={entry.type === "number" ? numberInputMode : undefined}
      required={presentation.plainTextRequiredAttr && entry.required === true}
      disabled={disabledControl}
      onInput={handleInput}
    />,
    errorNode,
  );
}

// ---------------------------------------------------------------------------
// Settings section card
// ---------------------------------------------------------------------------

export type WorkflowSettingsSectionPresentation = {
  cardClassName?: string;
  titleClassName?: string;
  emptyClassName?: string;
};

export type WorkflowSettingsSectionProps = {
  title: string;
  emptyText: string;
  entries: WorkflowSettingsSchemaEntry[];
  values: Record<string, unknown>;
  texts: WorkflowFieldTexts;
  changedSection: string;
  onChange: (meta: WorkflowSettingsDraftChangeMeta) => void;
  visibilityValues?: Record<string, unknown>;
  presentation?: WorkflowSettingsSectionPresentation;
  cardExtraClassName?: string;
  fieldPresentation?: WorkflowFieldRowPresentation;
  registerCommitter?: WorkflowFieldCommitterRegistrar;
};

export function WorkflowSettingsSection(props: WorkflowSettingsSectionProps) {
  // Field edits mutate the shared draft record in place; the revision bump
  // re-renders the card so provider-conditional visibility tracks the latest
  // values immediately (the legacy card-level "change" listener re-applied
  // visibility the same way, without waiting for a host echo).
  const [, setRevision] = useState(0);
  const handleFieldChange = (meta: WorkflowFieldChangeMeta | null) => {
    setRevision((revision) => revision + 1);
    if (!meta) {
      return;
    }
    props.onChange({
      changedSection: props.changedSection,
      changedKey: typeof meta.changedKey === "string" ? meta.changedKey : "",
      changedOrigin:
        typeof meta.changedOrigin === "string" ? meta.changedOrigin : "",
    });
  };
  const entries = Array.isArray(props.entries) ? props.entries : [];
  const cardClassName =
    props.presentation?.cardClassName || "workflow-settings-card";
  const titleClassName =
    props.presentation?.titleClassName || "workflow-settings-card-title";
  const emptyClassName =
    props.presentation?.emptyClassName || "workflow-settings-empty";
  const cardClass = props.cardExtraClassName
    ? `${cardClassName} ${props.cardExtraClassName}`
    : cardClassName;
  return (
    <section class={cardClass}>
      <h3 class={titleClassName}>{props.title}</h3>
      {entries.length === 0 ? (
        <div class={emptyClassName}>{props.emptyText}</div>
      ) : (
        entries.map((entry) => (
          <WorkflowFieldRow
            key={String((entry && entry.key) || "")}
            entry={entry}
            changedSection={props.changedSection}
            values={props.values}
            visibilityValues={props.visibilityValues}
            texts={props.texts}
            presentation={props.fieldPresentation}
            registerCommitter={props.registerCommitter}
            onChange={handleFieldChange}
          />
        ))
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Region
// ---------------------------------------------------------------------------

export type DashboardWorkflowOptionsRegionProps = {
  selection: DashboardWorkflowOptionsSelection;
  onAction: DashboardActionHandler<DashboardWorkflowOptionsAction>;
};

function fixedProfileLabel(descriptor: WorkflowSettingsDescriptorView): string {
  const profiles = Array.isArray(descriptor.profiles)
    ? descriptor.profiles
    : [];
  const selected = String(descriptor.selectedProfile || "").trim();
  const fixed = profiles.find(
    (entry) => String((entry && entry.id) || "").trim() === selected,
  );
  return fixed ? String(fixed.label || "") : "-";
}

export function workflowProfileSelectOptions(
  profiles: WorkflowSettingsProfileOption[] | null | undefined,
): WorkflowSettingsFieldOption[] {
  const options: WorkflowSettingsFieldOption[] = (
    Array.isArray(profiles) ? profiles : []
  ).map((entry) => ({
    value: String((entry && entry.id) || ""),
    label: String((entry && entry.label) || ""),
  }));
  if (options.length > 1 && options[0].value.trim() === "builtin-pi") {
    options[0].separatorAfter = true;
  }
  return options;
}

export const WorkflowOptionsRegion = memo(
  function WorkflowOptionsRegion(props: DashboardWorkflowOptionsRegionProps) {
    const { selection, onAction } = props;
    const [workflowQuery, setWorkflowQuery] = useState("");
    const descriptor = selection.descriptor;
    const resetKey = workflowOptionsDraftResetKey(selection);
    const draftRef = useRef<{
      key: string;
      draft: WorkflowSettingsDraft;
    } | null>(null);
    if (!draftRef.current || draftRef.current.key !== resetKey) {
      draftRef.current = {
        key: resetKey,
        draft: createWorkflowSettingsDraft(descriptor),
      };
    }
    const draft = draftRef.current.draft;

    const emitDraft = (meta: WorkflowSettingsDraftChangeMeta) => {
      onAction("workflow-settings-draft", {
        workflowId: selection.selectedWorkflowId,
        executionOptions: cloneWorkflowSettingsDraft(draft),
        changedSection:
          typeof meta.changedSection === "string" ? meta.changedSection : "",
        changedKey: typeof meta.changedKey === "string" ? meta.changedKey : "",
        changedOrigin:
          typeof meta.changedOrigin === "string" ? meta.changedOrigin : "",
      });
    };

    const needle = workflowQuery.trim().toLowerCase();
    const visibleWorkflows = needle
      ? selection.workflows.filter(
          (workflow) =>
            workflow.label.toLowerCase().includes(needle) ||
            workflow.workflowId.toLowerCase().includes(needle),
        )
      : selection.workflows;
    const searchPlaceholder =
      selection.texts.workflowSearchPlaceholder || "Search workflows...";
    const searchEmptyText =
      selection.texts.workflowSearchEmptyText || "No matching workflows.";

    const dashboardFieldPresentation: WorkflowFieldRowPresentation = {
      splitMetaColumn: true,
      switchBoolean: true,
    };

    return (
      <div
        class="dashboard-workflow-options"
        data-region-content="dashboard-workflow-options"
      >
        <header class="dash-view-header">
          <div class="dash-view-title-group">
            <h2 class="page-title">{selection.texts.pageTitle}</h2>
            {selection.workflows.length > 0 ? (
              <span class="count-pill">
                {String(selection.workflows.length)}
              </span>
            ) : null}
          </div>
          {descriptor && descriptor.providerId === "acp" ? (
            <div class="dash-view-actions">
              <button
                type="button"
                class={`btn sm${descriptor.runtimeCatalogState === "loading" ? " is-busy" : ""}`}
                disabled={descriptor.runtimeCatalogState === "loading"}
                aria-busy={
                  descriptor.runtimeCatalogState === "loading"
                    ? "true"
                    : "false"
                }
                onClick={() =>
                  onAction("workflow-settings-refresh-catalog", {
                    workflowId: selection.selectedWorkflowId,
                  })
                }
              >
                <span
                  class="zs-icon zs-icon-sm zs-icon-refresh"
                  aria-hidden="true"
                />
                <span>{selection.texts.refreshCatalogText || "Refresh"}</span>
              </button>
            </div>
          ) : null}
        </header>
        {selection.workflows.length === 0 ? (
          <div class="zs-scroll-region dash-panel-scroll">
            <div class="empty dash-empty-state">
              {selection.texts.noConfigurableText}
            </div>
          </div>
        ) : (
          <div class="workflow-options-split">
            <aside class="workflow-options-rail">
              <div class="workflow-options-rail-head">
                <input
                  type="search"
                  class="workflow-options-search"
                  data-role="workflow-options-search"
                  value={workflowQuery}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  onInput={(event) =>
                    setWorkflowQuery(
                      (event.currentTarget as HTMLInputElement).value,
                    )
                  }
                />
              </div>
              <div class="workflow-subtabs">
                {visibleWorkflows.length === 0 ? (
                  <div class="empty">{searchEmptyText}</div>
                ) : (
                  visibleWorkflows.map((workflow) => (
                    <button
                      type="button"
                      key={workflow.workflowId}
                      title={workflow.label}
                      class={
                        workflow.active
                          ? "workflow-subtab-btn active"
                          : "workflow-subtab-btn"
                      }
                      aria-current={workflow.active ? "true" : undefined}
                      onClick={() =>
                        onAction("select-workflow-settings-workflow", {
                          workflowId: workflow.workflowId,
                        })
                      }
                    >
                      <span class="workflow-subtab-top">
                        <span class="workflow-subtab-name">
                          {workflow.label}
                        </span>
                        {workflow.providerId ? (
                          <span class="dash-badge mono">
                            {workflow.providerId}
                          </span>
                        ) : null}
                      </span>
                      <span class="workflow-subtab-id mono">
                        {workflow.workflowId}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </aside>
            {descriptor ? (
              <div class="workflow-options-detail zs-fill-col">
                <div class="workflow-settings-shell" key={resetKey}>
                  <div class="workflow-settings-banner">
                    <div class="workflow-settings-banner-left">
                      <strong class="workflow-settings-banner-title">
                        {descriptor.workflowLabel ||
                          selection.selectedWorkflowId}
                      </strong>
                      <div class="workflow-settings-meta">
                        <span class="dash-badge mono">
                          {`${selection.texts.providerLabelText}: ${descriptor.providerId || ""}`}
                        </span>
                      </div>
                      {descriptor.requiresBackendProfile === true ? (
                        <div class="workflow-settings-banner-profile">
                          <div class="workflow-settings-banner-profile-label">
                            {selection.texts.profileLabelText}
                          </div>
                          {descriptor.profileEditable === true ? (
                            <CustomSelectIsland
                              options={workflowProfileSelectOptions(
                                descriptor.profiles,
                              )}
                              value={draft.backendId}
                              controlClassName="workflow-settings-banner-profile-select"
                              onValueChange={(value) => {
                                draft.backendId = String(value || "").trim();
                                emitDraft({
                                  changedSection: "backend",
                                  changedKey: "backendId",
                                });
                              }}
                            />
                          ) : descriptor.profileMissing === true ? (
                            <div class="workflow-settings-error">
                              {selection.texts.blockedNoProfileText}
                            </div>
                          ) : (
                            <div class="workflow-settings-empty">
                              {fixedProfileLabel(descriptor)}
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  {descriptor.runtimeCatalogState === "loading" ||
                  descriptor.runtimeCatalogCacheNotice ||
                  descriptor.runtimeCatalogError ? (
                    <div class="workflow-settings-status-strip">
                      {descriptor.runtimeCatalogState === "loading" ? (
                        <div role="status">
                          {selection.texts.catalogLoadingText}
                        </div>
                      ) : null}
                      {descriptor.runtimeCatalogCacheNotice ? (
                        <div
                          class="workflow-settings-cache-notice"
                          data-cache-state={descriptor.runtimeCatalogCacheState}
                          role={
                            descriptor.runtimeCatalogCacheState === "missing"
                              ? "alert"
                              : "status"
                          }
                        >
                          {descriptor.runtimeCatalogCacheNotice}
                        </div>
                      ) : null}
                      {descriptor.runtimeCatalogError ? (
                        <div class="workflow-settings-error" role="alert">
                          {descriptor.runtimeCatalogError}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  <div class="zs-scroll-region dash-panel-scroll">
                    <div class="workflow-settings-sections-grid">
                      <WorkflowSettingsSection
                        title={selection.texts.workflowParamsTitleText}
                        emptyText={selection.texts.noWorkflowParamsText}
                        entries={
                          Array.isArray(descriptor.workflowSchemaEntries)
                            ? descriptor.workflowSchemaEntries
                            : []
                        }
                        values={draft.workflowParams}
                        texts={selection.texts}
                        changedSection="workflowParams"
                        fieldPresentation={dashboardFieldPresentation}
                        onChange={emitDraft}
                      />
                      <WorkflowSettingsSection
                        title={selection.texts.providerOptionsTitleText}
                        emptyText={selection.texts.noProviderOptionsText}
                        entries={
                          Array.isArray(descriptor.providerSchemaEntries)
                            ? descriptor.providerSchemaEntries
                            : []
                        }
                        values={draft.providerOptions}
                        texts={selection.texts}
                        changedSection="providerOptions"
                        fieldPresentation={dashboardFieldPresentation}
                        onChange={emitDraft}
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    );
  },
  (prev, next) =>
    prev.onAction === next.onAction &&
    equalBySignature(prev.selection, next.selection),
);
