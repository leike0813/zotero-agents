# 환경설정

Zotero Agents 설정은 **Zotero → 설정 → Zotero Agents**(Windows/Linux) 또는 **Zotero → 기본설정 → Zotero Agents**(macOS)에 위치합니다.

## Workflow 설정

### Workflow 디렉토리

- **경로**: Workflow를 저장할 사용자 정의 디렉토리
- **기본 위치**: `<Zotero Data>/zotero-agents/data/workflows`
- **Workflow 스캔**: 버튼을 클릭하여 디렉토리를 다시 스캔하고 모든 Workflow를 로드합니다

### 스킬 디렉토리

- **경로**: 스킬 패키지를 저장할 사용자 정의 디렉토리
- **스캔**: 버튼을 클릭하여 디렉토리를 스캔하고 스킬을 로드합니다

### 공식 Workflow 패키지

공식 Workflow는 별도의 콘텐츠 패키지를 통해 배포되며, 플러그인 자체와 분리되어 있습니다.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_workflow.webp" alt="Workflow Settings Page" title="Workflow Settings Page" loading="lazy" /><figcaption>Workflow Settings Page</figcaption></figure>

| 설정 | 유형 | 설명 |
|------|------|------|
| **공식 Workflow 패키지 설치** | 버튼 | GitHub / Gitee에서 최신 공식 패키지를 다운로드하여 설치 |
| **업데이트 확인** | 버튼 | 원격에서 새 버전 사용 가능 여부 확인 |
| **상태** | 텍스트 | 현재 설치된 패키지 버전 및 채널 정보 표시 |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_official-workflow-contents.webp" alt="Official Workflow Package Contents" title="Official Workflow Package Contents" loading="lazy" /><figcaption>Official Workflow Package Contents</figcaption></figure>

#### 업데이트 채널

세 가지 업데이트 채널 중 하나를 선택할 수 있습니다.

| 채널 | 설명 |
|------|------|
| **stable** | 안정 릴리스 (권장) |
| **beta** | 베타 릴리스, 향후 기능 포함 |
| **dev** | 개발 릴리스, 최신 실험적 변경 포함 |

채널 전환 후 **업데이트 확인**을 클릭하여 해당 채널의 최신 패키지를 가져옵니다.

### 런타임 설정

- **스킬 실행 피드백 사용**: 활성화하면 스킬 실행이 마크다운 피드백 사이드카를 기록할 수 있으며, 이는 대시보드 스킬 피드백 패널에서 수집됩니다

## Host Bridge

