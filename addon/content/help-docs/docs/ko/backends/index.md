# 백엔드 구성 개요

Zotero Agents는 네 가지 백엔드 유형을 지원하며, 각 유형은 서로 다른 사용 사례에 적합합니다.

## 선택 방법

### 🥇 우선 선택: ACP 백엔드

ACP 호환 에이전트 도구(Codex, Claude Code, OpenCode, Hermes Agent, OpenClaw, Qwen Code 등)가 컴퓨터에 이미 설치되어 있다면 ACP 백엔드를 바로 사용할 수 있습니다. **추가 구성 부담이 없습니다.** 백엔드 관리자의 프리셋 목록에서 해당 에이전트를 선택하면 플러그인이 프로세스 수명 주기를 자동으로 관리합니다.

일부 에이전트(예: OpenCode 및 Codex)는 환경 변수를 통해 구성 디렉터리와 세션 저장 디렉터리를 격리할 수도 있으므로 여러 작업 컨텍스트를 쉽게 관리할 수 있습니다.

→ [ACP 백엔드 구성](#doc/backends%2Facp)

### 🥈 차선 선택: Docker로 배포하는 Skill-Runner

Zotero를 닫은 뒤에도 작업이 계속 실행되고 다음 실행 시 이어서 진행하거나 결과를 확인할 수 있는 **지속적인 백그라운드 실행**이 필요하거나, 로컬 네트워크에 서버를 구성할 수 있다면 Skill-Runner를 Docker 기반 상시 실행 서비스로 배포하는 것이 좋습니다.

Docker로 배포한 Skill-Runner는 Zotero와 독립적으로 실행되며 다중 사용자 공유, 웹 관리 UI, 엔진 관리 등을 지원합니다.

→ [Skill-Runner 배포 및 구성](#doc/backends%2Fskill-runner)

### 🥉 비상용: 로컬 Skill-Runner 원클릭 배포

이 방식은 **에이전트 도구 설치 및 구성 방법을 모르고 Docker도 사용할 수 없는 사용자**에게만 적합합니다. 원클릭 배포 서비스는 플러그인과 함께 시작하고 중지되므로 Zotero를 닫으면 모든 작업이 종료되며 백그라운드 실행을 지원하지 않습니다. 에이전트를 설치하거나 Docker를 사용할 수 있다면 앞의 두 방식을 우선 선택하는 것이 좋습니다.

→ [Skill-Runner 배포 및 구성](#doc/backends%2Fskill-runner)

### Generic HTTP

AI 모델 실행이 필요 없는 특정 HTTP API(예: MinerU 문서 파싱 서비스)를 호출할 때 사용합니다. 필요에 따라 구성하세요.

→ [Generic HTTP 백엔드 구성](#doc/backends%2Fgeneric-http)

### Pass-through

플러그인의 로컬 컨텍스트에서만 실행되는 Workflow에 사용합니다. 원격 백엔드나 외부 API 호출이 필요하지 않습니다. 내보내기/가져오기 작업, 태그 감사, 파일 처리가 대표적인 예입니다. Pass-through Workflow는 서버 구성이 필요 없으며 플러그인 내부에서 전부 실행됩니다.

→ [사용자 지정 Workflow 아키텍처](#doc/workflows%2Fcustom%2Findex)

## 백엔드 유형 비교

| 유형 | 프로토콜 | 실행 방식 | 권장 등급 | 사용 사례 |
|------|----------|---------------|----------------|----------|
| **ACP 백엔드** | Agent Client Protocol | 로컬 하위 프로세스 | 🥇 우선 선택 | ACP 에이전트 도구가 있고 추가 구성이 필요 없음 |
| **Skill-Runner (Docker)** | HTTP API | 상시 실행 서비스 | 🥈 권장 | 지속적인 백그라운드 실행, LAN 공유 필요 |
| **Skill-Runner (원클릭)** | HTTP API | 플러그인과 함께 시작/중지 | 🥉 비상용 | 에이전트나 Docker를 전혀 설치할 수 없음 |
| **Generic HTTP** | HTTP | 원격 서비스 | 필요에 따라 | 특정 HTTP API 호출(예: MinerU) |
| **Pass-through** | 없음(로컬) | 플러그인 내 | 필요에 따라 | 순수 로컬 작업(내보내기, 태그 감사, 파일 처리) |

모든 백엔드는 **[도구 → 백엔드 관리자](#doc/backends%2Fbackend-manager)**에서 구성합니다.

## 다음 단계

- [ACP 백엔드 구성](#doc/backends%2Facp)
- [Skill-Runner 배포 및 구성](#doc/backends%2Fskill-runner)
- [Generic HTTP 백엔드 구성](#doc/backends%2Fgeneric-http)
- [백엔드 관리자 사용 가이드](#doc/backends%2Fbackend-manager)
