<!-- hero banner -->
<p align="center">
  <img src="assets/poster.png" alt="Zotero Agents" width="600" />
</p>

<p align="center">
  <img src="addon/content/icons/icon_full.png" alt="Zotero Agents" width="96" />
</p>

<h1 align="center">Zotero Agents</h1>

<p align="center">
  <a href="https://github.com/leike0813/zotero-agents/releases"><img src="https://img.shields.io/github/v/release/leike0813/zotero-agents?style=flat-square" alt="GitHub 릴리스" /></a>
  <img src="https://img.shields.io/badge/Zotero-7|9|10-CC2936?style=flat-square&logo=zotero&logoColor=white" alt="Zotero 7/9/10" />
  <a href="https://github.com/leike0813/zotero-agents/blob/main/LICENSE"><img src="https://img.shields.io/github/license/leike0813/zotero-agents?style=flat-square" alt="AGPL-3.0" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Rust-Native_Sidecar_%26_CLI-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README-zhCN.md">简体中文</a> ·
  <a href="README-zhTW.md">繁體中文</a> ·
  <a href="README-jaJP.md">日本語</a> ·
  <a href="README-frFR.md">Français</a> ·
  <a href="README-de.md">Deutsch</a> ·
  <a href="README-esES.md">Español</a> ·
  <a href="README-ptBR.md">Português</a> ·
  <strong>한국어</strong> ·
  <a href="README-itIT.md">Italiano</a> ·
  <a href="README-ruRU.md">Русский</a> ·
  <a href="https://leike0813.github.io/zotero-agents/">문서</a> ·
  <a href="https://github.com/leike0813/zotero-agents">GitHub</a> ·
  <a href="https://gitee.com/leike0813/zotero-agents">Gitee</a>
</p>

> **저장소 이력:** Zotero Agents의 이전 이름은 **Zotero Skills**입니다. 구 저장소는 과거 릴리스와 마이그레이션 기록을 위해 https://github.com/leike0813/Zotero-Skills 에 그대로 남아 있습니다.

---

<p align="center">
  <strong>당신의 Zotero 라이브러리를 AI 에이전트가 구동합니다.</strong><br/>
  <sub>문헌 검색, 읽기, 큐레이션, 종합, 글쓰기 준비를 감사 가능하고 재사용 가능한 연구 지식으로 전환합니다.</sub>
</p>

<p align="center">
  <a href="https://leike0813.github.io/zotero-agents/getting-started">
    <img src="https://img.shields.io/badge/빠른_시작-4단계-2ea44f?style=for-the-badge" alt="빠른 시작" />
  </a>
  &nbsp;
  <a href="https://github.com/leike0813/zotero-agents/releases">
    <img src="https://img.shields.io/badge/다운로드-최신_Release-0366d6?style=for-the-badge" alt="다운로드" />
  </a>
</p>

---

Zotero Agents는 AI 에이전트를 Zotero 안으로 직접 불러와 엔드투엔드 연구 워크벤치로 만들어 줍니다. 논문은 더 이상 서로 단절된 PDF로 남지 않습니다. 모든 정독, 인용 매칭, 태그 결정, 주제 검토가 구조화되고 검사 가능한 증거로 라이브러리 안에 축적됩니다.

연구 판단은 당신이 계속 맡고, 에이전트가 무거운 작업을 처리합니다. **문헌 분석**을 실행하면 구조화된 요약, 참고문헌 표, 인용 분석, 논문 점수를 한 번에 생성합니다. **문헌 검색 및 수집**으로 후보 논문을 탐색·필터링하고 승인 후 추가하며, 라이브러리 규칙에 맞춰 태그를 정규화하고 서지 메타데이터를 복구합니다. **문헌 정독**을 열면 상호작용형 HTML 정독 뷰를 볼 수 있고, **주제 플래너**와 **주제 종합**으로 기초 연구, 경쟁 방법, 미해결 격차를 구조화된 보고서와 발표 슬라이드로 정리합니다.

플러그인은 네 개의 하위 시스템으로 구동됩니다:

| 🔧 | 💬 | 🔬 | 🔌 |
|:--:|:--:|:--:|:--:|
| **플러그인형 워크플로** | **어시스턴트 사이드바 및 워크스페이스** | **Synthesis Workbench** | **Host Bridge 에코시스템** |
| 플러그인 셸과 분리되어 독립적으로 설치되는 워크플로 패키지로, 내장 Agent, ACP, Skill-Runner, HTTP 및 로컬 단계를 지원합니다 | 내장 Agent 또는 ACP를 통해 실시간 라이브러리 컨텍스트로 에이전트와 대화하고, 스킬 실행을 모니터링하며, 그룹화된 모델을 전환하고, 쓰기 작업을 승인합니다 | 인용 그래프, 캐노니컬 참고문헌, 개념, 태그, 주제 보고서/슬라이드 및 선택적 벡터 검색을 위한 Rust 기반 네이티브 사이드카 | `zotero-bridge` CLI, MCP 서버, 번들 Library Agent 스킬, 외부 자동화를 위한 Hermes Librarian 프로필 |

---

## 빠른 탐색

