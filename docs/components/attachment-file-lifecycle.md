# Attachment File Lifecycle

This document maps ownership for ordinary Zotero file attachments from input
through stored content and sync. It complements the capability contract in
`zotero-host-capability-broker-ssot.md`; note images and note payloads use
separate contracts.

## Ingress and ownership

| Input                                               | Preparation owner                                                                                                                                     | Result                                                                                              |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Host Bridge upload                                  | Host Bridge file registry owns a private, unique upload directory under `runtime/tmp/host-bridge-uploads/`; attachment mutation takes an upload lease | `attachments.create` stages the upload and imports it into Zotero storage                           |
| Host Bridge URL attachment                          | Host Bridge mutation owner validates the URL and creates the Zotero URL item                                                                          | `linked_url` attachment; there are no uploaded file bytes to transfer                               |
| Downloaded stored URL                               | Native attachment owner pins the managed download, then the shared prepared-file owner stages its bytes                                               | `stored_url` ingress creates a permanent stored file; download cleanup releases temporary ownership |
| Workflow local path                                 | Workflow Host prepared-file owner and the shared stored-attachment stager                                                                             | Validated main file and companions are staged, then imported or used for stored replacement         |
| Workflow resource reference                         | Workflow resource adapter resolves the trusted source; the same prepared-file owner and stager handle it                                              | Same stored-file, portable-name, companion, and cleanup rules as a local path                       |
| Zotero's native file import                         | Zotero attachment APIs and storage own the import                                                                                                     | Native stored attachment lifecycle and configured Zotero sync                                       |
| Registered attachment or workflow-artifact download | Host Bridge file registry exposes a read handle to an existing source                                                                                 | Download expiry removes the handle only; the Zotero or workflow-owned source remains in place       |
| Note image                                          | Workflow note-image preparation and the note mutation path                                                                                            | Embedded image owned by the note operation, not an ordinary file attachment import                  |
| Note payload                                        | Note payload mutation and persistence path                                                                                                            | Payload remains part of the note contract, not a file attachment or upload-directory entry          |

Host Bridge upload display names, target filenames, and storage paths are
separate values. The display name supplies the default attachment title and,
when no target filename is given, the input to portable physical-name
normalization. The imported descriptor also supplies default content type.
An explicit target filename selects the physical main filename; an explicit
title remains the display title independently. Opaque file IDs and private
upload paths never become stored filenames.

Generated physical main names also fit the complete staging directory's
remaining path budget. A shortened name is rechecked for reserved-device names,
and the display title remains unchanged. Companion paths are never shortened:
all source and destination budgets are validated before staging starts.
Upload, download, and prepared-file staging directories are reserved exclusively;
failed reservation does not authorize removal of a pre-existing directory.
Long ordinary input paths are read through the shared native adapter. Preparation
uses the shared compatible-directory reservation, including system-temporary
fallback when the managed root is too deep. Its owned copy preserves companion
relative paths; display metadata remains independent. Compatible reservations
participate in temporary usage and in-use cleanup protection.

New file attachments are imported as stored files with their complete
companion set. `attachments.create` may create a `linked_url` URL attachment;
it does not create `linked_file` attachments. Existing linked files remain
readable and are not converted automatically.

## Temporary ownership and cleanup

Preparation scopes hold runtime temporary ownership while staged input may be
read and while stored mutation or recovery may still need its files. A Host
Bridge upload lease pins upload bytes across approval and execution even when
the handle's expiry time passes. Runtime temporary-category cleanup reserves
exclusive admission and reports the category as in use while any attachment
scope or upload lease owns temporary content; it cannot race an active owner
and delete its input.

The upload registry deletes only files and directories it created. A download
handle that refers to a library attachment or workflow artifact never owns or
deletes that source. Release preparation ownership only after staging cleanup
or mutation recovery reaches its terminal result.

Research Bundle materialization stages notes and their images in note order.
When a stage fails, no later sibling stage starts; the materializer attempts
resource cleanup and returns the original materialization error. A cleanup
failure is recorded as a separate `research-bundle` diagnostic and does not
replace that primary error.

