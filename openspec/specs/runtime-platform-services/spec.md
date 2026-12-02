# runtime-platform-services Specification

## Purpose
Runtime platform services provide shared platform-sensitive primitives for runtime platform detection, native path handling, environment/PATH handling, command resolution, and subprocess execution.

## Requirements

### Requirement: Runtime platform services own platform-sensitive primitives

The system SHALL provide a shared platform services layer for runtime platform
detection, native path handling, environment/PATH handling, command resolution,
and subprocess execution.

#### Scenario: Business module needs a native runtime path

- **WHEN** plugin code joins runtime-managed path segments
- **THEN** it SHALL call the shared platform path service or a facade backed by
  that service
- **AND** it SHALL NOT implement new ad hoc path separator logic.

#### Scenario: Business module needs to launch a command

- **WHEN** plugin code launches ACP, Host Bridge, SkillRunner, Git, uv, npm, or
  npx commands
- **THEN** it SHALL resolve and launch the command through the shared platform
  command/subprocess services
- **AND** it SHALL NOT implement a separate PATH search fallback.

#### Scenario: Startup command registry is initialized
- **WHEN** the plugin starts
- **THEN** the platform layer SHALL preflight `uv`, Python, `node`, `npm`, and
  `npx` command availability once
- **AND** it SHALL store the result in memory for the current plugin lifecycle
- **AND** missing commands SHALL NOT abort plugin startup.

#### Scenario: Startup registry is reused
- **GIVEN** a startup command registry has been initialized
- **WHEN** ACP launch or ACP Skills runtime dependency handling needs a known
  runtime command
- **THEN** it SHALL reuse the startup registry result for that command
- **AND** it SHALL NOT re-run executable discovery for that known command during
  each job.

#### Scenario: Business module needs process cleanup capabilities

- **WHEN** plugin code needs to decide how to terminate a local process tree
- **THEN** it SHALL read the shared process-control snapshot
- **AND** it SHALL NOT implement ad hoc per-close platform detection.

### Requirement: Windows runtime behavior remains a golden baseline

The platform services SHALL preserve current Windows runtime behavior while
adding Linux and macOS fixes.

#### Scenario: Windows path is joined from an explicit root

- **GIVEN** a root path such as `D:\ZoteroData` or `D:/ZoteroData`
- **WHEN** plugin code joins managed child segments under it
- **THEN** the resulting path SHALL remain Windows-shaped.

#### Scenario: Windows command is resolved

- **WHEN** plugin code resolves `npx`, `npm`, `node`, `uv`, PowerShell, or cmd
  on Windows
- **THEN** existing `.cmd`, `.bat`, `.exe`, PowerShell, cmd, and PATH case
  behavior SHALL remain supported.

### Requirement: Non-interactive Linux/macOS command lookup is explicit

The platform services SHALL account for GUI-launched Zotero processes that do
not inherit a login shell PATH.

#### Scenario: ACP backend command is not in inherited PATH

- **WHEN** an ACP backend command such as `npx` is not found in the inherited
  runtime PATH on Linux or macOS
- **THEN** command resolution SHALL check documented non-interactive candidate
  locations
- **AND** failure diagnostics SHALL include the command and checked paths.

### Requirement: Runtime command resolution SHALL cache launch specifications

The platform services SHALL include the platform-specific launch command, arguments, environment additions, and diagnostic command line in each available startup runtime command resolution.

#### Scenario: Windows command shim launch is cached

- **GIVEN** startup command resolution finds `npx` at a Windows `.cmd` or `.bat` path
- **WHEN** the startup command registry is initialized
- **THEN** the cached `npx` resolution SHALL include a PowerShell launch specification
- **AND** the PowerShell script SHALL invoke the resolved shim path explicitly.

#### Scenario: Direct executable launch is cached

- **GIVEN** startup command resolution finds a command at an `.exe` path
- **WHEN** the startup command registry is initialized
- **THEN** the cached resolution SHALL include a direct launch specification for that executable.

#### Scenario: Runtime consumers reuse cached launch specifications

- **GIVEN** the startup command registry has cached a launch specification for a runtime command
- **WHEN** ACP backend launch or runtime dependency probing starts that command
- **THEN** it SHALL use the cached launch specification
- **AND** it SHALL NOT rebuild `.cmd` or `.bat` shell wrapping in the ACP transport layer.

### Requirement: Runtime platform services SHALL package the ACP bridge binary