| 원하는 작업 | 시작 지점 |
| --- | --- |
| 첫 워크플로를 설치하고 실행하고 싶습니다 | → [4단계 빠른 시작](#4단계-빠른-시작) |
| 논문을 처리하고 싶습니다 (요약, 점수, 번역, 정독) | → [핵심 워크플로](#핵심-워크플로) · [전체 공식 워크플로 카탈로그](#전체-공식-워크플로-카탈로그) |
| 인용 그래프, 개념, 벡터 검색, 주제 검토를 구축하고 싶습니다 | → [Synthesis Workbench](#synthesis-workbench) |
| Zotero 안에서 라이브러리에 대해 에이전트와 대화하고 싶습니다 | → [어시스턴트 워크스페이스 및 사이드바](#어시스턴트-워크스페이스-및-사이드바) |
| 외부 에이전트(CLI, MCP, Library Agent, Hermes)를 연결하고 싶습니다 | → [Host Bridge, MCP 및 외부 에이전트](#host-bridge-mcp-및-외부-에이전트) |
| 에이전트 엔진과 토큰 비용을 비교하고 싶습니다 | → [AI 엔진 및 비용](#ai-엔진-및-비용) |
| 아키텍처를 이해하거나 기여하고 싶습니다 | → [아키텍처 개요](#아키텍처-개요) · [개발자 문서](#개발자-문서) |
| 전체 사용 매뉴얼(9개 언어)을 읽고 싶습니다 | → [문서 사이트](https://leike0813.github.io/zotero-agents/) |

---

## 설치 및 시스템 요구 사항

### 시스템 요구 사항

- [Zotero 7, 9 또는 10](https://www.zotero.org/download/) (`≥ 7.0`)
- **내장 Agent(권장)**: Zotero 안에서 ChatGPT 요금제 또는 모델 서비스 API 키를 직접 사용하며 로컬 Agent CLI나 별도 백엔드 서비스가 필요 없습니다
- **ACP 백엔드(선택)**: 로컬에 설치된 ACP 호환 에이전트 CLI, 또는 `npx`로 실행되는 프리셋을 위한 Node.js/npm
- **Skill-Runner 백엔드(선택)**: 실행 중인 [Skill-Runner](https://github.com/leike0813/Skill-Runner) 인스턴스 (Docker 권장)
- **MinerU PDF 파싱(선택)**: [MinerU](https://mineru.net) API 토큰 (또는 자체 호스팅 호환 HTTP 엔드포인트)

> **Zotero 버전 지원:** 프로덕션 매니페스트는 Zotero 7부터 10까지를 대상으로 합니다. 자동화된 실제 호스트 게이트는 Windows x64 및 Linux x64에서 고정된 대표 릴리스인 **7.0.32**, **9.0.6**, **10.0.1**을 검증합니다. macOS Intel과 Apple Silicon은 정식 XPI Zotero 10 스모크 검사를 비차단 증거로 실행합니다. 대표 버전 게이트는 모든 과거 패치 릴리스가 아니라 해당 정확한 빌드를 검증합니다.
>
> 개발 버전의 매니페스트는 Zotero 11을 허용합니다. 11.0.1 실기 검증은 아직 끝나지 않았습니다. 배포된 플러그인과 공식 워크플로에는 여전히 Zotero 10 이하가 필요합니다.

### 백엔드 유형

| 백엔드 유형 | 권장 | 사용 사례 | 설정 |
| --- | --- | --- | --- |
| **내장 Agent** | 🥇 최우선 | Zotero에서 ChatGPT 요금제 또는 모델 서비스 API 키를 연결해 로컬 CLI 없이 대화와 지원 워크플로에 사용합니다 | `Zotero → 설정 → Zotero Agents` → **내장 Agent 설정 열기**(또는 백엔드 관리자 → Built-in Agent) |
| **ACP** | 외부 옵션 | **38개 내장 프리셋**(OpenCode, Codex, Claude Code, Gemini CLI, Hermes, Qwen Code, Copilot, Kilo, Cursor 등)을 통해 로컬 에이전트 CLI에 직접 연결하며, 선택적으로 `npx` 관리 캐시와 격리 환경을 사용합니다 | 백엔드 관리자 → ACP → **프리셋에서 추가** |
| **Skill-Runner (Docker)** | 상주 외부 옵션 | Zotero 수명 주기와 분리된 상주 백그라운드 서비스로, LAN 공유를 지원합니다 | Docker Compose로 배포한 뒤 백엔드 관리자에서 Base URL 추가 |
| **Skill-Runner (로컬 원클릭)** | 로컬 대안 | Zotero와 함께 시작·종료되며, Zotero를 닫으면 실행 중인 작업이 종료됩니다 | 환경설정에서 원클릭 배포 |

> 내장 Agent는 ChatGPT 요금제 또는 모델 서비스 API 키를 사용하므로 각 제공업체의 사용 규칙이 적용됩니다. 설정이 거의 또는 전혀 필요 없는 두 가지 내장 백엔드 유형도 있습니다: **일반 HTTP**(**MinerU** 같은 HTTP API 워크플로에서 사용하며 `MinerU Official` 프리셋 내장)와 **Pass-Through**(노트 내보내기/가져오기, 번들 전송, 태그 감사 같은 순수 로컬 작업).

---

## 4단계 빠른 시작

### 1️⃣ 플러그인 설치

[Releases](https://github.com/leike0813/zotero-agents/releases)에서 `.xpi` 파일을 다운로드 → Zotero `도구` → `부가기능` → ⚙️ → `파일로부터 부가기능 설치…` → Zotero 재시작.

### 2️⃣ 공식 워크플로 패키지 설치

플러그인은 하드코딩된 비즈니스 로직이 없는 실행 셸로 제공됩니다. 설정 직후 공식 콘텐츠 패키지를 설치하세요:

- Zotero 항목을 마우스 오른쪽 버튼으로 클릭 → `Zotero Agents` → **공식 워크플로 패키지 설치**
- 또는 `Zotero → 설정 → Zotero Agents`에서 언제든 설치/업데이트

공식 패키지는 세 가지 릴리스 채널(`stable` / `beta` / `dev`)로 독립 배포되며, 플러그인은 시작 시 패키지 업데이트를 자동으로 확인합니다.

### 3️⃣ 백엔드 구성

**옵션 A — 내장 Agent(권장)**

`Zotero → 설정 → Zotero Agents` → **내장 Agent 설정 열기**(또는 `도구 → 백엔드 관리자 → Built-in Agent`)를 엽니다. **ChatGPT 요금제 사용**을 선택해 브라우저 로그인과 요금제 확인을 마치거나, **모델 서비스 API 키 사용**을 선택해 서비스와 API 키를 저장합니다. 필요하면 모델을 추가하고 대화 및 Skill Run 기본 모델을 선택한 뒤 설정을 닫습니다. 로컬 Agent CLI는 필요 없습니다.

**옵션 B — 외부 ACP 에이전트 연결**

`도구` → `백엔드 관리자` → **ACP** 탭 → **프리셋에서 추가** → 에이전트 선택(예: OpenCode, Codex, Claude Code, Gemini CLI, Kilo Code) → 원하면 `Use npx` 또는 `Isolated environment` 토글 → **저장**.

**옵션 C — MinerU를 PDF → Markdown으로 구성(선택, 권장)**

[mineru.net](https://mineru.net)에서 가입해 API 토큰 발급 → `도구` → `백엔드 관리자` → **일반 HTTP** 탭 → **프리셋에서 Generic HTTP Profile 추가** → `MinerU Official` 선택 → 토큰 붙여넣기 → **저장**.

**옵션 D — Docker Skill-Runner(백그라운드 상주 실행용)**

[Docker 상주 배포 가이드](https://leike0813.github.io/zotero-agents/backends/skill-runner#recommended-docker-persistent-deployment)를 따른 뒤, 백엔드 관리자의 **SkillRunner** 탭에서 인스턴스 Base URL을 추가하세요.

### 4️⃣ 첫 대화와 워크플로 시작

도구 모음 또는 `도구 → 사이드바 열기`에서 사이드바를 열고 **대화** 레인에서 **Zotero Agent**에게 현재 항목이나 라이브러리에 대해 질문하세요. 사용 가능한 모델이 없으면 **설정**을 클릭해 내장 Agent 설정을 엽니다.

그다음 논문(또는 Markdown 첨부 파일)을 마우스 오른쪽 버튼으로 클릭 → `Zotero Agents` → **문헌 분석**을 실행하세요. 제출 전에 실행 설정에서 백엔드와 모델을 확인하세요. 백엔드를 명시적으로 선택하지 않은 경우 내장 Agent를 지원하는 워크플로는 사용 가능한 모델이 있으면 이를 우선 사용하며, 저장되었거나 명시적으로 선택한 외부 백엔드도 계속 사용할 수 있습니다. 사용 가능한 모델이 없으면 워크플로 안에서 설정을 열고 구성한 뒤 돌아와도 저장하지 않은 초안이 유지됩니다. 실행이 끝나면 항목 아래에 네 개의 구조화된 노트가 나타납니다: **요약**, **참고문헌**, **인용 분석**, **논문 점수**.

> 전체 온보딩 안내: [시작 가이드](https://leike0813.github.io/zotero-agents/getting-started).

---

## 핵심 워크플로

Zotero 컨텍스트 메뉴 또는 Dashboard에서 실행하는 일상 워크플로:

| 워크플로 | 기능 | 실행 방법 |
| --- | --- | --- |
| **문헌 분석** ⭐ | **요약**, **참고문헌**, **인용 분석**, **논문 점수** 노트를 생성하며, 선택적으로 태그 정리기로 연계 실행됩니다 | 논문 / `.md` 우클릭 → `문헌 분석` |
| **문헌 해설** | 출처 증거, 인라인 인용, 명시적 불확실성 플래그를 바탕으로 하는 다중 턴 논문 Q&A로, 요청 시 학습 노트를 저장합니다 | 논문 우클릭 → `문헌 해설` |
| **문헌 정독** | 섹션 분석, 개념, 인용 및 선택적 라이브러리 보강을 포함한 독립 실행형 상호작용 HTML 정독 문서를 생성합니다 | 논문 우클릭 → `문헌 정독` |
| **문헌 번역** | 용어집 제어와 품질 게이트를 적용해 구조를 유지하면서 학술 논문을 번역합니다 | 논문 우클릭 → `문헌 번역` |
| **문헌 메타데이터 정리** | 식별자와 학술 검색 증거를 사용해 서지 메타데이터를 감사하고 복구합니다 | 항목 우클릭 → `문헌 메타데이터 정리` |
| **문헌 검색 및 수집** | 학술 소스를 검색하고 사용자 검토로 후보를 필터링한 뒤 승인된 논문을 Zotero에 수집합니다 | Dashboard → `문헌 검색 및 수집` |
| **태그 초기화 / 정리 / 감사** | 통제 태그 어휘를 구축하고, 항목별 태그를 추론/정규화하며, 라이브러리 전체의 태그 준수를 감사합니다 | Dashboard / 항목 우클릭 |
| **주제 플래너 및 주제 종합** | 라이브러리 주제를 점진적으로 계획하고 3단계 종합 파이프라인(준비 → 핵심 보강 → 최종화)을 실행하며, 논문이 바뀌면 주제를 갱신합니다 | Dashboard → `주제 플래너` / `주제 종합 생성` 또는 `주제 종합 갱신` |
| **원고 문헌 프레이밍 및 연구 번들** | 서론 / 관련 연구 LaTeX 초안을 생성하거나 보고서, 출처, 증거를 담은 휴대용 연구 패키지를 내보냅니다 | Dashboard → `원고 문헌 프레이밍` / `연구 번들 내보내기` |
| **MinerU PDF 파싱** | PDF 첨부 파일을 구조화된 Markdown + 추출 이미지로 변환합니다 | PDF 우클릭 → `MinerU` |
| **노트 및 문헌 번들 전송** | 편집 가능한 Markdown 노트를 내보내기/가져오거나, 상위 항목·첨부 파일·노트·페이로드를 ZIP으로 Zotero 인스턴스 간에 이동합니다 | 항목 우클릭 / 워크플로 메뉴 |

> **생성된 노트에 대하여:** 문헌 분석 노트는 항목과 함께 저장된 구조화된 페이로드에서 렌더링됩니다. 노트 HTML을 직접 편집해도 기본 페이로드는 업데이트되지 않습니다. 둘을 동기화하려면 **노트 내보내기** → Markdown 편집 → **노트 가져오기**를 사용하세요.

<p align="center">
<table>
<tr>
<td width="33%" align="center"><img src="assets/literature-analysis_digest.png" alt="요약 노트" width="100%" /><br/><sub>요약 — 논문 초록</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_references.png" alt="참고문헌 노트" width="100%" /><br/><sub>참고문헌 — 서지 정보</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_citation-analysis.png" alt="인용 분석 노트" width="100%" /><br/><sub>인용 분석 — 인용 인사이트</sub></td>
</tr>
</table>
</p>

---

## 권장 연구 흐름

원시 PDF에서 구조화된 리뷰까지, 다음 단계를 순서대로 실행하세요:

### 1. 통제 어휘 정의

**태그 초기화**로 시작하면 이후 분석 실행이 일관된 분류 체계에 논문을 매핑합니다:

```text
Dashboard → 태그 초기화 → 에이전트와 대화형으로 도메인 태그 어휘 정의
```

### 2. 문헌 수집·정리·분석

**문헌 분석**은 모든 하위 종합 기능에 공급되는 구조화된 산출물을 만듭니다:

```text
PDF 추가 (또는 문헌 검색 및 수집으로 일괄 발굴)
  → 항목 우클릭 → 문헌 메타데이터 정리 (선택적 메타데이터 정리)
  → PDF 우클릭 → MinerU (최상의 추출 품질을 위해 PDF → Markdown)
  → 논문 우클릭 → 문헌 분석
     ├── 요약 + 참고문헌 + 인용 분석 + 논문 점수
     └── 활성화된 경우 태그 정리기 자동 실행
```

### 3. 인용 해석 및 인용 그래프 구축

논문 배치를 분석한 뒤:

```text
Synthesis Workbench → 인덱스
  → 참고문헌 사이드카 새로고침 및 고급 매칭 실행 (인용 중복 제거)
  → 검토를 열어 불확실한 매칭을 승인 또는 거부한 뒤 결정 적용
  → 그래프를 열어 인용 네트워크, PageRank, 프런티어 점수 확인
```

### 4. 주제 계획 및 종합

분석된 코퍼스를 주제로 조직하고 심층 종합 보고서를 생성합니다:

```text
Dashboard → 주제 플래너 (선택: 라이브러리를 계획 주제 및 주제 그래프 관계로 클러스터링)
  → Dashboard → 주제 종합 생성 (새 논문이 도착하면 주제 종합 갱신)
  → 에이전트가 준비 → 핵심 보강 → 최종화 실행
  → Synthesis Workbench → 주제 → 리더 / Topic Slides 열기
```

<p align="center">
  <img src="assets/topic-synthesis_overview.png" alt="주제 종합 — 개요 페이지" width="640" />
</p>

### 5. 연구 산출물 초안 작성 또는 패키징

```text
분석된 논문 및 주제 선택
  → Dashboard → 원고 문헌 프레이밍 → LaTeX 서론 및 관련 연구 초안 생성
  → 또는 연구 번들 내보내기 실행 → 보고서, 메타데이터, 원본 증거를 담은 독립형 번들 내보내기
```

### 더 많은 시나리오

<details>
<summary><b>논문 한 편에 대해 깊이 질문하기 — 문헌 해설</b></summary>

논문 우클릭 → `문헌 해설`. 사이드바에 소스 증거와 명시적 불확실성 플래그를 기반으로 답하는 상호작용 세션이 열립니다. 작업을 마치면 에이전트에게 세션을 학습 노트로 저장하도록 요청하세요.

</details>

<details>
<summary><b>실시간 라이브러리 컨텍스트로 자유 대화 — ACP Chat</b></summary>

항목을 하나 이상 선택 → 사이드바의 **ACP Chat** 탭 열기 → 구성된 ACP 백엔드와 모델 선택 → 선택한 항목 또는 더 넓은 라이브러리를 대상으로 질문. Host Bridge가 구조화된 컨텍스트를 자동으로 제공합니다.

</details>

<details>
<summary><b>논문과 주제 전반의 시맨틱 및 하이브리드 검색 — 벡터 검색</b></summary>

`설정 → Zotero Agents`에서 임베딩 제공자 구성(6개 프로토콜, OpenAI 호환 서비스와 로컬 Qwen3 모델을 포함한 13개 프리셋) → `Synthesis Workbench → 벡터 검색` 열기 → 벡터 인덱스를 구축하고 논문이나 주제 섹션을 시맨틱하게 검색합니다.

</details>

<details>
<summary><b>컬렉션 큐레이션 및 태그 준수 감사</b></summary>

**컬렉션 수집기**로 라이브러리 논문을 컬렉션의 시맨틱 범위에 맞게 사람 검토와 함께 매칭하고, 언제든 **태그 감사**를 실행해 메타데이터를 수정하지 않고 라이브러리 전체의 어휘 준수를 점검하세요.

</details>

---

## 전체 공식 워크플로 카탈로그

<details>
<summary>공식 워크플로 21개 + Debug Probe 모두 펼치기</summary>

Skill-Runner 계약을 사용하는 워크플로는 **내장 Agent, ACP 또는 Skill-Runner 백엔드**에서 실행할 수 있습니다. 제출 전에 워크플로 실행 설정에서 백엔드, 모델, 모드를 선택하세요. 아래 백엔드 열은 각 워크플로의 외부 옵션을 나열합니다.

### 문헌 처리

| 워크플로 | 백엔드 | 설명 |
| --- | --- | --- |
| **문헌 분석** ⭐ | `ACP / Skill-Runner` | 요약, 참고문헌, 인용 분석, 논문 점수 노트를 생성하며, 선택적으로 태그 정리기로 연계 실행됩니다 |
| **문헌 해설** | `ACP / Skill-Runner` | 증거 검증과 학습 노트 생성을 포함한 상태 유지 다중 턴 Q&A |
| **문헌 정독** | `ACP / Skill-Runner` | 개념, 인용 및 선택적 라이브러리 보강을 포함한 독립 실행형 상호작용 HTML 정독 문서를 생성합니다 |
| **문헌 번역** | `ACP / Skill-Runner` | 용어집 관리와 구조 보존을 포함해 학술 문헌을 번역합니다 |
| **문헌 메타데이터 정리** | `ACP / Skill-Runner` | 식별자와 학술 검색 증거를 사용해 서지 메타데이터를 감사하고 복구합니다 |
| **문헌 검색 및 수집** | `ACP / Skill-Runner` | 학술 소스를 검색하고 후보를 검토하며, 승인된 논문을 조사해 Zotero에 수집합니다 |
| **MinerU** | `일반 HTTP` | PDF 첨부 파일을 구조화된 Markdown 및 이미지 산출물로 변환합니다 |

### 종합 및 작성

| 워크플로 | 백엔드 | 설명 |
| --- | --- | --- |
| **주제 플래너** | `ACP / Skill-Runner` | 라이브러리 문헌을 계획 주제 및 주제 그래프 관계로 점진적으로 구성합니다 |
| **주제 종합 생성** | `ACP / Skill-Runner` | 3단계 시퀀스(준비 → 핵심 보강 → 최종화)로 구조화된 주제 종합을 생성합니다 |
| **주제 종합 갱신** | `ACP / Skill-Runner` | 현재 범위와 라이브러리 변경 사항을 바탕으로 기존 주제 종합을 점진적으로 갱신합니다 |
| **원고 문헌 프레이밍** | `ACP / Skill-Runner` | 선택한 주제와 증거로 서론 및 관련 연구 LaTeX 초안을 대화형으로 생성합니다 |
| **연구 번들 내보내기** | `ACP / Skill-Runner` | 주제 보고서, 메타데이터, 핵심 출처, 분석 페이로드로 구성된 휴대용 연구 패키지를 조립합니다 |

### 큐레이션 및 유틸리티

| 워크플로 | 백엔드 | 설명 |
| --- | --- | --- |
| **태그 초기화** | `ACP / Skill-Runner` | 라이브러리 증거로 통제 태그 어휘를 대화형으로 생성합니다 |
| **태그 정리** | `ACP / Skill-Runner` | 기존 태그를 통제 어휘에 맞춰 정규화하고 검토용 새 태그를 제안합니다 |
| **태그 감사** | `Pass-Through` | 메타데이터를 수정하지 않고 라이브러리 태그를 통제 어휘와 대조 감사합니다 |
| **컬렉션 수집기** | `ACP / Skill-Runner` | 컬렉션의 의미와 일치하는 라이브러리 논문을 찾아 승인된 항목을 해당 컬렉션에 추가합니다 |
| **요약 대표 이미지 추가** | `Pass-Through` | 분석된 문헌에서 이미지를 골라 요약의 대표 그림으로 첨부합니다 |
| **노트 내보내기** | `Pass-Through` | 생성된 Zotero 분석 노트를 편집 가능한 외부 Markdown 파일로 내보냅니다 |
| **노트 가져오기** | `Pass-Through` | 편집된 외부 분석 파일을 가져와 생성된 Zotero 노트를 upsert합니다 |
| **문헌 번들 내보내기** | `Pass-Through` | 선택한 상위 항목, 컬렉션 또는 라이브러리를 하위 그래프 및 페이로드와 함께 하나의 휴대용 ZIP으로 내보냅니다 |
| **문헌 번들 가져오기** | `Pass-Through` | 문헌 번들 ZIP을 검증하고 항목, 첨부 파일, 노트를 대상 라이브러리에 조정합니다 |

### 진단

| 워크플로 | 백엔드 | 설명 |
| --- | --- | --- |
| **Debug Probe** | 다중 | 시퀀스 핸드오프, 적용 계약, 대화형 선택, Host Queue, Host Bridge 연결을 검증하는 진단 프로브 모음 |

</details>

---

## Synthesis Workbench

핵심 워크플로가 개별 논문 분석을 돕는다면, **Synthesis Workbench**는 그 산출물을 지속적이고 질의 가능한 지식 계층으로 조직합니다.

내부적으로 Synthesis는 7개 플랫폼용 유니버설 XPI에 직접 번들된 **네이티브 Rust 사이드카**에서 실행됩니다. 참고문헌 스캔, 그래프 재구축, 벡터 인덱싱, WebDAV 동기화 같은 무거운 작업은 Zotero UI 스레드 밖에서 명시적 진행률, 취소, 재시도, 복구 제어를 갖춘 내구성 있는 **Public Maintenance Operations**로 실행됩니다. 재시작 후 대기 중인 작업은 외부 부작용을 무작정 재생하지 않고 명시적 계속을 기다립니다.

워크벤치는 **8개 탐색 표면**과 **Topic Reader**를 갖춘 전체 워크스페이스 탭으로 열립니다:

| 표면 | 기능 |
| --- | --- |
| **홈** | 라이브러리 개요: 인사이트 카드, 동기화 및 유지 관리 상태, 검토 요약, 활성 주제 |
| **주제** | 그래프, 그리드, 목록 보기 전반의 주제 관리(생성 / 갱신 / 탐색 / 검색) |
| **개념** | 4계층 개념 지식 베이스(개념 / 의미 / 별칭 / 관계)로, 주제 그래프와 리더 위에 오버레이할 수 있습니다 |
| **그래프** | 인용 그래프 시각화(힘 기반 / 방사형 / 컴포넌트 레이아웃), 주제 필터링, 중심성/프런티어 지표, 독립 HTML 내보내기 |
| **인덱스** | 캐노니컬 참고문헌 인덱스: 논문 레지스트리, 인용 바인딩, 전역 검색, 병합/중복 제거/리디렉션 |
| **벡터 검색** | 구성 가능한 임베딩 연결(6개 프로토콜, 로컬 Qwen3 모델을 포함한 13개 프리셋)로 뒷받침되는 논문 및 주제 섹션 전반의 선택적 시맨틱·하이브리드 검색 |
| **태그** | 통제 태그 어휘 관리 및 AI 태그 제안 승인(승격 / 폐기) |
| **검토** | 인용 매칭, 개념 제안, 주제 그래프 관계를 위한 통합 검토 큐(수락 / 거부 / 일괄 적용) |

주제를 열면 **Topic Reader**로 진입하며, 8개 구조화 섹션(*개요*, *분류*, *주장*, *비교*, *향후 방향*, *커버리지*, *참고문헌*, *보고서*), **Topic Slides** 프레젠테이션 모드, Zotero 외부 공유용 **독립 HTML / Slides 내보내기**를 제공합니다.

워크벤치에는 **WebDAV 내구성 번들 동기화**도 포함되어, 활성 SQLite 데이터베이스를 복제하지 않고 결정적 구조 자산(태그 어휘, 주제 종합, 개념 지식 베이스, 승인된 바인딩)을 기기 간에 교환합니다.

<table>
<tr>
<td width="50%"><img src="assets/home.png" alt="Synthesis Workbench 홈" width="100%" /></td>
<td width="50%"><img src="assets/citation-graph.png" alt="인용 그래프" width="100%" /></td>
</tr>
</table>

---

## 어시스턴트 워크스페이스 및 사이드바

**백엔드별 즐겨찾기가 있는 그룹화된 검색 가능 모델 선택기**, **무음 실행 모드**, 접을 수 있는 상태 헤더, 구조화된 쓰기 권한 승인을 갖춘 세 가지 통합 상호작용 모드로 Zotero를 떠나지 않고 에이전트와 협업하세요:

<table>
<tr>
<td width="33%" align="center"><img src="assets/acp-chat.png" alt="ACP Chat" width="100%" /><br/><sub>💬 ACP Chat — 실시간 라이브러리 컨텍스트와의 지속 대화</sub></td>
<td width="33%" align="center"><img src="assets/acp-skills.png" alt="ACP Skills" width="100%" /><br/><sub>⚙️ ACP Skills — 트랜스크립트와 승인이 포함된 엔드투엔드 로컬 에이전트 워크플로 실행</sub></td>
<td width="33%" align="center"><img src="assets/skillrunner-tab.png" alt="SkillRunner" width="100%" /><br/><sub>🔧 SkillRunner — 호스팅된 Skill-Runner 실행 모니터링 및 상호작용</sub></td>
</tr>
</table>

---

## Host Bridge, MCP 및 외부 에이전트

Zotero가 시작되면 플러그인이 로컬 **Host Bridge** 서비스를 호스팅하므로 외부 에이전트(Codex, OpenCode, Claude Code, Hermes, 사용자 스크립트, 자동화 러너)가 라이브러리를 읽고, Synthesis 인덱스를 질의하고, 워크플로를 안전하게 트리거할 수 있습니다.

| 기능 | 설명 |
| --- | --- |
| **라이브러리 및 전문 접근** | 항목, 노트, 첨부 파일, 태그, 컬렉션, 어휘 검색, 승인된 전문 확보를 읽습니다 |
| **워크플로 및 큐 제어** | 네이티브 Host Queue를 통해 Zotero 워크플로를 탐색, 검증, 트리거, 모니터링합니다 |
| **Synthesis 질의** | 인용 그래프, 캐노니컬 참고문헌, 개념, 주제, 태그, 어휘/시맨틱 증거를 질의합니다 |
| **MCP 서버** | ACP 및 MCP 클라이언트용 구조화 도구로 **100개 공개 기능**을 미러링하는 내장 MCP 서버 |
| **네이티브 CLI(`zotero-bridge`)** | 7개 플랫폼(`win32-x64`, `darwin-x64`, `darwin-arm64`, `linux-x86`, `linux-x64`, `linux-arm`, `linux-arm64`)용으로 미리 빌드된 Rust 바이너리로 제공되는 **146개 하위 명령** |
| **로컬 보안** | 토큰 인증 + Zotero 측 쓰기 승인 + 범위 지정 핸들; 라이브러리는 로컬에 유지됩니다 |

```mermaid
graph TD
    Agent([외부 에이전트 <br/> Codex / Claude Code / OpenCode / Hermes / CLI]) <-->|"zotero-bridge CLI / HTTP / MCP (토큰 + 승인)"| HB[Host Bridge <br/> localhost:port]

    subgraph Zotero [Zotero 호스트 프로세스]
        HB --> API[라이브러리 및 큐 API <br/> 항목 / 노트 / 첨부 파일 / 워크플로]
        HB --> Synth[Synthesis 네이티브 사이드카 <br/> 그래프 / 참고문헌 / 개념 / 주제 / 검색]
        HB --> MCP[MCP 서버 <br/> 미러링된 100개 공개 기능]
    end

    style Agent fill:#f9f,stroke:#333,stroke-width:2px
    style HB fill:#bbf,stroke:#333,stroke-width:2px
    style Zotero fill:#f5f5f5,stroke:#999,stroke-width:1px,stroke-dasharray: 5 5
```

### 에이전트 대응 3계층 표면

Host Bridge는 계층화된 스킬 아키텍처를 공개하여 외부 에이전트가 원하는 정확한 자율성 수준에서 통합할 수 있게 합니다:

| 계층 | 표면 | 역할 |
| --- | --- | --- |
| **최소** | [`zotero-bridge-cli`](https://leike0813.github.io/zotero-agents/backends/host-bridge) | 네이티브 `zotero-bridge` CLI + 오프라인 기계 판독 명령 계약(`surface describe` / `surface search`) |
| **일반** | [`zotero-library-agent`](https://leike0813.github.io/zotero-agents/backends/zotero-library-agent) | XPI에 번들된 6개 작업 스킬(`library-agent` 코디네이터 + `query`, `acquisition`, `analysis`, `synthesis`, `curation`) |
| **호스팅** | [`zotero-librarian`](https://leike0813.github.io/zotero-agents/backends/hermes-profiles) | 로컬 캐시/저널, 감시 실행 모니터링, 알림, 예약 유지 관리를 갖춘 상주 Hermes 프로필 |

---

## 플러그인형 워크플로 엔진

플러그인 자체는 **범용 실행 셸**이며, 모든 도메인 워크플로는 외부 패키지로 제공됩니다:

- **분리된 콘텐츠 패키지**: 플러그인 릴리스를 기다리지 않고 `stable`, `beta`, `dev` 채널로 공식 워크플로를 설치·업데이트
- **선언적 매니페스트 및 훅**: `workflow.json` + 경량 JS 모듈에 메타데이터, 매개변수, `validateSelection` 규칙, `preflight`, `buildRequest`, `applyResult` 훅 정의
- **시퀀스 오케스트레이션**: 파일 핸드오프, 워크스페이스 격리, 복구를 포함한 여러 스킬 연결
- **다중 백엔드 라우팅**: 동일한 Skill-Runner 계약 워크플로를 내장 Agent, ACP 또는 Skill-Runner에서 실행하고, 일반 HTTP 및 Pass-Through 워크플로와 함께 사용
- **11개 언어 현지화**: 내장 UI와 공식 워크플로 패키지는 `en-US`, `zh-CN`, `zh-TW`, `fr-FR`, `ja-JP`, `de`, `es-ES`, `pt-BR`, `ko-KR`, `it-IT`, `ru-RU`로 제공

> 사용자 정의 워크플로 가이드: [사용자 정의 워크플로 문서](https://leike0813.github.io/zotero-agents/workflows/custom/).

---

## 내장 Markdown 리더

Zotero에서 **`.md` 첨부 파일을 더블클릭**하면 외부 편집기로 전환하지 않고 Zotero 안에서 바로 읽을 수 있습니다.

| 기능 | 설명 |
| --- | --- |
| **개요 탐색** | 제목 계층(`h1`–`h4`)을 파싱해 클릭 가능한 왼쪽 사이드바 개요를 만듭니다 |
| **전문 검색** | 일치 항목을 강조 표시하는 키워드 검색 |
| **수식** | 인라인 및 블록 LaTeX 수식을 KaTeX로 렌더링 |
| **코드 하이라이팅** | 주요 언어 전반에 걸친 `highlight.js` 구문 강조 |
| **읽기 제어** | 글꼴 크기 조정(`12px`–`24px`)과 좁게(`860px`) / 넓게(`1160px`) 너비 토글 |
| **빠른 작업** | Markdown 소스 또는 파일 경로 복사, 시스템 기본 앱으로 열기 |
| **자동 테마** | Zotero의 라이트/다크 테마를 자동으로 따릅니다 |

`markdown-it`와 HTML 새니타이징으로 렌더링됩니다. 환경설정에서 언제든 내장 리더를 비활성화하고 OS 기본 뷰어로 되돌릴 수 있습니다.

<p align="center">
  <img src="assets/markdown-reader.png" alt="내장 Markdown 리더" width="640" />
</p>

---

## AI 엔진 및 비용

Zotero Agents는 특정 모델 벤더에 묶이지 않습니다. 내장 Agent에서 ChatGPT 요금제 또는 모델 서비스 API 키를 Zotero 안에서 직접 사용하거나, 보유한 에이전트 구독·Coding Plan·무료 티어·API 키를 외부 백엔드로 연결하세요. **중간상도, 토큰 마크업도 없습니다**. 백엔드 관리자에는 주요 Coding Agent와 CLI를 아우르는 **38개 내장 ACP 프리셋**이 포함되어 있습니다.

### 토큰 비용이 걱정되시나요?

모든 공식 스킬은 구조화된 계약과 검증 게이트로 설계되어 **더 작은 모델이나 로컬 배포 모델도 신뢰할 수 있는 결과를 냅니다**. 일상적인 논문 처리에 가장 비싼 최전선 모델이 필요하지 않습니다.

### 비용 참고

| 옵션 | 비용 | 설명 |
| --- | --- | --- |
| **Kilo Code Auto Free** | 무료 | 내장 Auto Free 모드는 API 키 없이 각 요청을 사용 가능한 무료 모델로 라우팅합니다 |
| **OpenCode Zen / OpenRouter Free** | 무료 | OpenCode Zen의 내장 무료 모델 또는 OpenRouter 경유 무료 티어 모델(요청 제한, 비용 없음) |
| **DeepSeek V4 Flash** | 논문당 ~￥2 | 종량제; 전체 문헌 분석 실행 비용이 논문당 ￥2 미만 |
| **Coding Plan** | 월 고정 가격 | Coding Agent를 통해 호출되는 사용량 기반 Coding Plan(예: Bailian, Zhipu)으로 배치 처리를 저렴하게 |
| **[OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW)** | $10/월 (첫 달 $5) | 대용량 DeepSeek V4 Flash 쿼터; [이 링크](https://opencode.ai/go?ref=SZDFT9GZKW)로 구독하면 귀하와 작성자 모두에게 $5 크레딧이 지급됩니다 |

### 무료 티어 제한 사항

| 제한 | 예상되는 동작 |
| --- | --- |
| **속도 제한** | 제공자 부하에 따라 대략 분당 5–20회 요청으로 제한되며, 배치 실행도 그에 맞춰 느려집니다 |
| **동시성** | 보통 단일 동시 요청으로 제한되며, 동시 워크플로가 대기하거나 실패할 수 있습니다 |
| **모델 가용성** | 피크 시간에는 무료 풀이 고갈될 수 있습니다(`model unavailable` / `capacity exceeded`) |
| **모델 로테이션** | 제공자가 예고 없이 백엔드 모델을 교체해 실행마다 품질이 달라질 수 있습니다 |
| **SLA 없음** | 무료 엔드포인트는 가동 시간을 보장하지 않습니다 |

> 안정적인 배치 처리를 위해서는 저비용 유료 플랜(OpenCode Go 또는 Coding Plan)이 절약되는 시간으로 충분히 값을 합니다.

### 주요 엔진 비교

| 엔진 | 적합한 용도 | 비용 | 권장 |
| --- | --- | --- | --- |
| **Codex** | 속도와 분석 품질의 균형이 뛰어나며 사고 스트림을 표시합니다 | 무료 티어(제한) / 유료 | ⭐⭐⭐ 최우선 |
| **Kilo Code** | 내장 Auto Free 모드와 XDG 격리 구성; 유료 API 키도 지원합니다 | **무료**(Auto Free) / 유료 | ⭐⭐⭐ 최고의 무료 옵션 |
| **OpenCode** | Qwen3.5-Plus / Kimi-K2.5 / GLM-5로 문헌 성능이 강력하며 Zen 무료 티어, OpenRouter, [OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW)를 지원합니다 | 무료(Zen / OpenRouter) 또는 저비용(Go) | ⭐⭐⭐ 강력 권장 |
| **Qwen Code** | Bailian Coding Plan과 함께 사용하는 Alibaba 생태계 사용자 | 플랜에 따라 다름 | ⭐⭐ 선택 사항 |
| **Gemini CLI** | 경량 또는 탐색적 작업 | 무료 티어 제공 | ⭐ 일반 |
| **Claude Code** | 지시 준수 충실도가 높지만 대규모 배치에서는 느리고 비쌉니다 | 유료 | 필요 시 |

> 38개 프리셋 전체는 [ACP 백엔드 구성](https://leike0813.github.io/zotero-agents/backends/acp)을, 호스팅 엔진 설정은 [Skill-Runner 엔진 시스템](https://leike0813.github.io/zotero-agents/backends/skill-runner#engine-system)을 참고하세요.

---

## 아키텍처 개요

<details>
<summary>아키텍처 다이어그램 펼치기</summary>

```mermaid
flowchart TD
    Trigger([사용자 / 외부 트리거: 메뉴 · Dashboard · 사이드바 · Host Bridge]) --> Context[선택 컨텍스트]
    Context --> Validate[validateSelection + preflight]
    Validate --> Engine[워크플로 엔진]

    subgraph Metadata [분리된 콘텐츠 패키지]
        Manifest[workflow.json + 훅 스크립트]
        Config[백엔드 라우팅: 내장 Agent · ACP · Skill-Runner · HTTP · Pass-Through]
    end

    Engine --> Manifest
    ProviderReg[제공자 레지스트리] --> Config
    Manifest --> BuildReq[buildRequest]
    Config --> ResolveProv[제공자 해석]
    BuildReq --> ResolveProv
    ResolveProv --> Queue[(작업 큐 <br/> FIFO + 동시성 제어)]

    Queue --> RunType{실행 유형}
    RunType -->|Single| Single[단일 실행]
    RunType -->|Sequence| Seq[시퀀스 실행]
    RunType -->|Pass-Through| Pass[Pass-Through]

    Single --> ApplyHook[applyResult 훅]
    Seq --> ApplyHook
    ApplyHook --> Handlers[Zotero 호스트 핸들러 <br/> 노트 · 태그 · 첨부 파일 · 항목]
    Pass --> Handlers

    Handlers --> Sidecar[Rust Synthesis 사이드카 <br/> SQLite · 인용 그래프 · 주제 · 벡터 인덱스]

    style Trigger fill:#f9f,stroke:#333,stroke-width:2px
    style Handlers fill:#bbf,stroke:#333,stroke-width:2px
    style Sidecar fill:#d4f4dd,stroke:#333,stroke-width:2px
    style Queue fill:#ffd27f,stroke:#333,stroke-width:2px
    style Metadata fill:#fdfdfd,stroke:#ccc,stroke-width:1px,stroke-dasharray: 5 5
```

**설계 원칙:** Zotero 라이브러리는 라이브러리 사실의 단일 진실 공급원으로 남고, 워크플로 패키지는 도메인 로직을 선언하며, 플러그인은 실행과 승인을 오케스트레이션하고, 번들된 Rust 사이드카는 Synthesis 영속성과 무거운 연산을 담당합니다.

</details>

---

## 현재 범위 및 참고 사항

| 영역 | 현재 상태 |
| --- | --- |
| **Zotero 플랫폼 매트릭스** | 차단형 실제 호스트 CI는 Windows x64 및 Linux x64의 Zotero 7.0.32, 9.0.6, 10.0.1을 대상으로 합니다. macOS Intel/Apple Silicon Zotero 10은 정식 XPI 스모크 검사를 비차단 증거로 실행합니다 |
| **벡터 검색(선택)** | 임베딩 구성(6개 프로토콜, 13개 프리셋), 로컬 벡터 인덱스, 하이브리드 검색이 구현되어 있으며 구성 전까지 비활성화됩니다. 실사용 제공자 벤치마크와 대규모 라이브러리 콜드 디스크 지연 프로파일은 아직 수집 중입니다 |
| **WebDAV 동기화** | 활성 SQLite 파일을 복사하지 않고 결정적 내구성 자산을 교환합니다. 수동 동기화와 함께 `<Zotero Data>/zotero-agents/`의 주기적 로컬 백업을 권장합니다 |
| **대규모 라이브러리** | Rust 사이드카 오프로드로 UI 응답성을 유지하며, 공식 10k+ 항목 벤치마크 튜닝은 계속 진행 중입니다 |

> 버그나 엣지 케이스를 발견하셨나요? [GitHub Issues](https://github.com/leike0813/zotero-agents/issues)에 이슈를 남겨 주세요.

---

## 개발자 문서

<details>
<summary>로컬 개발 가이드 및 문서 색인 펼치기</summary>

### 사전 요구 사항

- **Node.js ≥ 24** (`package.json` `engines.node`)
- **Rust 툴체인** (Synthesis 사이드카, `zotero-bridge` CLI 또는 Windows ACP WebSocket 브리지를 로컬에서 빌드할 때 필요)
- `.env`에 구성된 로컬 Zotero 설치 (실제 호스트 개발 및 Zotero E2E 테스트용)

### 주요 명령어

```bash
npm install               # 워크스페이스 의존성 설치
npm start                 # watch + 자동 관리 Mock Skill-Runner + Zotero 실행으로 개발 서브
npm run start:direct      # 빌드된 플러그인으로 Zotero 직접 실행 (watch/mock 없음)
npm run harness:ui        # 읽기 전용 브라우저 UI 하네스 (http://127.0.0.1:5177, Zotero 불필요)
npm run lint:check        # Prettier + ESLint 검사
npm run test:node         # 샤딩된 Node 단위 및 계약 테스트 (빠른 로컬 루프)
npm run test:lite         # 실제 Zotero 라이트 회귀 (core / ui / workflow)
npm run test:full         # 전체 Zotero 회귀 + System E2E
npm test                  # 전체 일상 게이트 (governance + native stage1 + Node + Rust + Zotero full/E2E)
npm run build             # 신선도 검사 + 도움말 문서 + 플러그인/XPI 빌드 + 타입 검사
```

전체 그룹화 명령 카탈로그(유지 관리자 명령이 먼저, 그다음 에이전트/내부 스크립트)는 [package.json](package.json)의 `scriptComments`를 참고하세요.

### 문서 색인

| 문서 | 설명 |
| --- | --- |
| [아키텍처 흐름](docs/architecture-flow.md) | 엔드투엔드 실행 파이프라인 개요 |
| [개발 가이드](docs/dev_guide.md) | 핵심 모듈, 구성 모델, 실행 체인 |
| [워크플로 컴포넌트](docs/components/workflows.md) | 매니페스트 스키마, 훅, `validateSelection`, 실행 의미론 |
| [제공자 컴포넌트](docs/components/providers.md) | 제공자 계약 및 요청 유형 |
| [ACP 백엔드 프리셋](docs/components/acp-backend-presets.md) | 38개 ACP 프리셋, 관리형 `npx` 캐시, 격리 규칙 |
| [Host Bridge CLI 매뉴얼](docs/host-bridge-cli.md) | 연결, 명령, 핸들, 승인, 프로토콜 |
| [Host Bridge 에이전트 표면](docs/components/host-bridge-agent-surfaces.md) | 3계층 에이전트 대응 아키텍처와 거버넌스 |
| [Synthesis 계층](docs/synthesis-layer/README.md) | Rust 네이티브 사이드카, 도메인 모델, 인용 그래프, 개념, 벡터 검색, WebDAV |
| [테스트 프레임워크](docs/testing-framework.md) | 이중 런타임 스위트, Node 샤드, 심층 스트레스 프로브, CI 게이트 |
| [Zotero E2E 가이드](docs/dev/zotero-e2e.md) | 실제 호스트 E2E 설정, 스트레스 테스트, 네이티브 크래시 진단 |

</details>

---

## 사용자 문서

전체 사용 매뉴얼은 [https://leike0813.github.io/zotero-agents/](https://leike0813.github.io/zotero-agents/)에 호스팅되어 있습니다 (9개 언어 제공).

설치, 공식 콘텐츠 패키지, 내장 Agent / ACP / Skill-Runner / 일반 HTTP 백엔드 설정, 백엔드 관리자, 모든 공식 워크플로, Dashboard, 어시스턴트 사이드바, Synthesis Workbench, 벡터 검색, WebDAV 동기화, Host Bridge / MCP / Hermes Librarian, 환경설정, 사용자 정의 워크플로 개발을 다룹니다.

---

## 라이선스

[AGPL-3.0-or-later](LICENSE)

## 감사의 말

- [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template) 기반
- [zotero-plugin-toolkit](https://github.com/windingwind/zotero-plugin-toolkit) 사용
- [@windingwind](https://github.com/windingwind)의 플러그인 생태계 지원
