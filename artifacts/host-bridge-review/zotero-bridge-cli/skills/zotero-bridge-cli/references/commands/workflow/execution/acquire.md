# `zotero-bridge workflow execution acquire`

读取分配的步骤及其输入、输出契约

## 用法

```console
zotero-bridge workflow execution acquire [--endpoint <ENDPOINT>] [--operation-id <ID>] [--profile <PATH>] [--schema] EXECUTION_REF <EXECUTION_REF>
```

全局选项可出现在叶命令之前或之后。此叶命令没有结构化 JSON 输入。`--schema` 返回 `command_input_schema_unavailable`；请使用命令帮助或 `surface describe` 检查调用契约。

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
| EXECUTION_REF | execution_ref | positional | yes | — | EXECUTION_REF | no | — | — | Host 提供的执行引用 |

## 调用 schema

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

## 结构化输入 schema

此命令没有结构化 JSON 输入参数。

## 组合载荷 schema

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

## 载荷组合

此命令没有独立的字段映射程序。其绑定模式为直接可执行：passthrough 使用唯一的结构化来源，而 `none` 与 `raw` 保持其声明的封闭行为。

`composition`：`null`。

## 结果 schema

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

## 示例

没有适用的结构化输入示例。请依据参数表构建 argv，并在执行前用 `surface describe` 确认命令。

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

## 参数失败与恢复契约

参数失败以单个 JSON 错误信封返回。先检查 `error.code`，然后要求 `error.details.schema` 为 `host-bridge.argument-error.v1`，再使用结构化边界字段。保留规范命令、已净化的输入以及任何已返回的类型化句柄；绝不在证据中包含完整的原始载荷。

- `argv` 报告缺失、未知、冲突或无效的 CLI 参数。请依据本卡片的参数表或当前命令帮助重建 argv。
- `json_source` 报告 stdin 或文件源不可读。请修正该源，而不要将值挪到另一个绑定。
- `json_syntax` 以安全行列上下文报告无效 JSON。在解读领域字段前先修复语法。
- 此叶命令没有结构化 JSON 输入，因此 `command_input` 不是预期的调用边界。请使用 `surface describe` 了解其标量与位置参数契约。
- `payload_contract` 表示 CLI 组合出的 capability 载荷在网络 I/O 之前违反了可执行契约。将其视为实现缺陷；不要用原始传输绕过语义命令。
- `command_result` 表示 Host 响应或本地结果未通过其可执行结果 schema。不得将其作为成功证据接受或报告。
- 违规数组经过脱敏、确定性排序，并最多保留八项。当 `truncated` 为 true 时，应修正所报告的违规并重新校验，而不是要求披露秘密或完整载荷。

## 操作契约

- 规范 argv 路径： `workflow` `execution` `acquire`.
- 输出边界：`fixed`；受管辖细节：{"strategy":"fixed"}。
- 分页：`none`。
- 类别：`read`；危险级别：`none`。
- 结构化绑定模式：`object`。
- 意图可见性：`visible`。
- 操作别名： `workflow execution acquire`.

### 效果

```json
[
  {
    "description": "Reads the assigned attempt.",
    "kind": "none",
    "stateChanged": false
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
    "target": "POST /bridge/v2/workflow-executions/acquire"
  }
]
```
