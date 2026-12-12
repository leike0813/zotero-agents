# MCP 서버

## 개요

MCP(Model Context Protocol) 서버는 Zotero 라이브러리와 Synthesis 기능을 40개 이상의 도구로 제공합니다. Claude Desktop, Cursor, VS Code 확장 등 MCP 클라이언트를 통해 Zotero 데이터에 접근할 수 있습니다.

MCP 서버는 Host Bridge와 기능 레지스트리를 공유하며 Streamable HTTP와 JSON-RPC 2.0을 사용합니다.

## 설정

Zotero → 설정 → Zotero Agents → Host Bridge → **타사 에이전트를 위한 MCP 서버 활성화**

이 체크박스로 서버를 켜거나 끕니다. 기본값은 켜짐입니다.

### 네트워크 및 요청 설정

| 설정 | 값 | 설명 |
|---------|-------|--------|
| 수신 주소 | Host Bridge 주소 | 기본값은 루프백입니다. LAN 모드에서는 Host Bridge에 설정한 주소에서 연결을 받습니다. |
| 출처 검사 | 기본값은 엄격 | LAN 접근을 끄면 루프백 출처만 허용합니다. |
| 요청 크기 제한 | 1 MB | 메모리 사용량을 제한합니다. |
| 쓰기 보호 | 활성화 | 쓰기 작업에는 승인이 필요합니다. |

## 보안

- **Bearer 토큰 인증**에는 현재 유효한 Host Bridge 세션 토큰 또는 마스터 토큰을 사용할 수 있습니다.
- 기본값은 로컬 연결만 허용합니다. 원격 접근은 Host Bridge의 **LAN 접근 활성화** 설정을 따릅니다.
- 기본 루프백 모드에서는 루프백 이외의 출처에서 온 요청에 403을 반환합니다.
- 요청 본문이 1 MB를 초과하면 413을 반환합니다.
- 도구 호출은 최대 9개까지 동시에 실행되며 실행 시간 제한은 45초입니다. 한도에 도달하면 추가 호출은 대기열에 넣지 않고 즉시 거절합니다.
- 도구가 5분 안에 세 번 실패하면 해당 도구의 실행을 60초 동안 중지합니다.

## MCP 클라이언트 연결

### 엔드포인트

```
http://127.0.0.1:<port>/mcp
```

기본 포트는 26570–26769 범위에서 무작위로 정합니다. **고정 포트 사용**을 켜면 지정한 포트를 사용합니다. LAN 모드에서는 고정 포트가 필요합니다. 실제 주소와 포트는 설정의 Host Bridge 엔드포인트에서 확인하세요.

### Claude Desktop 설정 예시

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

예시의 26570은 고정 포트의 초기값입니다. 설정에서 **고정 포트 사용**을 켜고 URL을 Host Bridge에 표시된 실제 엔드포인트로 바꾸세요. 지속적으로 사용할 토큰은 설정 → Host Bridge → **마스터 토큰 복사**에서 가져올 수 있습니다. 현재 유효한 Host Bridge 세션 토큰도 사용할 수 있습니다.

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
