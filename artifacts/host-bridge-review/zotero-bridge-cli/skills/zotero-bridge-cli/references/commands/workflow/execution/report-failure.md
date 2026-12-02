# `zotero-bridge workflow execution report-failure`

报告本次执行失败

## 用法

```console
zotero-bridge workflow execution report-failure [--endpoint <ENDPOINT>] [--operation-id <ID>] [--profile <PATH>] [--schema] EXECUTION_REF <EXECUTION_REF> --reason <REASON> [--details <DETAILS>]
```

全局选项可出现在叶命令之前或之后。使用 `--schema` 检查原始结构化输入 schema，而无需加载 profile 或连接 Zotero。

## 全局参数

| Token | Id | Kind | Required | Conditional requirement | Values / arity | Repeatable | Environment | Conflicts | Help |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| --endpoint | endpoint | option | no | — | ENDPOINT | no | ZOTERO_BRIDGE_ENDPOINT | — | Zotero Bridge 服务端点基础 URL。若省略，CLI 读取 ZOTERO_BRIDGE_ENDPOINT 或 profile 文件。CLI 不会猜测随机的 bridge 端口。 |
| --operation-id | operation_id | option | no | — | ID | no | ZOTERO_BRIDGE_OPERATION_ID | — | 用于改变状态的 Zotero 请求的不透明 idempotency id |
| --profile | profile | option | no | — | PATH | no | ZOTERO_BRIDGE_PROFILE | — | Zotero Bridge connection-profile JSON 文件的路径。若省略，CLI 会尝试 Zotero Agents 的 well-known profile。ACP run profile 通常引用 tokenEnv；本地 well-known profile 可能包含受用户级文件权限保护的 bearer token。 |
| --schema | schema | option | no | — | SCHEMA; values: true, false | no | — | — | 打印一个规范叶命令的带版本原始 JSON Schema 与受管辖示例。Schema 模式为离线模式，不加载 profile、不读取 Zotero Bridge 配置，也不连接 Zotero。 |

## 局部选项与位置参数

| Token | Id | Kind | Required | Conditional requirement | Values / arity | Repeatable | Environment | Conflicts | Help |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EXECUTION_REF | execution_ref | positional | yes | — | EXECUTION_REF | no | — | — | execution_ref |
| --reason | reason | option | yes | — | REASON | no | — | — | reason |
| --details | details | option | no | — | DETAILS | no | — | — | details |

## 调用 schema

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

## 结构化输入 schema

### `--details` (details)

必需：`false`。

```json
{
  "type": "object"
}
```

## 组合载荷 schema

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

## 载荷组合

此命令没有独立的字段映射程序。其绑定模式为直接可执行：passthrough 使用唯一的结构化来源，而 `none` 与 `raw` 保持其声明的封闭行为。

`composition`：`null`。

## 结果 schema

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

## 示例

### details: 仅展示结构

指出失败所在的阶段。

```console
zotero-bridge workflow execution report-failure --details '{"stage":"processing"}'
```

前置条件：

- 只填写本次执行的诊断信息，并剔除敏感数据。

## 完整命令描述符

此封闭描述符是 `surface describe` 返回的机器可读命令契约；此处包含它，以便在不加载另一份命令参考的情况下，本卡片仍可独立审计。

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

## 参数失败与恢复契约

参数失败以单个 JSON 错误信封返回。先检查 `error.code`，然后要求 `error.details.schema` 为 `host-bridge.argument-error.v1`，再使用结构化边界字段。保留规范命令、已净化的输入以及任何已返回的类型化句柄；绝不在证据中包含完整的原始载荷。

- `argv` 报告缺失、未知、冲突或无效的 CLI 参数。请依据本卡片的参数表或当前命令帮助重建 argv。
- `json_source` 报告 stdin 或文件源不可读。请修正该源，而不要将值挪到另一个绑定。
- `json_syntax` 以安全行列上下文报告无效 JSON。在解读领域字段前先修复语法。
- `command_input` 报告结构化输入的 schema 违规。检查有界的 `violations`，然后用 `--schema` 运行此精确叶命令并修正所声明的字段或类型；不要自行发明别名。
- `payload_contract` 表示 CLI 组合出的 capability 载荷在网络 I/O 之前违反了可执行契约。将其视为实现缺陷；不要用原始传输绕过语义命令。
- `command_result` 表示 Host 响应或本地结果未通过其可执行结果 schema。不得将其作为成功证据接受或报告。
- 违规数组经过脱敏、确定性排序，并最多保留八项。当 `truncated` 为 true 时，应修正所报告的违规并重新校验，而不是要求披露秘密或完整载荷。

## 操作契约

- 规范 argv 路径： `workflow` `execution` `report-failure`.
- 输出边界：`fixed`；受管辖细节：{"strategy":"fixed"}。
- 分页：`none`。
- 类别：`write`；危险级别：`review`。
- 结构化绑定模式：`object`。
- 意图可见性：`visible`。
- 操作别名： `workflow execution report-failure`.

### 效果

```json
[
  {
    "description": "Records an attempt failure while preserving any existing submission.",
    "kind": "workflow-control",
    "stateChanged": true
  }
]
```

### 审批

```json
{
  "kind": "none",
  "scope": "The Host checks the active connection and assigned execution on each request.",
  "timing": "none"
}
```

### 句柄转换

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

### 恢复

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

### 目标

```json
[
  {
    "kind": "endpoint",
    "target": "POST /bridge/v2/workflow-executions/report_failure"
  }
]
```
