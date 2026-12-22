# Design

## Context

The broker checks DNS and the connected peer on each hop. An address in 198.18.0.0/15 alone cannot establish that a proxy is trusted.

## Goals / Non-Goals

Support proxy users across brokered search, fetch and HTTP MCP. Keep ordinary model SDK connections on their current transport and preserve explicit private-network approvals.

## Decisions

Persist a default-off boolean in plugin preferences. Apply it only to public HTTPS hostnames with benchmark-range DNS evidence. A synthetic peer must match that evidence. Revalidate redirects. Preserve stronger private and metadata decisions in mixed results. Remove the Exa field from the effective source without changing other saved sources.

## Risks / Trade-offs

The range can also identify real benchmark hosts. Require user opt-in and retain normal TLS checks. No system DNS edits or automatic retries.