Extracted archive files are owned temporary copies. Their permissions are set
to owner read/write after native extraction so archive read-only attributes
cannot prevent Windows cleanup; source archives and library files retain
their original permissions.

## Workflow outputs beside their source

Package-specific workflows own output names and adjacent-file semantics. They
resolve an exact adjacent path before accepting a unique stored-filename match,
reject ambiguous candidates before writing, and stage the complete new output
set before promotion. Reruns overwrite only the workflow's output paths.
Confirmed failures restore previous outputs; uncertain attachment outcomes
retain recovery material.

MinerU reserves a short sibling directory with fixed internal Markdown, image,
and backup names. It preflights final and recovery files, directories, and old
image descendants before moving any previous output. Translation and deep
reading share the same short, exclusive adjacent-text transaction. Failure
during staging leaves existing outputs intact; rollback reverses only confirmed
owned moves. An uncertain native move retains recovery material instead of
inferring ownership from a target's existence.

Translation outputs keep their source-tree image paths in Markdown and alignment
data. Stored translation attachments include those referenced local images as
companions, so moving the output into Zotero storage preserves readable image
references. Creation and replacement use the same complete companion set.

For these workflows, a new result is imported as a stored attachment. If an
existing result is a linked-file attachment to the exact adjacent output, the
workflow updates that source-adjacent file and reuses the existing linked
attachment without converting it. This package-owned adjacent update does not
make linked-file creation or native linked-file replacement generally
available.

Before dispatching native stored import, the native owner checks the destination
under Zotero's eight-character attachment storage key, the main file, companions,
and the longest native fulltext cache name including its atomic `.tmp` suffix.
The returned storage location is checked again before copying companions.
Replacement preflights new storage paths and backup budgets before old content
is moved. Native plugin I/O capability does not prove the capabilities of
Zotero's attachment, fulltext or sync consumers. Their destination budgets remain
independent; an insufficient destination fails without changing Windows settings
or silently renaming an existing attachment target.

## Stored replacement and file sync

Before moving the old directory, the native owner copies private Workspace
staging into an exclusive `runtime/tmp/workflow-attachment-import` directory
and verifies the complete file set against the prepared digest. Staging already
in that category is reused. If a custom runtime root and Zotero storage are on
different Windows drives or shares, replacement fails before the backup move.

Stored replacement compares the complete main-plus-companion content set and
leaves identical content and sync state untouched. A changed set marks the
attachment `to_upload`, including when only a companion changes. It advances
the main file's modification time so Zotero's native second-precision file
comparison observes the update, while preserving the last-synchronized hash
and time used to detect remote conflicts. The normal Zotero sync path performs
remote comparison; replacement never forces an upload over remote evidence.

After a successful rollback the Broker reports `failed`. A backup cleanup
failure reports `repair_required` with the attachment reference. An uncertain
native outcome remains `unknown` and requires reconciliation.

## Runtime file transfer

XPC reads and copies keep their transfer slot until the native async stream
reports its stop callback, and that callback owns settlement. It closes the
source input and the input stream on the read path; the native copier closes
its output sink. A read failure cancels the pump and an abort cancels the
copier; when the native cancel call throws, the implementation closes the pipe
or sink to request termination and still waits for the stop callback instead
of settling early. The first read error or abort error takes precedence over
the native stop status and over close errors; a read-side close failure becomes
the transfer failure when no earlier failure exists. Repeated cancellation and late
callbacks settle the transfer once. If native async startup fails, every
stream already acquired is closed before the transfer rejects.

## Existing temporary linked files

The older issue #57 flow could create linked-file attachments pointing into a
temporary Bridge upload directory. These files are neither migrated nor
deleted automatically. If a source is missing, restore it from a backup or its
original location and use Zotero's native locate action first. Then use
**Tools → Manage Attachments → Convert Linked Files to Stored Files…**. The
native converter creates a stored copy under a new attachment key and moves
child annotations and embedded-image attachments, and copies item relations
before removing the old item. Other references to the old key are not
guaranteed to remain valid in every context. Subsequent file sync depends on
the user's Zotero file-sync and WebDAV configuration and may not happen
immediately.