Runtime platform services SHALL make the packaged Windows stdio bridge binary
available from the plugin runtime without overwriting a running executable.

#### Scenario: Packaged bridge is copied to content-addressed runtime path

- **GIVEN** `addon/bin/win32-x64/zotero-stdio-bridge.exe` and its `.sha256`
  sidecar are packaged with the plugin
- **WHEN** the Windows bridge service starts
- **THEN** the plugin SHALL copy the binary to a runtime path derived from the
  hash
- **AND** it SHALL launch that runtime copy
- **AND** it SHALL avoid overwriting an existing binary at the same path.

#### Scenario: Running bridge binary remains locked

- **GIVEN** a previous bridge runtime binary is still locked by Windows because
  a bridge process is running
- **WHEN** a new plugin build with a different bridge hash starts
- **THEN** the plugin SHALL write the new binary to a different
  content-addressed path
- **AND** it SHALL NOT fail by trying to overwrite the locked executable.

#### Scenario: Bridge packaging diagnostics are explicit

- **WHEN** the packaged bridge binary or `.sha256` sidecar cannot be read
- **THEN** the plugin SHALL report packaging diagnostics that identify the
  checked packaged asset locations.

### Requirement: Runtime platform services SHALL launch the ACP bridge daemon

Runtime platform services SHALL start the Windows stdio bridge daemon with
localhost binding, a random token, a ready file, and a log file.

#### Scenario: Bridge service starts with fixed arguments

- **WHEN** the plugin starts the stdio bridge daemon
- **THEN** it SHALL launch `zotero-stdio-bridge.exe` with `--serve`, `--host
  127.0.0.1`, `--port 0`, `--token <random>`, `--ready-file <path>`, and
  `--log-file <path>`
- **AND** it SHALL wait for the ready file before returning the bridge service.

#### Scenario: Ready snapshot is cached

- **WHEN** the bridge daemon writes a valid ready file
- **THEN** the plugin SHALL cache a bridge service snapshot containing the
  redacted URL, process id when available, binary path, ready file, log file,
  start time, and packaged asset source.

#### Scenario: Bridge service uses login environment overlay

- **WHEN** the plugin starts the bridge daemon
- **THEN** it SHALL use the runtime subprocess environment builder
- **AND** the daemon launch SHALL inherit the same platform environment
  completion policy as other runtime subprocesses.

### Requirement: Runtime command launch plan SHALL remain the backend source of truth

The ACP bridge SHALL receive command launch information from the plugin's
existing runtime command launch plan and SHALL NOT perform command resolution.

#### Scenario: Bridge receives resolved launch plan

- **GIVEN** an ACP backend profile command resolves to a runtime launch plan
- **WHEN** the Windows bridge transport sends the spawn request
- **THEN** the request SHALL include the launch plan command and arguments
- **AND** it SHALL include the backend workspace as `cwd`
- **AND** it SHALL include the environment overlay produced by
  `buildSubprocessEnvironment`.

#### Scenario: Bridge does not resolve shims

- **WHEN** the bridge receives a spawn request for `.cmd`, `.bat`, `.ps1`,
  `.exe`, or a bare command launch shape
- **THEN** it SHALL spawn exactly the requested command and args
- **AND** it SHALL NOT perform PATH lookup, PowerShell lookup, cmd lookup, or
  shim-to-executable parsing.

#### Scenario: Explicit backend environment remains highest priority

- **GIVEN** a backend profile declares explicit environment overrides
- **WHEN** the plugin builds the spawn request environment
- **THEN** those overrides SHALL take precedence over automatically completed
  login environment values.

### Requirement: ACP bridge build and package scripts SHALL be independent

The stdio bridge build pipeline SHALL be independent from Host Bridge CLI build,
publish, and release surfaces.

#### Scenario: ACP bridge scripts are separate

- **WHEN** developers build or package the stdio bridge
- **THEN** they SHALL use dedicated scripts `prebuild:stdio-bridge` and
  `package:stdio-bridge`
- **AND** those scripts SHALL NOT modify Host Bridge CLI crates, workflows, or
  release bundles.

#### Scenario: Host Bridge release pipeline is unaffected

- **WHEN** Host Bridge CLI release scripts run
- **THEN** they SHALL NOT build, package, publish, or require the ACP bridge
  binary.

### Requirement: Platform services SHALL own long-lived process adapters

The platform layer SHALL expose one shared process contract for streaming
child workloads and keep adapter selection out of domain callers.

