/** @jsxRuntime automatic */
/** @jsxImportSource preact */
import { memo } from "preact/compat";
import { useState } from "preact/hooks";
import {
  validateAssistantElicitationFormat,
  type AssistantElicitationForm,
  type AssistantElicitationValue,
} from "../../shared/assistantInteractionContract";
import type { PanelActionHandler } from "./ActionControls";
import type { LabelOfFn } from "./HintRegion";
import { equalBySignature } from "./regionEquality";

type Field = AssistantElicitationForm["fields"][number];
type Control = HTMLInputElement | HTMLSelectElement;
type Outcome = "accept" | "decline" | "cancel";

function controlName(index: number) {
  return `acp-field-${index}`;
}

export function resolveElicitation(
  onAction: PanelActionHandler,
  id: string,
  outcome: Outcome,
  content: Record<string, AssistantElicitationValue> = {},
) {
  onAction("resolve-elicitation", { elicitationId: id, outcome, content });
}

function offersEmptyValue(field: Field) {
  return (
    !field.required &&
    ((field.type === "array" && !field.minItems) ||
      (field.type === "string" &&
        !field.options &&
        !field.format &&
        !field.minLength))
  );
}

function validate(
  field: Field,
  control: Control,
  present: boolean,
  labelOf: LabelOfFn,
): [value: AssistantElicitationValue | undefined, error?: string] {
  const raw = control.value;
  if (control.validity.badInput || control.validity.typeMismatch) {
    return [
      undefined,
      labelOf("elicitation.invalidValue", "Enter a valid value."),
    ];
  }
  const missing = labelOf(
    "elicitation.required",
    "Provide a value for this field.",
  );
  if (field.type === "boolean") {
    return field.required
      ? [(control as HTMLInputElement).checked]
      : [raw === "" ? undefined : raw === "true"];
  }
  if (field.type === "array") {
    const values = Array.from(
      (control as HTMLSelectElement).options,
      (option) => option as HTMLOptionElement,
    )
      .filter((option) => option.selected)
      .map((option) => option.value);
    if (!present && values.length === 0) {
      return [undefined, field.required ? missing : undefined];
    }
    if (field.minItems !== undefined && values.length < field.minItems) {
      return [
        undefined,
        labelOf(
          "elicitation.minItems",
          "Select at least {count} options.",
        ).replace("{count}", String(field.minItems)),
      ];
    }
    if (field.maxItems !== undefined && values.length > field.maxItems) {
      return [
        undefined,
        labelOf(
          "elicitation.maxItems",
          "Select at most {count} options.",
        ).replace("{count}", String(field.maxItems)),
      ];
    }
    return [values];
  }
  if (field.type === "integer" || field.type === "number") {
    if (!raw) return [undefined, field.required ? missing : undefined];
    const number = Number(raw);
    if (
      !Number.isFinite(number) ||
      (field.type === "integer" && !Number.isSafeInteger(number)) ||
      control.validity.rangeUnderflow ||
      control.validity.rangeOverflow
    ) {
      return [
        undefined,
        labelOf("elicitation.invalidValue", "Enter a valid value."),
      ];
    }
    return [number];
  }
  const value = field.options ? field.options[Number(raw) - 1]?.value : raw;
  if (value === undefined || (!field.options && !value && !present)) {
    return [undefined, field.required ? missing : undefined];
  }
  const length = Array.from(value).length;
  if (
    (field.minLength !== undefined && length < field.minLength) ||
    (field.maxLength !== undefined && length > field.maxLength) ||
    !validateAssistantElicitationFormat(field.format, value)
  ) {
    return [
      undefined,
      labelOf("elicitation.invalidValue", "Enter a valid value."),
    ];
  }
  return [value];
}

function inputType(field: Field) {
  if (field.type === "number" || field.type === "integer") return "number";
  if (field.format === "email" || field.format === "date") return field.format;
  return "text";
}

