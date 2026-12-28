# 시작하기

## 1. 공식 Workflow 패키지 설치

플러그인 자체에는 비즈니스 로직이 포함되어 있지 않습니다. 플러그인 설치 후 먼저 공식 콘텐츠 패키지(Workflow 패키지)를 설치해야 합니다.

1. Zotero 항목을 우클릭 → **Zotero Agents** → **📦 공식 Workflow 패키지 설치**
2. 다운로드 및 설치가 완료될 때까지 대기
3. 설치 성공 후, 모든 공식 Workflow가 대시보드에 표시됩니다

**Zotero → 설정 → Zotero Agents**에서 언제든지 공식 패키지를 설치하거나 업데이트할 수 있습니다.

공식 콘텐츠 패키지는 `stable` / `beta` / `dev` 세 채널로 독립 배포되며, 플러그인은 시작 시 업데이트를 자동으로 확인합니다.

## 2. 백엔드 구성

### 내장 Agent(권장)

로컬 Agent CLI나 별도 백엔드 서비스가 필요 없습니다. 내장 Agent는 Zotero 안에서 모델 서비스에 직접 연결하며 ChatGPT 요금제 또는 API 키를 사용합니다.

1. **Zotero → 설정 → Zotero Agents**를 열고 **내장 Agent 설정 열기**(또는 **도구 → 백엔드 관리자 → Built-in Agent**)를 클릭하세요
2. **시작하기**에서 **ChatGPT 요금제 사용**을 선택해 브라우저 로그인과 요금제 확인을 마치거나, **모델 서비스 API 키 사용**을 선택해 서비스와 API 키를 저장하세요
3. 필요하면 모델을 추가하고 대화 및 Skill Run의 기본 모델을 선택한 뒤 설정 창을 닫으세요

ChatGPT 요금제 사용량과 모델 제공업체 요금은 대화, 워크플로 및 연결 테스트에 적용됩니다.

외부 백엔드는 계속 백엔드 관리자에서 사용할 수 있습니다:

### ACP 백엔드

이미 호환되는 에이전트를 사용 중이라면 ACP를 선택하세요. 백엔드 관리자에 추가하기 전에 프리셋에 필요한 설치 및 로그인 요건을 확인하세요.

