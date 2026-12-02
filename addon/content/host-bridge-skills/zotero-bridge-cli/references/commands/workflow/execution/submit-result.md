# `zotero-bridge workflow execution submit-result`

Submit a result to the Host for durable custody

## Usage

```console
zotero-bridge workflow execution submit-result [--endpoint <ENDPOINT>] [--operation-id <ID>] [--profile <PATH>] [--schema] EXECUTION_REF <EXECUTION_REF> --result <RESULT>
```

The global options may appear before or after the leaf command. Use `--schema` to inspect raw structured-input schemas without loading a profile or connecting to Zotero.

## Global parameters

| Token | Id | Kind | Required | Conditional requirement | Values / arity | Repeatable | Environment | Conflicts | Help |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| --endpoint | endpoint | option | no | — | ENDPOINT | no | ZOTERO_BRIDGE_ENDPOINT | — | Zotero Bridge service endpoint base URL. If omitted, the CLI reads ZOTERO_BRIDGE_ENDPOINT or a profile file. The CLI does not guess random bridge ports. |
| --operation-id | operation_id | option | no | — | ID | no | ZOTERO_BRIDGE_OPERATION_ID | — | Opaque idempotency id for a state-changing Zotero request |
| --profile | profile | option | no | — | PATH | no | ZOTERO_BRIDGE_PROFILE | — | Path to a Zotero Bridge connection-profile JSON file. If omitted, the CLI tries the Zotero Agents well-known profile. ACP run profiles usually reference tokenEnv; the local well-known profile may contain a bearer token protected by user-level file permissions. |
| --schema | schema | option | no | — | SCHEMA; values: true, false | no | — | — | Print the versioned raw JSON Schemas and governed examples for one canonical leaf command. Schema mode is offline and does not load a profile, read Zotero Bridge configuration, or connect to Zotero. |

## Local options and positionals

| Token | Id | Kind | Required | Conditional requirement | Values / arity | Repeatable | Environment | Conflicts | Help |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EXECUTION_REF | execution_ref | positional | yes | — | EXECUTION_REF | no | — | — | execution_ref |
| --result | result | option | yes | — | RESULT | no | — | — | Business JSON or a managed file reference, inline, @file or stdin (-) |

## Invocation schema

```json
{
  "additionalProperties": false,
  "properties": {
    "execution_ref": {
      "position": 1,
      "type": "string"
    },
    "result": {
      "description": "Business JSON or a managed file reference, inline, @file or stdin (-)",
      "type": "string"
    }
  },
  "required": [
    "execution_ref",
    "result"
  ],
  "type": "object"
}
```

## Structured input schemas

### `--result` (result)

Required: `true`.

```json
{
}
```

## Composed payload schema

```json
{
  "additionalProperties": false,
  "properties": {
    "executionRef": {
      "minLength": 1,
      "type": "string"
    },
    "result": {}
  },
  "required": [
    "executionRef",
    "result"
  ],
  "type": "object"
}
```

## Payload composition

This command has no separate field-mapping program. Its binding mode is executable directly: passthrough uses the sole structured source, while `none` and `raw` retain their declared closed behavior.

`composition`: `null`.

## Result schema

```json
{
  "additionalProperties": false,
  "properties": {
    "receipt": {
      "additionalProperties": false,
      "properties": {
        "diagnostic": {
          "type": "string"
        },
        "evidence": {
          "type": "object"
        },
        "executionRef": {
          "minLength": 1,
          "type": "string"
        },
        "nextAction": {
          "enum": [
            "wait",
            "revise",
            "complete",
            "stop",
            "needs_user"
          ]
        },
        "status": {
          "enum": [
            "accepted",
            "applying",
            "succeeded",
            "failed",
            "canceled",
            "outcome_unknown",
            "repair_required"
          ]
        },
        "submissionId": {
          "minLength": 1,
          "type": "string"
        },
        "supersedes": {
          "minLength": 1,
          "type": "string"
        }
      },
      "required": [
        "executionRef",
        "submissionId",
        "status",
        "nextAction"
      ],
      "type": "object"
    }
  },
  "required": [
    "receipt"
  ],
  "type": "object"
}
```

