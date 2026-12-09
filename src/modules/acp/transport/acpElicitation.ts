import {
  ASSISTANT_ELICITATION_FORMATS,
  validateAssistantElicitationFormat,
  type AssistantElicitationForm,
  type AssistantElicitationValue,
} from "../../../shared/assistantInteractionContract";
import { RequestError } from "../../acpProtocol";

export type AcpElicitationResponse =
  | { action: "accept"; content: Record<string, AssistantElicitationValue> }
  | { action: "decline" | "cancel" };

type Field = AssistantElicitationForm["fields"][number];

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function optionalText(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function choices(schema: Record<string, unknown>) {
  const variants = schema.oneOf ?? schema.anyOf;
  if (variants !== undefined) {
    if (!Array.isArray(variants)) throw RequestError.invalidParams();
    return variants.map((variant: unknown) => {
      const option = record(variant);
      const value = optionalText(option?.const);
      if (value === undefined) throw RequestError.invalidParams();
      return { value, label: optionalText(option?.title) ?? value };
    });
  }
  if (schema.enum === undefined) return undefined;
  if (!Array.isArray(schema.enum)) throw RequestError.invalidParams();
  return schema.enum.map((value: unknown) => {
    if (typeof value !== "string") throw RequestError.invalidParams();
    return { value, label: value };
  });
}

function finiteBound(value: unknown, count = false) {
  if (value == null) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    (count && (!Number.isSafeInteger(value) || value < 0))
  ) {
    throw RequestError.invalidParams();
  }
  return value;
}

function inRange(value: number, minimum?: number, maximum?: number) {
  return (
    (minimum === undefined || value >= minimum) &&
    (maximum === undefined || value <= maximum)
  );
}

function validFieldValue(
  field: Field,
  value: unknown,
): value is AssistantElicitationValue {
  switch (field.type) {
    case "string": {
      if (typeof value !== "string") return false;
      return (
        inRange(Array.from(value).length, field.minLength, field.maxLength) &&
        (!field.options ||
          field.options.some((option) => option.value === value)) &&
        validateAssistantElicitationFormat(field.format, value)
      );
    }
    case "number":
    case "integer":
      return (
        typeof value === "number" &&
        Number.isFinite(value) &&
        (field.type !== "integer" || Number.isSafeInteger(value)) &&
        inRange(value, field.minimum, field.maximum)
      );
    case "boolean":
      return typeof value === "boolean";
    case "array":
      return (
        Array.isArray(value) &&
        inRange(value.length, field.minItems, field.maxItems) &&
        new Set(value).size === value.length &&
        value.every((item) =>
          field.options?.some((option) => option.value === item),
        )
      );
  }
}

function formField(id: string, value: unknown, required: boolean): Field {
  const schema = record(value);
  const type = schema?.type;
  if (
    !schema ||
    (type !== "string" &&
      type !== "number" &&
      type !== "integer" &&
      type !== "boolean" &&
      type !== "array")
  ) {
    throw RequestError.invalidParams();
  }
  const field: Field = {
    id,
    title: optionalText(schema.title) ?? id,
    description: optionalText(schema.description),
    required,
    type,
  };
  if (type === "string") {
    field.options = choices(schema);
    field.minLength = finiteBound(schema.minLength, true);
    field.maxLength = finiteBound(schema.maxLength, true);
    const format = optionalText(schema.format);
    field.format = ASSISTANT_ELICITATION_FORMATS.find(
      (entry) => entry === format,
    );
    // Agent-supplied patterns can block the UI thread during validation.
  } else if (type === "number" || type === "integer") {
    field.minimum = finiteBound(schema.minimum);
    field.maximum = finiteBound(schema.maximum);
  } else if (type === "array") {
    const items = record(schema.items);
    field.options = items && choices(items);
    if (!field.options) throw RequestError.invalidParams();
    field.minItems = finiteBound(schema.minItems, true);
    field.maxItems = finiteBound(schema.maxItems, true);
  }
  if (
    field.options &&
    (!field.options.length ||
      new Set(field.options.map((option) => option.value)).size !==
        field.options.length)
  ) {
    throw RequestError.invalidParams();
  }
  if (validFieldValue(field, schema.default))
    field.defaultValue = schema.default;
  return field;
}

export function projectAcpElicitationForm(
  params: unknown,
  id: string,
  agent: string,
  ownsSession: (sessionId: string) => boolean,
): AssistantElicitationForm {
  const request = record(params);
  const schema = record(request?.requestedSchema);
  const properties =
    schema?.properties === undefined ? {} : record(schema.properties);
  const required = schema?.required ?? [];
  const sessionId = optionalText(request?.sessionId);
  const requestId = request?.requestId;
  const validScope = sessionId
    ? requestId === undefined && ownsSession(sessionId)
    : request?.sessionId === undefined &&
      (typeof requestId === "string" || typeof requestId === "number");
  if (
    request?.mode !== "form" ||
    typeof request.message !== "string" ||
    !validScope ||
    !schema ||
    (schema.type !== undefined && schema.type !== "object") ||
    !properties ||
    !Array.isArray(required) ||
    required.some(
      (key: unknown) =>
        typeof key !== "string" || !Object.hasOwn(properties, key),
    )
  ) {
    throw RequestError.invalidParams();
  }
  const requiredFields = new Set<unknown>(required);
  return {
    id,
    agent,
    message: request.message,
    title: optionalText(schema.title),
    description: optionalText(schema.description),
    fields: Object.entries(properties).map(([key, value]) =>
      formField(key, value, requiredFields.has(key)),
    ),
  };
}

export function validateAcpElicitationResponse(
  form: AssistantElicitationForm,
  action: unknown,
  content: unknown,
): AcpElicitationResponse {
  if (action === "cancel" || action === "decline") return { action };
  const values = record(content);
  if (action !== "accept" || !values) throw RequestError.invalidParams();
  const accepted: Array<[string, AssistantElicitationValue]> = [];
  for (const field of form.fields) {
    if (!Object.hasOwn(values, field.id) && !field.required) continue;
    const value = values[field.id];
    if (!Object.hasOwn(values, field.id) || !validFieldValue(field, value)) {
      throw RequestError.invalidParams();
    }
    accepted.push([field.id, value]);
  }
  if (accepted.length !== Object.keys(values).length) {
    throw RequestError.invalidParams();
  }
  return { action, content: Object.fromEntries(accepted) };
}
