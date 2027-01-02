# 설치 가이드

## 시스템 요구사항

- **Zotero**: 7.0~10.x
- **플랫폼**: Windows 10+, macOS 12+, Linux (x86_64 / x86 / ARM64 / ARM)

> **Zotero 버전 안내**: 이 플러그인은 Zotero 7, 9, 10을 지원합니다. Windows와 Linux에서는 대표 버전인 7.0.32, 9.0.6, 10.0.1을 테스트합니다. macOS의 Zotero 10은 현재 비차단 정식 XPI 스모크 테스트만 증거로 사용하며, 모든 이전 패치 버전을 포괄한다는 뜻은 아닙니다.
>
> 개발 버전의 매니페스트는 Zotero 11을 허용합니다. 11.0.1 실기 검증은 아직 끝나지 않았습니다. 배포된 플러그인과 공식 워크플로에는 여전히 Zotero 10 이하가 필요합니다.

## 플러그인 설치

### GitHub/Gitee 릴리스에서 설치 (권장)

1. [GitHub Releases](https://github.com/leike0813/zotero-agents/releases) 또는 [Gitee 릴리스 미러](https://gitee.com/leike0813/zotero-agents/releases) 방문
2. 최신 `.xpi` 파일 다운로드
3. Zotero에서 **도구 → 추가 기능** 열기
4. 톱니바퀴 아이콘을 클릭하고 **파일에서 추가 기능 설치...** 선택
5. 다운로드한 `.xpi` 파일 선택

### Zotero 플러그인 마켓플레이스에서 설치

[Zotero 플러그인 마켓플레이스](https://github.com/syt2/zotero-addons) 플러그인이 설치되어 있다면, 마켓플레이스에서 직접 Zotero Agents를 검색하여 설치할 수 있습니다:

1. Zotero 도구모음에서 <figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/zotero-addons_icon.webp" alt="" title="" loading="lazy" /></figure> 아이콘을 클릭하여 마켓플레이스 열기
2. **Zotero Agents** 검색
3. 설치 클릭

### 소스에서 빌드

소스에서 빌드하려면 Node.js 24 이상이 필요합니다. 내려받은 버전의 [빌드 준비 절차](https://github.com/leike0813/zotero-agents/blob/dev/.agents/skills/zotero-agents-build-preflight/SKILL.md)에 따라 네이티브 구성 요소와 워크플로 콘텐츠를 확인한 뒤 XPI를 생성하세요.

## 공식 Workflow 패키지 설치

이 플러그인은 **내장된 비즈니스 로직이 없습니다**. 모든 Workflow는 별도의 공식 Workflow 패키지를 통해 제공됩니다.

### 방법 1: 메뉴에서 설치 (권장)

1. Zotero를 재시작한 후, 아무 항목이나 우클릭 → **Zotero Agents** → **📦 공식 Workflow 패키지 설치**
2. 플러그인이 GitHub / Gitee에서 최신 공식 패키지를 자동으로 다운로드합니다
3. 완료되면 성공 알림이 표시되며, 모든 공식 Workflow가 대시보드에 표시됩니다

### 방법 2: 환경설정에서 설치

1. **Zotero → 설정 → Zotero Agents** 열기
2. **공식 워크플로 패키지**에서 채널을 선택하고 **업데이트 확인**을 누르세요.
3. 표시된 패키지를 확인한 후 **설치** 또는 **업데이트**를 선택하세요.

### 업데이트 메커니즘

- 플러그인은 시작 시 공식 패키지의 새 버전을 자동으로 확인합니다
- 새 버전이 사용 가능하면 확인 대화상자가 표시됩니다
- 업데이트 후 Workflow 목록이 자동으로 다시 로드됩니다

공식 Workflow 패키지 저장소: [GitHub](https://github.com/leike0813/zotero-agents-workflows) · [Gitee 미러](https://gitee.com/leike0813/zotero-agents-workflows)

플러그인과 공식 워크플로 패키지의 버전 번호는 별개입니다. 정식 버전은 `stable`을 선택하고, 테스트할 때는 해당 `beta` 또는 `dev` 채널을 선택하세요. Zotero Agents 설정에서 설치된 패키지 버전과 채널을 확인할 수 있습니다. 호환되지 않는다는 메시지가 나오면 안내에 표시된 Zotero 및 플러그인 버전을 확인한 뒤 업데이트를 다시 확인하세요. 업그레이드 후 개인 라이브러리에서 이전 형식의 분석 결과가 발견되면 [대시보드](#doc/dashboard)에서 마이그레이션 대상을 검토할 수 있습니다.

## 설치 확인

1. Zotero 재시작
2. Zotero 도구모음에서 **Zotero Agents** 아이콘이 표시되어야 합니다
3. 아무 항목이나 우클릭 — **Zotero Agents** 하위 메뉴가 표시되어야 합니다(사용 가능한 Workflow 포함)

우클릭 메뉴에 **📦 공식 Workflow 패키지 설치** 옵션만 표시되는 경우, 공식 패키지가 아직 설치되지 않은 것입니다 — 위의 지침에 따라 설치하세요. 설치 성공 후, [시작하기](#doc/getting-started)로 이동하여 백엔드를 구성하고 첫 번째 Workflow를 실행하세요.