#### Scenario: Another domain needs streaming stdio

- **WHEN** a domain caller supplies resolved execution input
- **THEN** it SHALL use the shared long-lived process interface without
  importing ACP transport code.

### Requirement: Runtime platform services SHALL prefer node-direct npx launches for ACP stdio on Windows

When launching an ACP backend configured with the `npx` command on Windows, the runtime SHALL prefer a direct node launch of the npm npx CLI entrypoint when node and the entrypoint are available. If a node-direct launch cannot be constructed, the runtime SHALL use the existing resolved npx launch behavior.

#### Scenario: Node and npx CLI are available

- **GIVEN** a Windows ACP backend command is `npx`
- **AND** runtime command resolution finds `node.exe`
- **AND** the npx CLI JavaScript entrypoint exists
- **WHEN** ACP transport builds the launch plan
- **THEN** it SHALL launch `node.exe`
- **AND** it SHALL pass the npx CLI entrypoint before the original npx package arguments
- **AND** the user-facing command label SHALL remain based on `npx`.

#### Scenario: Node-direct npx launch cannot be constructed

- **GIVEN** a Windows ACP backend command is `npx`
- **AND** node or the npx CLI JavaScript entrypoint is unavailable
- **WHEN** ACP transport builds the launch plan
- **THEN** it SHALL fall back to the existing resolved npx launch behavior.

### Requirement: Runtime process-control capabilities SHALL be preflighted at startup

The platform layer SHALL detect local subprocess process-control capabilities
during startup preflight and cache the result for the plugin lifecycle.

#### Scenario: Startup initializes process-control snapshot

- **WHEN** the plugin runs runtime startup preflight
- **THEN** the platform layer SHALL initialize a process-control snapshot after
  command and environment preflight
- **AND** the snapshot SHALL identify the platform, preferred cleanup strategy,
  process tree cleanup support, process group launch support, and diagnostics.

#### Scenario: Transport close reuses cached process-control result

- **GIVEN** process-control preflight has completed
- **WHEN** an ACP transport closes a local backend
- **THEN** it SHALL use the cached process-control snapshot
- **AND** it SHALL NOT run platform capability detection during close.

### Requirement: Startup runtime preflight SHALL emit one info log per stage

Runtime startup preflight SHALL append one structured `info` runtime log for
each command, environment, and process-control preflight stage.

#### Scenario: Startup logs bounded stage summaries

- **WHEN** startup runtime preflight completes command, environment, and
  process-control stages
- **THEN** the runtime log SHALL contain one `info` entry for each stage
- **AND** each entry SHALL include bounded summary fields needed for diagnostics
- **AND** entries SHALL NOT include full environment records, full PATH values,
  tokens, secrets, or complete backend command lines.

### Requirement: Negative-PID cleanup SHALL target only a launch-bound process group

Runtime process cleanup SHALL send a negative-PID signal only when the target identity is bound to the current plugin-owned transport launch.

#### Scenario: Supervisor identity authorizes group cleanup
- **GIVEN** a POSIX wrapper-prone ACP transport was launched through the current `setsid` supervisor
- **AND** its pidfile token and PID match the current transport token and subprocess PID
- **WHEN** bounded graceful close expires
- **THEN** runtime MAY send TERM and then KILL to that validated process group.

#### Scenario: Mismatched PID rejects group cleanup
- **WHEN** the supervisor pidfile PID is invalid, missing, or different from the current subprocess PID
- **THEN** runtime SHALL NOT send a negative-PID signal
- **AND** it SHALL fall back to direct subprocess cleanup with a structured rejection diagnostic.

#### Scenario: Mismatched token rejects group cleanup
- **WHEN** the supervisor pidfile token does not match the current transport token
- **THEN** runtime SHALL NOT send a negative-PID signal
- **AND** it SHALL remove the pidfile after bounded direct cleanup.

#### Scenario: Failed TERM does not escalate an unconfirmed group operation
- **GIVEN** a process group passed identity validation
- **WHEN** the TERM group signal cannot be sent successfully
- **THEN** runtime SHALL use direct subprocess cleanup
- **AND** it SHALL NOT blindly issue a group KILL.

### Requirement: POSIX process-group signals SHALL require current exclusive ownership proof

Runtime process cleanup SHALL authorize each negative-PID signal only from a current launch-token, subprocess PID, live PGID, and live SID proof bound to the same isolated controller launch.

