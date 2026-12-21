# MCP Server

## Overview

MCP (Model Context Protocol) Server is an embedded protocol service that exposes your Zotero library and Synthesis capabilities as 40+ MCP tools. MCP-compatible clients (Claude Desktop, Cursor, VS Code extensions, etc.) can directly access Zotero data.

MCP Server shares the underlying Host Bridge capability registry but follows the MCP protocol specification (Streamable HTTP transport, JSON-RPC 2.0).

## Configuration

Zotero → Settings → Zotero Agents → Host Bridge → **Enable MCP Server**

A single checkbox toggles the server on/off. Enabled by default.

### 网络与请求设置

| 设置 | 值 | 原因 |
|---------|-------|--------|
| 监听地址 | Host Bridge 地址 | 默认仅回环；LAN 模式使用 Host Bridge 绑定地址 |
| 来源校验 | 默认严格 | 未启用 LAN 模式时仅接受回环来源 |
| 请求大小限制 | 1 MB | 内存保护 |
| 写入保护 | 已启用 | 所有写入操作都需要审批 |

## Security

- **Bearer Token 认证**：接受当前 Host Bridge session token 或 master token
- **默认仅回环**：远程访问跟随 Host Bridge 的**启用 LAN 访问**设置
- **来源校验**：默认回环模式下，非回环来源会以 403 被拒绝
- **1 MB 上限**：超出大小的请求体会以 413 被拒绝
- **并发处理**：最多同时运行 9 个工具处理器，运行超时为 45 秒；超出上限的调用会立即被拒绝，不会进入等待队列
- **Circuit breakers**: 3 failures in 5 minutes → tool paused for 60s

## Connecting MCP Clients

### Endpoint

```
http://127.0.0.1:<port>/mcp
```

默认情况下，端口会从 26570–26769 中随机分配。LAN 模式要求使用固定端口。如果启用了固定端口，请使用 Host Bridge 中配置的端口。实际地址和端口请查看首选项中的 Host Bridge 端点。

### Claude Desktop Configuration Example

```json
{
  "mcpServers": {
    "zotero-skills": {
      "type": "http",
      "url": "http://127.0.0.1:26570/mcp",
      "headers": {
        "Authorization": "Bearer <your-token>"
      }
    }
  }
}
```

此示例使用 26570，即固定端口设置的默认值。请在首选项中启用固定端口，并将 URL 替换为该处显示的实际端点。持久令牌可在首选项 → Host Bridge → **复制 Master Token** 中获取；也可以使用当前有效的 Host Bridge session token。

### Protocol Details

- Transport: Streamable HTTP (`POST /mcp`)
- Version: `2025-06-18`
- Server identity: `zotero-skills` / `"Zotero Agents Context Broker"` v0.4.0
- `GET /mcp` → 405 (only POST accepted)
- Requests without `id` → treated as notifications (no response)
- `id: null` → explicitly invalid

## Tool Inventory

<details>
<summary>All 40+ tools</summary>

### Read Tools

| Tool | Description |
|------|-------------|
| `get_current_view` | Current Zotero view info |
| `get_selected_items` | Currently selected item summaries |
| `search_items` | Search items (limit ≤ 50) |
| `list_library_items` | Paginated item listing |
| `get_item_detail` | Full item metadata |
| `get_item_notes` | List child notes |
| `get_note_detail` | Read note body (chunked, ≤16k chars per chunk) |
| `list_note_payloads` | List workflow payloads in a note |
| `get_note_payload` | Read one payload |
| `get_item_attachments` | List attachment manifests (no file bytes) |
| `prepare_paper_reading_context` | Aggregate metadata, notes, payloads, attachments for one paper |

### Write Tools (require approval)

| Tool | Description |
|------|-------------|
| `preview_mutation` | Preview a write operation without executing |
| `update_item_fields` | Update allowed fields on one item |
| `add_item_tags` | Add tags to one or more items |
| `remove_item_tags` | Remove tags |
| `create_child_note` | Create a child note |
| `update_note` | Update a note body |
| `create_markdown_note` | Create a note with rendered HTML + base64 markdown payload |
| `update_markdown_note` | Update an existing markdown-backed note |
| `ingest_paper` | Ingest a paper by DOI/arXiv/PMID/ISBN (with PDF attachment) |
| `add_items_to_collection` | Add items to a collection |
| `remove_items_from_collection` | Remove items from a collection |

### Diagnostic Tool

| Tool | Description |
|------|-------------|
| `get_mcp_status` | Service diagnostics: queue, circuit breakers, recent requests |

### Synthesis Tools

| Tool | Description |
|------|-------------|
| `topics.list` | List all topics |
| `topics.find_by_paper_ref` | Find topics by paper reference |
| `topics.get_context` | Get full topic context |
| `topics.get_review_input` | Assemble topic review package |
| `schemas.get` | Get schema definitions |
| `concepts.query` | Query the concept knowledge base |
| `citation_graph.query_cluster` | Query citation cluster |
| `citation_graph.get_overview` | Get graph overview |
| `citation_graph.get_slice` | Extract subgraph slice |
| `citation_graph.get_metrics` | Compute graph metrics (pagerank, foundation, frontier) |
| `citation_graph.rank_external_references` | Rank external references |
| `citation_graph.rank_library_papers` | Rank library papers |
| `library_index.get` | Paginated library index |
| `resolvers.resolve` | Resolve reference/topic resolvers |
| `reference_index.get` | Get reference index |
| `paper_artifacts.get_manifest` | Get artifact manifest |
| `paper_artifacts.read` | Read artifact content |
| `paper_artifacts.export_filtered` | Export filtered artifacts |
| `paper_artifacts.resolve_topic_digest` | Resolve topic digest |
| `insights.get_attention_queue` | Get attention queue |

</details>

## Write Protection

Write tools follow the same approval model as Host Bridge:

```
MCP client invokes write tool
  │
  ├── Bearer Token validated
  ├── Tool scope extracted
  ├── Approval check:
  │     ├── Read-only tool → execute immediately
  │     ├── Pre-approved write → execute immediately
  │     └── Approval needed → queue to Zotero UI
  └── Execute / Deny
```

Queue: max 50 pending approvals; >10 denied writes in 5 minutes → circuit breaker (disabled for 30s).

## Next Steps

- [Host Bridge](#doc/backends%2Fhost-bridge) — the underlying transport and CLI tool
- [Preferences](#doc/preferences) — view MCP Server settings