export const ElicitationForm = memo(
  function ElicitationForm(props: {
    form: AssistantElicitationForm;
    pending: boolean;
    failed: boolean;
    onAction: PanelActionHandler;
    labelOf: LabelOfFn;
  }) {
    const { form, pending, failed, onAction, labelOf } = props;
    const [errors, setErrors] = useState<Record<string, string>>({});
    return (
      <form
        class="assistant-panel-elicitation"
        noValidate
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          const element = event.currentTarget;
          const values: Array<[string, AssistantElicitationValue]> = [];
          const errors: Array<[string, string]> = [];
          let firstInvalid: Control | undefined;
          form.fields.forEach((field, index) => {
            const name = controlName(index);
            const control = element.elements.namedItem(name) as Control;
            const includeEmpty = element.elements.namedItem(
              name + "-empty",
            ) as HTMLInputElement | null;
            const emptyRequiredValue =
              field.required &&
              (field.minItems === 0 ||
                field.minLength === 0 ||
                field.defaultValue === "" ||
                (Array.isArray(field.defaultValue) &&
                  field.defaultValue.length === 0));
            const [value, error] = validate(
              field,
              control,
              includeEmpty?.checked === true || emptyRequiredValue,
              labelOf,
            );
            if (error) {
              errors.push([name, error]);
              firstInvalid ??= control;
            } else if (value !== undefined) {
              values.push([field.id, value]);
            }
          });
          setErrors(Object.fromEntries(errors));
          if (firstInvalid) {
            firstInvalid.focus();
            return;
          }
          resolveElicitation(
            onAction,
            form.id,
            "accept",
            Object.fromEntries(values),
          );
        }}
      >
        <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {form.message}
        </div>
        {form.description ? <p>{form.description}</p> : null}
        <fieldset
          disabled={pending}
          style={{
            display: "grid",
            gap: "8px",
            minWidth: 0,
            border: 0,
            margin: "8px 0",
            padding: 0,
          }}
        >
          {form.fields.map((field, index) => {
            const name = controlName(index);
            const attributes = {
              name,
              "aria-required": field.required,
              "aria-invalid": errors[name] ? true : undefined,
              "aria-describedby":
                [
                  field.description ? name + "-description" : "",
                  errors[name] ? name + "-error" : "",
                ]
                  .filter(Boolean)
                  .join(" ") || undefined,
            };
            return (
              <div
                key={field.id}
                style={{ display: "grid", gap: "4px", minWidth: 0 }}
              >
                <label style={{ display: "grid", gap: "4px", minWidth: 0 }}>
                  <span>
                    {field.title}
                    {field.required ? " *" : ""}
                  </span>
                  {field.type === "boolean" && field.required ? (
                    <input
                      {...attributes}
                      type="checkbox"
                      defaultChecked={field.defaultValue === true}
                    />
                  ) : field.type === "boolean" ? (
                    <select {...attributes}>
                      <option
                        value=""
                        selected={field.defaultValue === undefined}
                      >
                        {labelOf("elicitation.unset", "Not provided")}
                      </option>
                      <option
                        value="true"
                        selected={field.defaultValue === true}
                      >
                        {labelOf("elicitation.yes", "Yes")}
                      </option>
                      <option
                        value="false"
                        selected={field.defaultValue === false}
                      >
                        {labelOf("elicitation.no", "No")}
                      </option>
                    </select>
                  ) : field.type === "array" ? (
                    <select {...attributes} multiple>
                      {field.options?.map((option) => (
                        <option
                          key={option.value}
                          value={option.value}
                          selected={
                            Array.isArray(field.defaultValue) &&
                            field.defaultValue.includes(option.value)
                          }
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : field.options ? (
                    <select {...attributes}>
                      <option
                        value=""
                        selected={field.defaultValue === undefined}
                      >
                        {labelOf("elicitation.unset", "Not provided")}
                      </option>
                      {field.options.map((option, optionIndex) => (
                        <option
                          key={option.value}
                          value={String(optionIndex + 1)}
                          selected={field.defaultValue === option.value}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      {...attributes}
                      type={inputType(field)}
                      defaultValue={String(field.defaultValue ?? "")}
                      min={field.minimum}
                      max={field.maximum}
                      step="any"
                    />
                  )}
                  {field.description ? (
                    <small id={name + "-description"}>
                      {field.description}
                    </small>
                  ) : null}
                  {errors[name] ? (
                    <small role="alert" id={name + "-error"}>
                      {errors[name]}
                    </small>
                  ) : null}
                </label>
                {offersEmptyValue(field) ? (
                  <label>
                    <input
                      name={name + "-empty"}
                      type="checkbox"
                      defaultChecked={
                        field.defaultValue === "" ||
                        (Array.isArray(field.defaultValue) &&
                          field.defaultValue.length === 0)
                      }
                    />{" "}
                    {labelOf("elicitation.includeEmpty", "Include if empty")}
                  </label>
                ) : null}
              </div>
            );
          })}
        </fieldset>
        {failed ? (
          <div role="alert">
            {labelOf(
              "elicitation.failed",
              "Could not send the form response. Try again.",
            )}
          </div>
        ) : null}
        <div class="assistant-panel-hint-options">
          <button type="submit" class="asst-button-compact" disabled={pending}>
            {labelOf("elicitation.accept", "Submit")}
          </button>
          <button
            type="button"
            class="asst-button-compact"
            disabled={pending}
            onClick={() => resolveElicitation(onAction, form.id, "decline")}
          >
            {labelOf("elicitation.decline", "Decline")}
          </button>
          <button
            type="button"
            class="asst-button-compact"
            disabled={pending}
            onClick={() => resolveElicitation(onAction, form.id, "cancel")}
          >
            {labelOf("elicitation.cancel", "Cancel")}
          </button>
        </div>
      </form>
    );
  },
  (previous, next) =>
    previous.pending === next.pending &&
    previous.failed === next.failed &&
    equalBySignature(previous.form, next.form),
);