#### Scenario: Full identity authorizes group TERM

- **GIVEN** the isolated launch strategy, pidfile token, pidfile PID, subprocess PID, launch PGID, launch SID, live PID, live PGID, and live SID all agree
- **AND** live PGID equals the target PID and live SID identifies the launch's independent session
- **WHEN** graceful close expires
- **THEN** runtime MAY send TERM to the validated process group.

#### Scenario: PGID mismatch rejects group signal

- **WHEN** token and PID agree but live PGID differs from the target PID or launch PGID
- **THEN** runtime SHALL NOT send a negative-PID signal
- **AND** it SHALL use direct subprocess fallback.

#### Scenario: SID mismatch rejects group signal

- **WHEN** token, PID, and PGID agree but live SID differs from the launch SID or does not prove an independent session
- **THEN** runtime SHALL NOT send a negative-PID signal
- **AND** it SHALL report possible remaining wrapper descendants.

#### Scenario: Identity query failure rejects group signal

- **WHEN** live process identity is unavailable, missing, malformed, or cannot be queried
- **THEN** runtime SHALL fail closed to direct subprocess cleanup
- **AND** ordinary ACP startup SHALL remain available.

### Requirement: Process-group escalation SHALL be revalidated

Runtime SHALL obtain a fresh exclusive-ownership proof before each process-group escalation signal and SHALL NOT treat a previous proof as continuing authorization.

#### Scenario: Identity changes after TERM

- **GIVEN** group TERM was authorized and sent
- **WHEN** PID, PGID, SID, token evidence, or process existence changes before KILL
- **THEN** runtime SHALL NOT send group KILL
- **AND** it SHALL use only direct subprocess fallback that remains scoped to the current handle.

#### Scenario: TERM delivery fails

- **WHEN** an authorized group TERM cannot be delivered
- **THEN** runtime SHALL NOT blindly send group KILL
- **AND** it SHALL enter direct subprocess fallback.

### Requirement: Process cleanup lifecycle SHALL be structured and non-sensitive

Runtime SHALL expose normalized ownership and teardown outcomes without exposing secrets or protocol contents.

#### Scenario: Safe fallback is audited

- **WHEN** group ownership cannot be proven
- **THEN** lifecycle data SHALL identify the structured rejection reason, direct fallback use, and possible wrapper descendants
- **AND** it SHALL NOT include the launch token value, environment values, credentials, complete sensitive command lines, or ACP payload bodies.

#### Scenario: Platforms report consistent ownership semantics

- **WHEN** Mozilla POSIX, Node POSIX, or Windows bridge transport closes
- **THEN** lifecycle data SHALL distinguish verified group ownership, direct child ownership, and rejected or unavailable group ownership using the same normalized fields.

### Requirement: POSIX process-group actuation SHALL preserve the authorized target
Runtime process control SHALL represent a launch-owned process group as a validated target and SHALL preserve its complete PGID through signal delivery. External command delivery MUST place an explicit option terminator before the negative PGID operand and MUST fail closed when safe delivery is unavailable or unsuccessful.

#### Scenario: Mozilla delivers a validated group signal
- **WHEN** ownership validation authorizes PGID `1743624` for TERM
- **THEN** the signal utility SHALL receive `-s`, `TERM`, `--`, and `-1743624` as distinct arguments
- **AND** the delivered operand SHALL retain the complete authorized PGID

#### Scenario: Safe group delivery fails
- **WHEN** the signal utility is unavailable, rejects the invocation, or exits unsuccessfully
- **THEN** process control SHALL reject group actuation
- **AND** it MUST NOT retry with an operand form that omits the option terminator

#### Scenario: Node delivers a validated group signal
- **WHEN** the Node transport escalates a validated process group
- **THEN** it SHALL pass the complete validated PGID through the direct process signal API
- **AND** it MUST NOT accept an arbitrary unvalidated numeric target

### Requirement: Runtime platform services expose normalized architecture


Runtime platform services SHALL resolve the current CPU architecture separately
from the operating-system platform and SHALL expose a stable supported runtime
target.

#### Scenario: Known platform and architecture are detected

- **WHEN** runtime metadata identifies x64 or arm64 on Windows, macOS, or Linux
- **THEN** platform services SHALL return the exact normalized target supported
  by the Synthesis runtime matrix.

#### Scenario: Architecture cannot be proven

