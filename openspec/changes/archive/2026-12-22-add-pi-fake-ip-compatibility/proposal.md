# Proposal

## Why

Proxies can resolve public services into the benchmark range. The current per-origin exception only helps Exa and grants more access than a proxy needs.

## What Changes

Add one opt-in setting for brokered Agent requests, distinguish likely Fake-IP failures and remove the special Exa permission.

## Capabilities

### Modified Capabilities

- `pi-brokered-web-tools` shares a narrow compatibility policy across HTTP and MCP.

## Impact

Agent settings, web tools, HTTP MCP, localized diagnostics, network validation and tests. No system proxy changes.
