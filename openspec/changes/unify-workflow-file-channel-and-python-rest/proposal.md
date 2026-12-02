## Why

Workflow handoff currently packages local files and accepts caller paths. Official Python stages invoke the CLI and some require the agent to unpack an export before continuing. The execution core already binds inputs, owns accepted submissions and records effects.

## What Changes

Add scoped streaming file transfer with versioned input references and durable uploads. Feed transferred results into existing workflow custody. Ship a shared standard-library REST client with the four Python producer groups and separate managed connection preparation from CLI installation.

## Capabilities

### New Capabilities

- `workflow-file-channel` transfers bounded, execution-scoped materials.
- `python-host-materialization` reads authorized Host data and materializes consistent local inputs.

## Impact

Host Bridge HTTP reader, workflow handoff, persistence, run connection injection, official Python runtimes, renderers, and isolated validation. Provider result delivery cutover stays with its respective change.