- **WHEN** runtime metadata is missing, conflicting, or unsupported
- **THEN** platform services SHALL return an unknown or unsupported target
- **AND** SHALL NOT guess from paths or perform command discovery.

### Requirement: Synthesis runtime assets bypass command resolution


Product-owned Synthesis runtime installation SHALL use packaged asset reads and
verified managed absolute paths only.

#### Scenario: Installer resolves the Node executable

- **WHEN** a supported Synthesis runtime bundle is installed
- **THEN** the resulting Node path SHALL be derived from the verified managed
  installation
- **AND** runtime command registry, PATH search, system Node, npm, npx, and user
  shells SHALL not participate.

### Requirement: Product-owned sidecar launch uses a sealed environment


Runtime platform services SHALL support direct Mozilla Subprocess launch of the
verified Synthesis runtime with an explicit environment and open stdin.

#### Scenario: Sidecar subprocess is launched
- **WHEN** the supervisor starts the verified runtime
- **THEN** `environmentAppend` SHALL be false
- **AND** only documented OS-required variables SHALL be copied
- **AND** stdin, stdout, stderr, wait, and direct kill handles SHALL remain
  available to the supervisor.

### Requirement: Mozilla subprocess transports SHALL drain pipes from process creation

The Mozilla ACP subprocess transport SHALL start stdout and stderr consumers immediately after subprocess creation and before asynchronous process identity discovery.

#### Scenario: Process exits during identity discovery
- **WHEN** a newly created Mozilla subprocess writes stderr and exits before process identity discovery completes
- **THEN** the stderr consumer SHALL already be active
- **AND** the exit diagnostic SHALL be retained in the final transport snapshot

### Requirement: ACP transport close snapshots SHALL finalize after bounded pipe drain

The transport `closed` completion SHALL wait for process settlement and a bounded completion of stdout and stderr consumers before exposing its final immutable snapshot.

#### Scenario: Buffered stderr arrives after process exit
- **WHEN** the subprocess settles while buffered stderr remains readable
- **THEN** `closed` SHALL wait within the pipe-drain bound
- **AND** its final snapshot SHALL include the captured stderr tail

#### Scenario: Pipe does not complete
- **WHEN** a pipe consumer does not settle within the configured bound
- **THEN** transport close SHALL complete without an unbounded wait
- **AND** the snapshot SHALL retain the available output and pipe-drain status

### Requirement: ACP client close completion SHALL preserve origin and reason

`AcpClientConnection.closed` SHALL remain an awaitable property and SHALL resolve with a structured close result distinguishing local close, remote EOF, and receive-loop error. Receive-loop failures SHALL retain their original reason or error metadata.

#### Scenario: User closes connection
- **WHEN** the caller actively closes the ACP client connection
- **THEN** `closed` SHALL resolve with local close origin

#### Scenario: Remote stream reaches EOF
- **WHEN** the ACP receive stream ends without a receive-loop exception
- **THEN** `closed` SHALL resolve with remote EOF origin

#### Scenario: Receive loop rejects
- **WHEN** the ACP receive loop throws while reading or parsing a message
- **THEN** `closed` SHALL resolve with receive-error origin
- **AND** the structured result SHALL retain the receive failure reason

### Requirement: Runtime file boundaries SHALL normalize local path inputs

Shared runtime file boundaries SHALL convert supported native paths, Windows drive paths using forward slashes, and local `file:` URLs through the platform path service before invoking platform filesystem primitives.

#### Scenario: Windows drive path reaches Zotero file API

- **WHEN** a workflow passes a local path such as `E:/research/image.jpg` to the Host file surface
- **THEN** the system SHALL pass a native Windows-shaped path to Zotero IOUtils.

#### Scenario: Research Bundle materializes a Windows Markdown source

- **WHEN** the Host-owned Research Bundle materializer reads a Markdown source or eligible image expressed as a Windows drive-slash path or standard local `file:` URL
- **THEN** every filesystem probe, read, and copy SHALL receive a Host-native path
- **AND** portable containment and output paths SHALL remain independent of the native path syntax.

#### Scenario: Local file URL reaches Product storage

- **WHEN** a workflow registers a Product local-file source using a local `file:` URL
- **THEN** Product storage SHALL normalize the source before existence checks and copy operations.

#### Scenario: Existence probe cannot parse or access a path

- **WHEN** path normalization fails or the platform existence primitive rejects the input
- **THEN** the Host file existence probe SHALL return `false`
- **AND** strict read, write, and copy operations SHALL continue to reject invalid inputs.