## Examples

### result: shape-only

Submit an uploaded result bundle.

```console
zotero-bridge workflow execution submit-result --result '{"fileId":"UPLOAD_ID","kind":"managed_file"}'
```

Prerequisites:

- Replace UPLOAD_ID with the verified file receipt from this execution.

## Complete command descriptor

This closed descriptor is the machine-readable command contract returned by `surface describe`; it is included here so the card remains independently auditable without loading another command reference.

```json
{
  "approvalContract": {
    "kind": "conditional",
    "scope": "The Host checks the active connection and assigned execution on each request.",
    "timing": "apply-back"
  },
  "arguments": [
    {
      "aliases": [],
      "conflictsWith": [],
      "defaultValues": [],
      "global": false,
      "help": "execution_ref",
      "id": "execution_ref",
      "kind": "positional",
      "position": 1,
      "possibleValues": [],
      "repeatable": false,
      "required": true,
      "takesValue": true,
      "token": "EXECUTION_REF",
      "valueNames": [
        "EXECUTION_REF"
      ]
    },
    {
      "aliases": [],
      "conflictsWith": [],
      "defaultValues": [],
      "global": false,
      "help": "Business JSON or a managed file reference, inline, @file or stdin (-)",
      "id": "result",
      "kind": "option",
      "possibleValues": [],
      "repeatable": false,
      "required": true,
      "takesValue": true,
      "token": "--result",
      "valueNames": [
        "RESULT"
      ]
    }
  ],
  "argv": [
    "workflow",
    "execution",
    "submit-result"
  ],
  "argvBindings": [
    {
      "kind": "positional",
      "position": 1,
      "property": "execution_ref",
      "required": true,
      "takesValue": true,
      "token": "EXECUTION_REF",
      "valueNames": [
        "EXECUTION_REF"
      ]
    },
    {
      "kind": "option",
      "property": "result",
      "required": true,
      "takesValue": true,
      "token": "--result",
      "valueNames": [
        "RESULT"
      ]
    }
  ],
  "binding": "object",
  "category": "write",
  "command": "workflow execution submit-result",
  "composition": null,
  "danger": "review",
  "effects": [
    {
      "description": "Takes custody of the result and invokes the assigned workflow apply hook when authorized.",
      "kind": "workflow-control",
      "stateChanged": true
    }
  ],
  "handleTransitions": [
    {
      "condition": "Selects the original assigned attempt.",
      "direction": "consume",
      "handle": "executionRef",
      "lifetime": "caller-owned",
      "required": true
    }
  ],
  "hiddenFromIntentSearch": false,
  "inputSchemas": {
    "result": {
      "examples": [
        {
          "description": "Submit an uploaded result bundle.",
          "kind": "shape-only",
          "prerequisites": [
            "Replace UPLOAD_ID with the verified file receipt from this execution."
          ],
          "value": {
            "fileId": "UPLOAD_ID",
            "kind": "managed_file"
          }
        }
      ],
      "required": true,
      "requiredWhen": [],
      "schema": {},
      "schemaSource": "inline",
      "token": "--result"
    }
  },
  "invocationSchema": {
    "additionalProperties": false,
    "properties": {
      "execution_ref": {
        "position": 1,
        "type": "string"
      },
      "result": {
        "description": "Business JSON or a managed file reference, inline, @file or stdin (-)",
        "type": "string"
      }
    },
    "required": [
      "execution_ref",
      "result"
    ],
    "type": "object"
  },
  "operationalAliases": [
    "workflow execution submit-result"
  ],
  "outputBoundary": {
    "strategy": "fixed"
  },
  "pagination": "none",
  "payloadSchema": {
    "additionalProperties": false,
    "properties": {
      "executionRef": {
        "minLength": 1,
        "type": "string"
      },
      "result": {}
    },
    "required": [
      "executionRef",
      "result"
    ],
    "type": "object"
  },
  "recovery": [
    {
      "action": "Read the original attempt receipt before taking another action.",
      "nextCommand": "workflow execution get-submission",
      "requiresHandles": [
        "executionRef"
      ],
      "stateCheck": "caller-held-handle",
      "when": "Delivery or a response is uncertain."
    }
  ],
  "resultSchema": {
    "additionalProperties": false,
    "properties": {
      "receipt": {
        "additionalProperties": false,
        "properties": {
          "diagnostic": {
            "type": "string"
          },
          "evidence": {
            "type": "object"
          },
          "executionRef": {
            "minLength": 1,
            "type": "string"
          },
          "nextAction": {
            "enum": [
              "wait",
              "revise",
              "complete",
              "stop",
              "needs_user"
            ]
          },
          "status": {
            "enum": [
              "accepted",
              "applying",
              "succeeded",
              "failed",
              "canceled",
              "outcome_unknown",
              "repair_required"
            ]
          },
          "submissionId": {
            "minLength": 1,
            "type": "string"
          },
          "supersedes": {
            "minLength": 1,
            "type": "string"
          }
        },
        "required": [
          "executionRef",
          "submissionId",
          "status",
          "nextAction"
        ],
        "type": "object"
      }
    },
    "required": [
      "receipt"
    ],
    "type": "object"
  },
  "summary": "Submit a result to the Host for durable custody",
  "targets": [
    {
      "kind": "endpoint",
      "target": "POST /bridge/v2/workflow-executions/submit_result"
    }
  ]
}
```

