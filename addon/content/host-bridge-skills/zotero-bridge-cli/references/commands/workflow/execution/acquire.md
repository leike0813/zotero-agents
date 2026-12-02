# `zotero-bridge workflow execution acquire`

Read the assigned step and its input and output contracts

## Usage

```console
zotero-bridge workflow execution acquire [--endpoint <ENDPOINT>] [--operation-id <ID>] [--profile <PATH>] [--schema] EXECUTION_REF <EXECUTION_REF>
```

The global options may appear before or after the leaf command. This leaf has no structured JSON input. `--schema` returns `command_input_schema_unavailable`; use command help or `surface describe` to inspect the invocation contract.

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
| EXECUTION_REF | execution_ref | positional | yes | — | EXECUTION_REF | no | — | — | Execution reference supplied by the Host |

## Invocation schema

```json
{
  "additionalProperties": false,
  "properties": {
    "execution_ref": {
      "description": "Execution reference supplied by the Host",
      "position": 1,
      "type": "string"
    }
  },
  "required": [
    "execution_ref"
  ],
  "type": "object"
}
```

## Structured input schemas

This command has no structured JSON input parameter.

## Composed payload schema

```json
{
  "additionalProperties": false,
  "properties": {
    "executionRef": {
      "minLength": 1,
      "type": "string"
    }
  },
  "required": [
    "executionRef"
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
    "executionRef": {
      "minLength": 1,
      "type": "string"
    },
    "expectedArtifacts": {
      "items": {
        "minLength": 1,
        "type": "string"
      },
      "type": "array"
    },
    "fileChannel": {
      "type": "object"
    },
    "input": {},
    "namespace": {
      "minLength": 1,
      "type": "string"
    },
    "outputSchema": {
      "type": "object"
    },
    "parameter": {},
    "receipt": {
      "anyOf": [
        {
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
        },
        {
          "type": "null"
        }
      ]
    },
    "resultJsonPath": {
      "minLength": 1,
      "type": "string"
    },
    "skillId": {
      "minLength": 1,
      "type": "string"
    },
    "stepId": {
      "minLength": 1,
      "type": "string"
    },
    "workflowId": {
      "minLength": 1,
      "type": "string"
    }
  },
  "required": [
    "executionRef",
    "workflowId",
    "fileChannel",
    "receipt"
  ],
  "type": "object"
}
```

## Examples

No structured-input example applies. Build argv from the parameter tables and confirm the command with `surface describe` before execution.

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
      "help": "Execution reference supplied by the Host",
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
    }
  ],
  "argv": [
    "workflow",
    "execution",
    "acquire"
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
    }
  ],
  "binding": "object",
  "category": "read",
  "command": "workflow execution acquire",
  "composition": null,
  "danger": "none",
  "effects": [
    {
      "description": "Reads the assigned attempt.",
      "kind": "none",
      "stateChanged": false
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
  "inputSchemas": {},
  "invocationSchema": {
    "additionalProperties": false,
    "properties": {
      "execution_ref": {
        "description": "Execution reference supplied by the Host",
        "position": 1,
        "type": "string"
      }
    },
    "required": [
      "execution_ref"
    ],
    "type": "object"
  },
  "operationalAliases": [
    "workflow execution acquire"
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
      }
    },
    "required": [
      "executionRef"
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
      "executionRef": {
        "minLength": 1,
        "type": "string"
      },
      "expectedArtifacts": {
        "items": {
          "minLength": 1,
          "type": "string"
        },
        "type": "array"
      },
      "fileChannel": {
        "type": "object"
      },
      "input": {},
      "namespace": {
        "minLength": 1,
        "type": "string"
      },
      "outputSchema": {
        "type": "object"
      },
      "parameter": {},
      "receipt": {
        "anyOf": [
          {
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
          },
          {
            "type": "null"
          }
        ]
      },
      "resultJsonPath": {
        "minLength": 1,
        "type": "string"
      },
      "skillId": {
        "minLength": 1,
        "type": "string"
      },
      "stepId": {
        "minLength": 1,
        "type": "string"
      },
      "workflowId": {
        "minLength": 1,
        "type": "string"
      }
    },
    "required": [
      "executionRef",
      "workflowId",
      "fileChannel",
      "receipt"
    ],
    "type": "object"
  },
  "summary": "Read the assigned step and its input and output contracts",
  "targets": [
    {
      "kind": "endpoint",
      "target": "POST /bridge/v2/workflow-executions/acquire"
    }
  ]
}
```

## Parameter failure and recovery contract

Parameter failures are returned as one JSON error envelope. Inspect `error.code`, then require `error.details.schema` to be `host-bridge.argument-error.v1` before using the structured boundary fields. Preserve the canonical command, sanitized inputs, and any already-returned typed handles; never include the complete raw payload in evidence.

- `argv` reports a missing, unknown, conflicting, or invalid CLI argument. Rebuild argv from this card's parameter tables or the active command help.
- `json_source` reports an unreadable stdin or file source. Correct that source without moving the value to a different binding.
- `json_syntax` reports invalid JSON with safe line and column context. Repair syntax before interpreting domain fields.
- This leaf has no structured JSON input, so `command_input` is not an expected invocation boundary. Use `surface describe` for its scalar and positional contract.
- `payload_contract` means the CLI's composed capability payload violates the executable contract before network I/O. Treat this as an implementation fault; do not bypass the semantic command with raw transport.
- `command_result` means a Host response or local result failed its executable result schema. Do not accept or report it as successful evidence.
- Violation arrays are redacted, deterministically ordered, and capped at eight. When `truncated` is true, correct the reported violations and validate again rather than requesting secret or complete payload disclosure.

## Operational contract

- Canonical argv path: `workflow` `execution` `acquire`.
- Output boundary: `fixed`; governed details: {"strategy":"fixed"}.
- Pagination: `none`.
- Category: `read`; danger: `none`.
- Structured binding mode: `object`.
- Intent visibility: `visible`.
- Operational aliases: `workflow execution acquire`.

### Effects

```json
[
  {
    "description": "Reads the assigned attempt.",
    "kind": "none",
    "stateChanged": false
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
    "target": "POST /bridge/v2/workflow-executions/acquire"
  }
]
```