외부 AI 도구 및 CLI가 Zotero 라이브러리에 접근하기 위한 내장 HTTP 서비스입니다. 자세한 내용은 [Host Bridge](#doc/backends%2Fhost-bridge)를 참조하세요.

| 설정 | 유형 | 설명 |
|------|------|------|
| **MCP 서버 사용** | 부울 | MCP 프로토콜 인터페이스도 노출 |
| **쓰기 승인 비활성화** | 부울 | 위험: 모든 쓰기 승인 우회 |
| **LAN 접근 사용** | 부울 | LAN 접근 허용 |
| **고정 포트** | 부울 | 랜덤 포트 대신 고정 포트 사용 |
| **포트 번호** | 숫자 | 고정 포트 값 (기본값 26570) |
| **LAN IP** | 문자열 | 광고할 IP를 수동으로 지정 (비워두면 자동 감지) |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge.webp" alt="Host Bridge Settings Page" title="Host Bridge Settings Page" loading="lazy" /><figcaption>Host Bridge Settings Page</figcaption></figure>

작업 버튼:

- **시작/엔드포인트 표시**: 서비스를 시작하고 엔드포인트 URL 표시
- **토큰 순환**: 세션 토큰 순환
- **마스터 토큰 생성/순환**: 영구 토큰 생성
- **마스터 토큰 복사**: 클립보드에 복사
- **원격 CLI 프로필 복사**: 원격 연결 구성 가져오기
- **CLI 설치**: `zotero-bridge` 원클릭 설치

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_host-bridge_expand.webp" alt="Host Bridge Dangerous Actions Area Expanded" title="Host Bridge Dangerous Actions Area Expanded" loading="lazy" /><figcaption>Host Bridge Dangerous Actions Area Expanded</figcaption></figure>

## SkillRunner 로컬 백엔드

> ⚠️ 이 모드는 에이전트 도구 설치에 완전히 익숙하지 않고 Docker를 사용할 수 없는 사용자에게만 적합합니다. ACP 에이전트가 이미 있거나 Docker를 사용할 수 있다면 [ACP 백엔드](#doc/backends%2Facp) 또는 [Docker 배포 Skill-Runner](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment)를 선호하세요.

로컬 Skill-Runner는 플러그인과 함께 시작 및 중지됩니다 — Zotero를 닫으면 모든 작업이 종료됩니다. 런타임 관리 기능:

| 기능 | 설명 |
|------|------|
| **원클릭 배포** | 최신 버전의 Skill-Runner 런타임을 다운로드하여 설치 |
| **시작** | 로컬 Skill-Runner 프로세스 시작 |
| **중지** | 실행 중인 로컬 Skill-Runner 중지 |
| **제거** | 설치된 런타임 파일 제거 |
| **관리 UI 열기** | 플러그인에서 백엔드 관리 인터페이스 열기 |
| **스킬 폴더 열기** | 스킬 파일이 저장된 디렉토리 열기 |
| **모델 캐시 새로고침** | 백엔드의 모델 목록 캐시 업데이트 |
| **디버그 콘솔 열기** | 백엔드 로그 출력 보기 |

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_skillrunner-local-backend.webp" alt="SkillRunner Local Backend Settings Page" title="SkillRunner Local Backend Settings Page" loading="lazy" /><figcaption>SkillRunner Local Backend Settings Page</figcaption></figure>

## 백엔드 매니저

모든 백엔드 프로필을 관리합니다.

- 제공자별 그룹화(SkillRunner, ACP, Generic HTTP)
- 백엔드 추가/편집/삭제
- 각 백엔드는 다음을 구성할 수 있습니다: ID, Base URL, Bearer Token, Timeout

## 벡터 검색 설정(Vector Retrieval) {#vector-retrieval}

Synthesis에서 사용할 임베딩 연결을 설정합니다. 여기서 저장한 설정은 워크벤치에도 적용됩니다.

1. Zotero 설정에서 **Zotero Agents → Vector Retrieval**을 열고 벡터 검색을 활성화합니다. ‘연결’에서 연결을 추가하거나 선택하고 서비스와 모델을 알아볼 수 있는 이름을 지정합니다.
2. OpenAI 호환, Ollama, TEI, Cohere, Voyage, Gemini 중 프로토콜을 선택하고 서비스 URL과 정확한 모델 ID를 입력합니다. ‘모델 검색’로 서비스가 제공하는 모델을 조회할 수 있습니다. 실제 출력 차원은 연결 테스트로 확인합니다.
3. 인증 없음, Bearer 토큰, 이름을 지정한 사용자 정의 헤더 한 개 중에서 선택합니다. 자격 증명은 설정과 별도로 암호화해 저장합니다.
4. **Advanced options**에서 서비스가 출력 크기를 요구할 때만 차원을 지정합니다. 모델에 맞게 질의·문서 접두사와 `common`, `query`, `document` JSON 매개변수를 입력할 수 있습니다.
5. ‘기본 및 대체 연결’에서 기본 연결과 대체 연결의 순서를 정합니다. 실제 인코딩 조건이 호환되는 대체 연결만 사용됩니다.
6. 색인에 포함할 항목 메타데이터, 첨부 파일 전문, 분석 내용, 토픽 섹션을 선택합니다. 토픽만 색인하려면 논문 소스 세 개를 모두 해제하고 토픽 섹션만 선택합니다.
7. **Save**는 네트워크 요청 없이 저장합니다. ‘저장 및 테스트’는 저장 후 고정된 테스트 질의와 문서를 인코딩합니다. 어느 쪽도 색인 작업을 시작하지 않습니다.

테스트에 성공하면 서비스 주소, 인증 구성, 모델, 실제 차원, 접두사, 적용된 인코딩 옵션을 기록합니다. 실패해도 설정은 저장되며 미검증 상태로 표시됩니다. 주소나 자격 증명이 바뀌면 다시 테스트하세요. 접두사 등 실제 인코딩 옵션이 달라지면 새 설정을 사용하기 전에 인덱스를 명시적으로 재구축해야 합니다.

[벡터 검색](#doc/synthesis%2Findex-and-citation#vector-search)의 ‘색인 상세 정보 및 관리’에서 인덱스를 구축·업데이트·재구축합니다. 게시 후 ‘의미 검색’로 질의하거나 ‘색인 내용’에서 수록 자료를 확인할 수 있습니다.

## WebDAV 동기화

Synthesis Workbench의 교차 디바이스 영구 데이터 동기화 기능입니다. 자세한 내용은 [WebDAV 동기화](#doc/synthesis%2Fwebdav-sync)를 참조하세요. 충돌 시 가능한 작업은 서버의 `allowedActions`에 따라 결정됩니다. [충돌 처리](#doc/synthesis%2Fwebdav-sync#충돌-처리)를 참고하세요.

| 설정 | 유형 | 기본값 | 설명 |
|------|------|--------|------|
| **WebDAV 동기화 사용** | 부울 | `false` | 메인 스위치 |
| **Base URL** | 문자열 | `""` | WebDAV 서버 주소 |
| **원격 경로** | 문자열 | `"zotero-agents"` | 원격 디렉토리 경로 |
| **사용자 이름** | 문자열 | `""` | WebDAV 사용자 이름 |
| **비밀번호/토큰** | 암호화됨 | `""` | 비밀번호 또는 앱 토큰 (AES-256-GCM 암호화) |
| **자동 동기화** | 부울 | `false` | 각 변경 후 자동으로 동기화 트리거 |
| **자동 재시도** | 부울 | `false` | 실패 시 자동으로 재시도 |

작업 버튼: 설정 저장, 자격 증명 저장, 연결 테스트.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_WebDAV-sync.webp" alt="WebDAV Sync Settings Page" title="WebDAV Sync Settings Page" loading="lazy" /><figcaption>WebDAV Sync Settings Page</figcaption></figure>

## 런타임 데이터

- **지속성 루트**: `<Zotero Data>/zotero-agents/`

상태 파일, `data/`, `runtime/`, 캐시, 로그, 임시 파일의 사용량과 무결성을 확인할 수 있습니다. `state/synthesis.db` 등 상태 데이터베이스와 토픽의 `current` 디렉터리는 진단 전용이므로 이 화면에서 정리할 수 없습니다.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/preferences_storage-and-persistence.webp" alt="Runtime Data and Persistence Management Page" title="Runtime Data and Persistence Management Page" loading="lazy" /><figcaption>Runtime Data and Persistence Management Page</figcaption></figure>

## 일반 옵션

- **기본 백엔드**: 사용할 기본 백엔드 인스턴스 선택
- **로컬 백엔드 자동 시작**: Zotero 시작 시 Skill-Runner를 자동으로 시작
- **로그 레벨**: 로깅 레벨 설정
- **내장 마크다운 리더 사용**: 체크하면 `.md` 첨부를 더블클릭하여 내장 리더에서 열립니다. 체크를 해제하면 시스템 기본 열림 프로그램이 복원됩니다 (기본적으로 활성화됨)

## 설정 탐색 경로

```
Zotero → 설정 → Zotero Agents
├── Workflow 설정
│   ├── Workflow 디렉토리
│   ├── 스킬 디렉토리
│   ├── 공식 Workflow 패키지
│   └── 런타임 설정
├── Host Bridge
│   ├── 서비스 시작/중지
│   ├── 네트워크 및 포트
│   └── 토큰 관리
├── SkillRunner 로컬 백엔드
├── 백엔드 매니저
├── Vector Retrieval
├── WebDAV 동기화
├── 런타임 데이터
└── 일반 옵션
```
