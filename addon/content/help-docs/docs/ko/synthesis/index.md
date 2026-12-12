# Synthesis Workbench 개요

Synthesis Workbench는 Zotero Agents에서 제공하는 심층 문헌 분석 플랫폼입니다. 라이브러리를 구조화된 지식 네트워크로 변환하여 토픽 통합, 인용 분석, 개념 관리 및 제어된 어휘 관리를 지원합니다.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Synthesis Workbench Home" title="Synthesis Workbench Home" loading="lazy" /><figcaption>Synthesis Workbench Home</figcaption></figure>

## 열기 방법

1. **툴바 버튼** 또는 **메뉴**를 통해 Dashboard / Synthesis Workspace를 엽니다
2. Workspace Tab에서 **Synthesis** 뷰로 전환합니다

## 모든 서피스 (페이지)

Synthesis Workbench는 8개의 서피스로 구성되며, 각 서피스는 서로 다른 기능 뷰를 제공합니다:

| 서피스 | 기능 | 문서 |
|---------|----------|------|
| **홈** | 라이브러리 통계, WebDAV 동기화와 검색 서비스 상태, 인기 토픽을 확인합니다. | [상세](#doc/synthesis%2Fhome) |
| **주제** | 토픽 리스트 및 관리: 3가지 뷰 모드 (그래프 / 그리드 / 리스트), 토픽 생성 및 업데이트, 토픽 검색 및 정렬 | [상세](#doc/synthesis%2Ftopic-synthesis) |
| **개념** | 개념 지식 베이스 관리: 개념 / 의미 / 별칭 / 관계의 4계층 구조, 토픽 그래프와 리더에 오버레이 가능 | [상세](#doc/synthesis%2Fconcepts) |
| **그래프** | 인용 그래프 시각화 (force-directed / radial / component — 3가지 레이아웃), 토픽 필터링 및 노드/엣지 인터랙션 지원 | [상세](#doc/synthesis%2Findex-and-citation) |
| **인덱스** | 표준 참고문헌 인덱스: 논문 등록 뷰 (논문 리스트 + 인용 행 + 바인딩 상태), 표준 참고문헌 뷰 (검색 / 병합 / 리다이렉트 / 중복 제거) | [상세](#doc/synthesis%2Findex-and-citation) |
| **벡터 검색** | 논문과 토픽 섹션을 의미로 검색하고 게시된 인덱스의 내용과 유지 관리 작업을 확인합니다. | [상세](#doc/synthesis%2Findex-and-citation#vector-search) |
| **태그** | 제어된 태그 어휘 관리 + 자동 태그 제안 승인 | [상세](#doc/synthesis%2Ftags) |
| **검토** | 리뷰 허브: 3개의 서브 탭 — 인용 매치 리뷰 (바인딩 제안 수락/거절), 개념 리뷰, 토픽 그래프 관계 리뷰 | [상세](#doc/synthesis%2Freview) |

[토픽](#doc/synthesis%2Ftopic-synthesis)에서 상세 페이지를 열면 리더가 표시됩니다. 개요, 분류 체계, 주장, 비교, 향후 연구 방향, 문헌 범위, 참고문헌, 보고서의 여덟 섹션을 읽을 수 있습니다.

## 핵심 개념

### 데이터 저장 위치

항목, 메타데이터, 태그, 컬렉션, 노트, 첨부 파일, 기본 항목 관계의 원본은 Zotero 라이브러리에 있습니다. Synthesis는 여기서 파생한 인덱스와 검토 상태를 SQLite에 저장하고, 적용된 토픽 내용은 버전별 디렉터리에 보관합니다.

```text
zotero-agents/
├── state/
│   ├── zotero-agents.db
│   ├── synthesis.db
│   ├── synthesis.lock
│   └── native-webdav-state.json
├── data/
│   └── synthesis/
│       ├── topics/<topicPathId>/current/**
│       ├── sidecar/**
│       └── deleted/<deletedPathId>/current/**
└── runtime/
    └── synthesis/
        ├── webdav-sync/**
        └── service-runtime/current/**
```

영구 저장소의 루트는 `<Zotero Data>/zotero-agents/`입니다. `state/synthesis.db`에는 Sidecar의 산출물 기록, 표준 참고문헌과 연결 정보, 그래프 캐시, 검토 결정이 들어갑니다. 토픽을 읽을 때는 검증을 통과한 `data/synthesis/topics/<topicPathId>/current`만 사용합니다. 한 토픽의 검증이 실패해도 다른 토픽은 열 수 있습니다.

`data/synthesis/sidecar/`는 이전 데이터 이관, 명시적 내보내기, 동기화 준비, 진단에 쓰입니다. WebDAV는 영구 보관할 자료를 교환하며 실행 중인 SQLite 데이터베이스를 복제하지 않습니다.

전체 로컬 백업을 만들려면 Zotero를 종료한 뒤 데이터베이스와 토픽 파일이 들어 있는 `zotero-agents` 폴더를 포함해 Zotero 데이터 디렉터리를 복사하세요. 이 디렉터리 밖에 저장된 링크 첨부 파일은 별도로 백업하세요.

### Reference Sidecar

Reference Sidecar는 각 논문에 첨부된 아티팩트의 인덱스입니다. Workflow가 문헌 항목을 처리하여 다이제스트, 참고문헌 리스트 및 인용 분석을 생성하면, 이러한 아티팩트는 구조화된 노트(Zotero Notes) 형태로 항목에 첨부됩니다. Sidecar 시스템은 이 노트를 스캔하여 아티팩트 상태(완전 / 부분 / 누락)를 인덱스에 기록합니다.

**Sidecar 스캔 주기:** Sidecar는 다음 시점에 스캔이 트리거됩니다:

- Workflow 실행이 완료되고 아티팩트가 기록된 후
- 명시적인 sidecar 새로 고침 작업이 트리거되었을 때
- 시스템이 시작 시 오래된 sidecar 데이터를 감지했을 때

**아티팩트 유형:**

| 아티팩트 | 설명 |
|----------|-------------|
| `digest` | 논문 다이제스트 (Markdown) |
| `references` | 참고문헌 리스트 (JSON) |
| `citation_analysis` | 인용 분석 보고서 (JSON) |

Sidecar 데이터는 Canonical Reference Index의 주요 입력으로 사용됩니다. 시스템은 references 아티팩트에서 인용 레코드를 추출하여 표준 참고문헌을 설정한 뒤, 라이브러리 항목과의 매칭 및 바인딩을 시도합니다.

### 데이터 흐름

```text
Zotero 라이브러리
├─ 문헌 분석·심층 읽기 → 산출물 노트(요약·참고문헌·인용 분석) → Reference Sidecar 스캔
│  └─ state/synthesis.db → 표준 참고문헌과 연결, 인용 그래프와 검토 상태, 개념·토픽 그래프·태그 보기
├─ 토픽 적용 → data/synthesis/topics/<topicPathId>/current/** → 토픽 목록과 리더
├─ 선택한 논문과 토픽의 내용 → 벡터 검색 인덱스
└─ 영구 보관 자료 ← WebDAV 동기화 → 원격 컬렉션
```

## 사전 요구 사항

워크벤치를 열어 현재 라이브러리를 확인할 수 있습니다. 종합 워크플로를 실행하려면 [공식 워크플로 패키지](#doc/installation)를 설치하고 워크플로 설정에서 호환되는 백엔드를 선택하세요. 벡터 검색에는 별도의 임베딩 연결과 인덱스를 사용합니다.

## 다음 단계

- [논문과 토픽을 의미로 검색](#doc/synthesis%2Findex-and-citation#vector-search)
- [임베딩 연결과 색인 대상 설정](#doc/preferences#vector-retrieval)
- [홈 대시보드](#doc/synthesis%2Fhome) — 라이브러리 개요 및 동기화 상태 확인
- [태그 관리](#doc/synthesis%2Ftags) — 제어된 태그 어휘 관리
- [인덱스 & 인용 그래프](#doc/synthesis%2Findex-and-citation) — 참고문헌 인덱싱 및 인용 네트워크 알아보기
- [토픽 통합 생성](#doc/synthesis%2Ftopic-synthesis) — 토픽 분석 생성
- [리뷰 허브](#doc/synthesis%2Freview) — 인용 매치, 개념 및 토픽 그래프 제안 리뷰
- [개념 지식 베이스](#doc/synthesis%2Fconcepts) — 핵심 개념 관리
- [WebDAV 동기화](#doc/synthesis%2Fwebdav-sync) — 영구 데이터 동기화 구성
