## Why

Host-owned attempts and durable receipts exist, but MCP clients cannot use them and ACP still derives workflow results from assistant output.

## What Changes

Project four stable execution operations into MCP and the optional CLI. Bind each external connection and managed ACP attempt to Host-issued authority. Attach authorized MCP access at session creation and recovery. Preserve package-owned apply and separate backend facts from delivery.

## Capabilities

### Modified Capabilities

- `workflow-agent-execution` gains authenticated cross-transport projections and ACP delivery through the same receipt.

## Impact

Host Bridge, Rust CLI, access settings, ACP session and Skill adapters, governed agent instructions and tests.