## Parameter failure and recovery contract

Parameter failures are returned as one JSON error envelope. Inspect `error.code`, then require `error.details.schema` to be `host-bridge.argument-error.v1` before using the structured boundary fields. Preserve the canonical command, sanitized inputs, and any already-returned typed handles; never include the complete raw payload in evidence.

- `argv` reports a missing, unknown, conflicting, or invalid CLI argument. Rebuild argv from this card's parameter tables or the active command help.
- `json_source` reports an unreadable stdin or file source. Correct that source without moving the value to a different binding.
- `json_syntax` reports invalid JSON with safe line and column context. Repair syntax before interpreting domain fields.
- `command_input` reports schema violations for a structured input. Inspect the bounded `violations`, then run this exact leaf with `--schema` and correct the declared field or type; do not invent an alias.
- `payload_contract` means the CLI's composed capability payload violates the executable contract before network I/O. Treat this as an implementation fault; do not bypass the semantic command with raw transport.
- `command_result` means a Host response or local result failed its executable result schema. Do not accept or report it as successful evidence.
- Violation arrays are redacted, deterministically ordered, and capped at eight. When `truncated` is true, correct the reported violations and validate again rather than requesting secret or complete payload disclosure.

## Operational contract

- Canonical argv path: `workflow` `execution` `submit-result`.
- Output boundary: `fixed`; governed details: {"strategy":"fixed"}.
- Pagination: `none`.
- Category: `write`; danger: `review`.
- Structured binding mode: `object`.
- Intent visibility: `visible`.
- Operational aliases: `workflow execution submit-result`.

### Effects

```json
[
  {
    "description": "Takes custody of the result and invokes the assigned workflow apply hook when authorized.",
    "kind": "workflow-control",
    "stateChanged": true
  }
]
```

### Approval

```json
{
  "kind": "conditional",
  "scope": "The Host checks the active connection and assigned execution on each request.",
  "timing": "apply-back"
}
```

### Handle transitions

```json
[
  {
    "condition": "Selects the original assigned attempt.",
    "direction": "consume",
    "handle": "executionRef",
    "lifetime": "caller-owned",
    "required": true
  }
]
```

### Recovery

```json
[
  {
    "action": "Read the original attempt receipt before taking another action.",
    "nextCommand": "workflow execution get-submission",
    "requiresHandles": [
      "executionRef"
    ],
    "stateCheck": "caller-held-handle",
    "when": "Delivery or a response is uncertain."
  }
]
```

### Targets

```json
[
  {
    "kind": "endpoint",
    "target": "POST /bridge/v2/workflow-executions/submit_result"
  }
]
```
