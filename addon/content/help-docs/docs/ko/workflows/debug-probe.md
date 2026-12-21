# Debug Probe

## 목적

Debug Probe 패키지는 주로 Workflow 시스템 개발 테스트와 문제 진단에 사용됩니다. `applyResult` 계약, Sequence Orchestration, 대화형 실행, Host Bridge 연결 시나리오를 다루는 디버그 전용 Workflow 여러 개가 포함되어 있습니다.

모든 디버그 Workflow에는 `debug_only: true`가 표시되어 있으며, 디버그 모드에서만 표시됩니다.

## 포함된 디버그 Workflow

### Apply 계약 디버깅

`buildRequest` / `applyResult` 훅의 다양한 호출 조합을 검증합니다.

| Workflow | 설명 |
|---------|------|
| Debug: Apply Single Result | 단일 작업 + 결과 조회 방식 |
| Debug: Apply Single Bundle | 단일 작업 + 번들 조회 방식 |
| Debug: Apply Sequence Result | 다단계 시퀀스 + 결과 조회 |
| Debug: Apply Sequence Bundle | 다단계 시퀀스 + 번들 조회 |
| Debug: Apply Bundle Then Result | 번들 조회 후 결과 조회를 결합한 호출 |
| Debug: Apply Result Then Bundle | 결과 조회 후 번들 조회를 결합한 호출 |

### 시퀀스 디버깅

Sequence Orchestration의 다단계 조정 메커니즘을 검증합니다.

| Workflow | 설명 |
|---------|------|
| Debug Sequence Linear Probe | 순차 실행과 기본 릴레이 핸드오프(pass_through)를 검증합니다 |
| Debug Sequence Workspace Reuse Probe | 단계 간 워크스페이스 재사용(workspace: reuse-workflow)을 검증합니다 |
| Debug Sequence Context Isolation Probe | 명시적 릴레이 필터링과 격리된 워크스페이스(workspace: new + 핸드오프 선택적 매핑)를 검증합니다 |

### 대화형 디버깅

사용자 응답이 필요한 대화형 Workflow를 검증합니다.

| Workflow | 설명 |
|---------|------|
| Debug: Interactive Choice Probe | 대화형 선택 흐름을 검증합니다 |
| Debug: Interactive Then Result | 대화형 실행 후 결과를 조회합니다 |

### Host Bridge 디버깅

| Workflow | 설명 |
|---------|------|
| Debug: Host Bridge Connectivity Probe | Host Bridge 연결 상태와 권한을 검증합니다 |

### 일반

| Workflow | 설명 |
|---------|------|
| Workflow Debug Probe | Workflow 실행 전 상태를 확인하고 진단 패널을 엽니다 |

## 사용 시점

- Workflow 시스템을 개발하거나 수정한 후 동작을 검증할 때
- Workflow 실행에서 비정상적인 문제를 해결할 때
- Sequence Orchestration의 릴레이 메커니즘을 검증할 때
- `applyResult` 훅 계약이 기대대로 동작하는지 검증할 때
- Host Bridge 연결 상태와 권한 구성을 검증할 때

## 의존성

- **백엔드**: Skill-Runner 서비스
- 모두 `debug_only`로 표시되어 디버그 모드에서만 표시됩니다

## 다음 단계

- [디버깅 및 테스트](#doc/workflows%2Fcustom%2Fdebugging) — 사용자 지정 Workflow의 디버깅 방법
- [훅 시스템](#doc/workflows%2Fcustom%2Fhooks) — 훅 API 시그니처와 사용 방법