### Requirement: Platform-sensitive callers SHALL consume owned runtime seams

Production modules that need ordinary filesystem or general runtime/Window resolution SHALL consume `runtimePersistence` or `runtimeBridge`. Command policy, environment policy, and approved native workloads SHALL remain with their named owners and MUST NOT form a new generic runtime facade.

#### Scenario: Provider reads a managed file

- **WHEN** a production provider reads or writes ordinary managed content
- **THEN** it delegates filesystem adapter selection to runtime persistence

#### Scenario: Native workload needs a native object

- **WHEN** ZIP, SQLite, script loading, streaming transfer, picker, attachment creation, or an approved diagnostic requires native semantics
- **THEN** the named owner keeps a private internal seam and does not widen runtime persistence or Workflow Host with a native object

### Requirement: Platform subprocess SHALL normalize one-shot execution
The platform subprocess interface SHALL resolve the current host subprocess capability, execute one bounded command, and return normalized stdout, stderr, exit status, availability, timeout, and termination evidence across Node and Mozilla adapters. It MUST NOT expose the native process object to callers.

#### Scenario: Command exits normally
- **WHEN** a one-shot command writes stdout and stderr and exits
- **THEN** the caller receives both captured streams and the normalized exit result independent of the selected adapter

#### Scenario: No host adapter is available
- **WHEN** neither a supported Node nor Mozilla subprocess capability is available
- **THEN** the call returns the normalized unavailable outcome without attempting a caller-local fallback

#### Scenario: Command exceeds its bounded timeout
- **WHEN** a one-shot command does not finish before its caller-owned timeout
- **THEN** the platform seam performs bounded termination and returns timeout and termination evidence without claiming a normal exit

### Requirement: Windows one-shot execution SHALL remain hidden
One-shot execution on Windows SHALL avoid opening a visible console window when the selected host adapter supports hidden execution. Adapter selection SHALL use capability shape rather than an operating-system or Zotero-version string alone.

#### Scenario: Windows hidden adapter is available
- **WHEN** a one-shot command is launched in a Windows Zotero runtime with a compatible hidden-execution capability
- **THEN** the platform seam requests hidden execution and returns the same normalized result contract

### Requirement: Domain process lifecycle SHALL remain outside the one-shot seam
Command discovery, login environment parsing, ACP streaming and process-group lifecycle, WebSocket bridge supervision, installer/SkillRunner outcomes, and raw diagnostic enumeration SHALL remain owned by their existing modules. The one-shot seam SHALL accept resolved execution input and return process evidence only. Retired Synthesis Git Sync SHALL NOT be restored as a subprocess caller; WebDAV sync remains outside this seam.

#### Scenario: ACP transport starts a streaming process
- **WHEN** ACP requires pipe pumping, framing, process identity, or graceful close
- **THEN** ACP retains those behaviors and uses the platform seam only for any genuinely one-shot internal operation

### Requirement: One-shot subprocess cancellation SHALL preserve bounded cleanup

One-shot subprocess callers SHALL be able to cancel execution independently of timeout. Cancellation before launch SHALL avoid starting the process. Cancellation during launch or execution SHALL return a canceled result and request bounded termination, including termination of a process whose launch settles late.

#### Scenario: Execution is canceled

- **WHEN** a cancellation signal aborts an executing one-shot process
- **THEN** the caller SHALL receive a canceled result and available termination evidence within bounded cleanup.

#### Scenario: Launch finishes after cancellation

- **WHEN** cancellation wins before an asynchronous launch returns its process handle
- **THEN** the caller SHALL settle promptly
- **AND** the late process SHALL receive termination rather than becoming an unowned process.

### Requirement: One-shot subprocess failures SHALL retain captured partial output

One-shot subprocess execution SHALL preserve output already captured when timeout, cancellation or failure prevents pipe completion. Callers SHALL be able to request bounded output tails. Existing callers without an output bound SHALL retain complete-output behavior on normal completion.

#### Scenario: Pipe produces output then never closes

- **WHEN** stdout or stderr emits data and a later read remains pending beyond timeout or cancellation
- **THEN** the result SHALL contain the captured data despite the unfinished read.

#### Scenario: Caller limits output

- **WHEN** a caller requests a tail bound and output exceeds that bound
- **THEN** each output stream SHALL retain at most the requested number of characters from its tail.