1. **도구 → [백엔드 매니저](#doc/backends%2Fbackend-manager)** 열기
2. **ACP** 탭으로 전환
3. **프리셋에서 추가** 드롭다운에서 에이전트 도구 선택 (Codex / OpenCode / Claude Code 등)
4. 프리셋이 명령어를 자동으로 채웁니다. 오른쪽 하단의 **저장** 클릭

**에이전트 도구를 처음 사용하나요?** 각 도구의 공식 문서를 참조하여 설치하세요.

| 에이전트 | 설치 가이드 |
|---------|------------|
| **OpenCode** | [opencode.ai 문서](https://opencode.ai/docs) |
| **Codex** | [OpenAI Codex 문서](https://platform.openai.com/docs) |
| **Claude Code** | [Anthropic 문서](https://docs.anthropic.com/en/docs/claude-code) |
| **Gemini CLI** | [Google 문서](https://github.com/google-gemini/gemini-cli) |
| **Qwen Code** | [Alibaba Cloud 문서](https://help.aliyun.com/zh/model-studio/qwen-code) |

→ 자세한 내용은 [ACP 백엔드 구성](#doc/backends%2Facp)을 참조하세요

### MinerU 백엔드 (PDF 파싱용)

MinerU Workflow는 PDF를 Markdown으로 변환할 수 있으며, 이후 모든 문헌 분석을 위한 이상적인 전처리 단계입니다. 구성은 간단합니다.

1. [mineru.net](https://mineru.net)에 접속하여 계정을 등록하고, **API → API 관리**에서 API 토큰을 발급받습니다
2. **도구 → [백엔드 매니저](#doc/backends%2Fbackend-manager)** 열기
3. **Generic HTTP** 탭에서 **프리셋에서 Generic HTTP Profile 추가**를 누르고 `MinerU Official`을 선택하세요.
4. API 토큰을 입력하세요. 인증 방식은 `bearer`, 시간 제한은 `600000`밀리초로 유지하세요.
5. 오른쪽 하단의 **저장** 클릭

→ 자세한 내용은 [MinerU 사용 가이드](#doc/workflows%2Fmineru)를 참조하세요

### 대안: Docker로 배포된 Skill-Runner

지속적인 백그라운드 실행이나 LAN 공유가 필요한 경우, [Docker로 Skill-Runner를 배포](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment)할 수 있습니다. 배포 후 SkillRunner 탭에서 백엔드 인스턴스를 추가하세요.

> 자세한 운영 지침은 [백엔드 매니저](#doc/backends%2Fbackend-manager)를 참조하세요.

## 3. 첫 대화와 Workflow

### 첫 대화 시작하기

도구 모음 또는 **도구 → 사이드바 열기**에서 사이드바를 엽니다. **대화**에서 **Zotero Agent**를 선택하고, 필요하면 도구 모음에서 기본 모델을 선택한 뒤 항목을 선택해 질문하세요. 사용 가능한 모델이 없으면 **설정**을 클릭해 내장 Agent 설정을 엽니다.

### 첫 Workflow 실행하기

논문(또는 `.md` 첨부 파일)을 마우스 오른쪽 버튼으로 클릭 → **Zotero Agents → 문헌 분석**. 제출 전에 실행 설정에서 백엔드와 모델을 확인하세요. 백엔드를 명시적으로 선택하지 않은 경우 내장 Agent를 지원하는 Workflow는 사용 가능한 모델이 있으면 이를 우선 사용하며, 저장되었거나 명시적으로 선택한 외부 백엔드도 계속 사용할 수 있습니다. 사용 가능한 모델이 없으면 Workflow 안에서 설정을 열고 구성한 뒤 돌아와도 저장하지 않은 초안이 유지됩니다. 전체 실행은 네 개의 노트를 생성하거나 업데이트합니다: **다이제스트**, **참고문헌**, **인용 분석**, **논문 평가**.

## 4. 전체 Workflow

아래는 완전한 엔드투엔드 Workflow입니다. 각 단계를 순서대로 시도해 보는 것을 권장합니다. 먼저 라이브러리에서 PDF 첨부가 있는 논문을 선택하세요.

### 1단계: PDF → Markdown (MinerU)

이 논문(또는 PDF 첨부 파일 직접)을 우클릭하고 **Zotero Agents → MinerU**를 선택하세요. 잠시 후 논문 내용의 `.md` 파일이 PDF와 같은 디렉토리에 생성됩니다.

처음에는 MinerU 프로필을 선택하고 PDF 한 편만 처리하세요. 생성된 Markdown 첨부 파일을 열어 논문 본문이 제대로 보이는지 확인한 뒤 일괄 처리를 시작하세요.

### 2단계: 내장 마크다운 리더 사용

Zotero 첨부 파일 목록에서 새로 생성된 `.md` 파일을 찾아 **더블클릭하여 내장 리더에서 엽니다** — 아웃라인 탐색, 검색, 수학 공식 렌더링 및 코드 구문 하이라이팅을 제공합니다. 내장 리더를 사용하고 싶지 않다면 환경설정에서 비활성화하고 시스템 기본 열림 프로그램으로 되돌릴 수 있습니다.

→ 자세한 내용은 [내장 마크다운 리더](#doc/markdown-reader)를 참조하세요

### 3단계: 문헌 분석 실행

실행 설정에서 내장 Agent, ACP 또는 Skill-Runner 백엔드를 선택하고 모델과 모드를 확인한 뒤 시작하세요.

이 논문(또는 `.md` 첨부 파일 직접)을 우클릭하고 **Zotero Agents → 문헌 분석**을 선택하세요. 전체 분석을 실행하면 상위 항목 아래에 네 종류의 노트를 만들거나 갱신합니다.

| 노트 | 내용 |
|------|------|
| **다이제스트** | 논문 다이제스트 — 연구 배경, 방법, 결과 및 결론 |
| **참고문헌** | 구조화된 참고문헌 — 표 형식의 인용 목록 |
| **인용 분석** | 인용 분석 보고서 — 인용 컨텍스트 및 인용 의도 분류 |
| **논문 평가** | 총점, 신뢰도, 평가 항목별 점수. |

네 가지 결과가 모두 있고 평가가 유효하면 해당 논문을 건너뜁니다. 평가만 없거나 유효하지 않으면 평가만 다시 생성합니다. 이때 다른 세 노트는 그대로 두고 태그 정규화도 실행하지 않습니다. 요약, 참고문헌, 인용 분석 중 하나라도 없으면 전체 분석을 실행합니다.

→ 자세한 내용은 [문헌 분석](#doc/workflows%2Fliterature-analysis)을 참조하세요

### 4단계: 대화형 문헌 해설

이 논문에 대해 질문이 있으면 우클릭하고 **Zotero Agents → 문헌 해설**을 선택하세요. 답변은 출처와 대조합니다. 결론을 활용하기 전에 인용된 구절과 불확실하다고 표시된 부분을 확인하세요. 사이드바에서 질문하고, 학습 노트가 필요하면 대화를 끝내기 전에 작성을 요청하세요.

→ 자세한 내용은 [문헌 해설](#doc/workflows%2Fliterature-explainer)을 참조하세요

### 5단계: 심층 독서

중요한 논문을 철저하고 체계적으로 읽어야 할 때, 우클릭하고 **Zotero Agents → 심층 독서**를 선택하세요. 에이전트가 세련된 독립형 HTML 문서를 생성합니다 — 섹션 분석, 핵심 개념, 참고문헌 및 이중 언어 번역을 포함합니다. 라이브러리 정보로 보강되며(가능한 경우), 이 문서는 더 넓은 연구 컨텍스트, 관련 개념 및 핵심 질문도 담게 됩니다.

→ 자세한 내용은 [심층 독서](#doc/workflows%2Fliterature-deep-reading)를 참조하세요

### 6단계: 토픽 통합 — 개별 논문에서 큰 그림으로

라이브러리가 일정 규모에 도달하고 관련 논문이 모두 문헌 분석 및 태그 정규화를 거친 후, 토픽 통합을 생성할 수 있습니다.

대시보드에서 **토픽 통합 생성**을 실행하고 연구 질문을 입력하세요. 보고서의 참고문헌을 열어 각 주장을 뒷받침하는 논문과 라이브러리에 자료가 부족한 부분을 확인하세요.

→ 자세한 내용은 [토픽 통합](#doc/workflows%2Ftopic-synthesis)을 참조하세요

## 다음 단계

- **일괄 처리**: 라이브러리의 논문에 대해 [문헌 분석](#doc/workflows%2Fliterature-analysis)을 일괄 실행하여 통합의 기반을 구축하세요
- **태그 시스템**: [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper)를 사용하여 제어된 어휘를 만들고 메타데이터를 표준화하세요
- **그래프 탐색**: [Synthesis Workbench](#doc/synthesis%2Findex)에서 인용 네트워크를 시각화하세요
- **커스텀 개발**: [커스텀 Workflow](#doc/workflows%2Fcustom%2Findex)를 참조하여 자체 Workflow를 생성하세요
- **문제 보고**: [GitHub](https://github.com/leike0813/zotero-agents/issues) 또는 [Gitee](https://gitee.com/leike0813/zotero-agents/issues)에 문제를 보고하세요
