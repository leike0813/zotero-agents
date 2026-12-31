# `zotero-bridge workflow execution report-failure`

Report a failure in this attempt

## Usage

```console
zotero-bridge workflow execution report-failure [--endpoint <ENDPOINT>] [--operation-id <ID>] [--profile <PATH>] [--schema] EXECUTION_REF <EXECUTION_REF> --reason <REASON> [--details <DETAILS>]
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
| --reason | reason | option | yes | — | REASON | no | — | — | reason |
| --details | details | option | no | — | DETAILS | no | — | — | details |

## Invocation schema

```json
{
  "additionalProperties": false,
  "properties": {
    "details": {
      "type": "string"
    },
    "execution_ref": {
      "position": 1,
      "type": "string"
    },
    "reason": {
      "type": "string"
    }
  },
  "required": [
    "execution_ref",
    "reason"
  ],
  "type": "object"
}
```

## Structured input schemas

### `--details` (details)

Required: `false`.

```json
{
  "type": "object"
}
```

## Composed payload schema

```json
{
  "additionalProperties": false,
  "properties": {
    "details": {
      "type": "object"
    },
    "executionRef": {
      "minLength": 1,
      "type": "string"
    },
    "reason": {
      "minLength": 1,
      "type": "string"
    }
  },
  "required": [
    "executionRef",
    "reason"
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

### details: shape-only

Identify the failing stage.

```console
zotero-bridge workflow execution report-failure --details '{"stage":"processing"}'
```

Prerequisites:

- Include only non-secret diagnostics for this attempt.

## Complete command descriptor

This closed descriptor is the machine-readable command contract returned by `surface describe`; it is included here so the card remains independently auditable without loading another command reference.

```json
{
  "approvalContract": {
    "kind": "none",
    "scope": "The Host checks the active connection and assigned execution on each request.",
    "timing": "none"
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
      "help": "reason",
      "id": "reason",
      "kind": "option",
      "possibleValues": [],
      "repeatable": false,
      "required": true,
      "takesValue": true,
      "token": "--reason",
      "valueNames": [
        "REASON"
      ]
    },
    {
      "aliases": [],
      "conflictsWith": [],
      "defaultValues": [],
      "global": false,
      "help": "details",
      "id": "details",
      "kind": "option",
      "possibleValues": [],
      "repeatable": false,
      "required": false,
      "takesValue": true,
      "token": "--details",
      "valueNames": [
        "DETAILS"
      ]
    }
  ],
  "argv": [
    "workflow",
    "execution",
    "report-failure"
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
      "property": "reason",
      "required": true,
      "takesValue": true,
      "token": "--reason",
      "valueNames": [
        "REASON"
      ]
    },
    {
      "kind": "option",
      "property": "details",
      "required": false,
      "takesValue": true,
      "token": "--details",
      "valueNames": [
        "DETAILS"
      ]
    }
  ],
  "binding": "object",
  "category": "write",
  "command": "workflow execution report-failure",
  "composition": null,
  "danger": "review",
  "effects": [
    {
      "description": "Records an attempt failure while preserving any existing submission.",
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
    "details": {
      "examples": [
        {
          "description": "Identify the failing stage.",
          "kind": "shape-only",
          "prerequisites": [
            "Include only non-secret diagnostics for this attempt."
          ],
          "value": {
            "stage": "processing"
          }
        }
      ],
      "required": false,
      "requiredWhen": [],
      "schema": {
        "type": "object"
      },
      "schemaSource": "inline",
      "token": "--details"
    }
  },
  "invocationSchema": {
    "additionalProperties": false,
    "properties": {
      "details": {
        "type": "string"
      },
      "execution_ref": {
        "position": 1,
        "type": "string"
      },
      "reason": {
        "type": "string"
      }
    },
    "required": [
      "execution_ref",
      "reason"
    ],
    "type": "object"
  },
  "operationalAliases": [
    "workflow execution report-failure"
  ],
  "outputBoundary": {
    "strategy": "fixed"
  },
  "pagination": "none",
  "payloadSchema": {
    "additionalProperties": false,
    "properties": {
      "details": {
        "type": "object"
      },
      "executionRef": {
        "minLength": 1,
        "type": "string"
      },
      "reason": {
        "minLength": 1,
        "type": "string"
      }
    },
    "required": [
      "executionRef",
      "reason"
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
  "summary": "Report a failure in this attempt",
  "targets": [
    {
      "kind": "endpoint",
      "target": "POST /bridge/v2/workflow-executions/report_failure"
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

- Canonical argv path: `workflow` `execution` `report-failure`.
- Output boundary: `fixed`; governed details: {"strategy":"fixed"}.
- Pagination: `none`.
- Category: `write`; danger: `review`.
- Structured binding mode: `object`.
- Intent visibility: `visible`.
- Operational aliases: `workflow execution report-failure`.

### Effects

```json
[
  {
    "description": "Records an attempt failure while preserving any existing submission.",
    "kind": "workflow-control",
    "stateChanged": true
  }
]
```

### Approval

```json
{
  "kind": "none",
  "scope": "The Host checks the active connection and assigned execution on each request.",
  "timing": "none"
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
    "target": "POST /bridge/v2/workflow-executions/report_failure"
  }
]
```
