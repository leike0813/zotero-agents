# Tag Regulator

## 목적

제어된 태그 어휘를 기준으로 Zotero 항목의 태그를 정규화하고, AI를 사용해 가능한 새 태그를 추론합니다.

이 Workflow는 Skill-Runner 백엔드에서 `tag-regulator` 스킬을 호출하여 태그가 어휘에 부합하는지 확인하고 관련 태그를 추천합니다.

## 사용 사례

- 표준에 맞지 않는 태그를 일괄 정리
- 기존 제어된 태그 어휘를 기준으로 항목에 태그를 자동 추천
- 제어된 태그 어휘를 지속해서 업데이트하고 다듬기

## 입력 제약

| 제약 유형 | 설명 |
|---------|------|
| 입력 단위 | 상위 항목 |
| 데이터 원본 | 상위 항목에서 현재 태그와 메타데이터(제목, 저자, 초록 등)를 가져옵니다 |

literature-analysis에서 생성한 다이제스트 Markdown 내장 페이로드가 있으면, 이 Workflow는 추론 품질을 높이기 위해 이를 선택적 컨텍스트로 자동 업로드합니다.

### 실행 방법

- Zotero 항목(상위 항목)을 하나 이상 직접 선택합니다
- 항목을 선택한 뒤 상황에 맞는 메뉴에서 "Tag Regulator"를 선택합니다

## 실행 흐름

```
1. Load Controlled Vocabulary
   └── Read tagVocabularyJson from Zotero preferences
       └── Parse the list of valid tags in the vocabulary

2. Build Request
   └── Collect parent item metadata and current tag list
       └── Write the controlled vocabulary to a temporary YAML file
       └── Upload to Skill-Runner

3. Skill-Runner Processing
   └── Invoke skill_id: "tag-regulator"
       └── Check tag compliance
       └── Generate suggested tags (suggest_tags)

4. Return Results
   └── Apply tag changes (remove non-compliant tags, add recommended tags)
       └── Reconcile suggested tags against the current local vocabulary
       └── Process suggested tags (popup interaction)
```

### 태그 처리 로직

- **remove_tags**: 제어된 어휘에 없는 현재 태그를 제거합니다
- **add_tags**: 메타데이터에서 추론한 태그를 항목에 직접 추가합니다
- **suggest_tags**: AI가 제안한 새 태그로, 사용자 확인이 필요합니다
- **digest_markdown**: 선택적 보강 컨텍스트로, 다이제스트 Markdown 내장 페이로드가 있을 때만 업로드됩니다

### 실시간 동기화 규칙

결과가 반환되면 최신 로컬 상태를 읽습니다:

- `suggest_tag`가 이미 제어된 어휘에 포함되어 있으면 팝업을 표시하지 않고 `add_tags`와 같은 의미로 항목 업데이트에 반영됩니다
- `suggest_tag`가 이미 Staged 영역에 있으면 Staged 영역에 다시 쓰지 않습니다
- 처리되지 않은 제안만 팝업에 표시됩니다

### 예상 소요 시간

| 시나리오 | 논문당 예상 시간 |
|------|-------------|
| 다이제스트 없음(Literature Analysis 미실행) | 약 1분 |
| 다이제스트 있음(Literature Analysis 실행 완료) | 1-3분 |

항목에 이미 다이제스트가 있으면 AI가 요약을 추가 컨텍스트로 사용하므로 추론이 더 정교해지는 대신 시간이 길어집니다.

### 제안 태그 팝업

`suggest_tags`가 있으면 대화상자에서 처리 방법을 선택하도록 안내합니다:

- **추가**: 제어된 태그 어휘에 직접 추가합니다
- **보류**: 나중에 검토할 수 있도록 Staged 영역에 배치합니다
- **거부**: 제안을 무시합니다
- **모두 추가 / 모두 보류 / 모두 거부**: 일괄 처리합니다

대화상자에는 10초 카운트다운이 표시되며, 시간이 초과되면 제안이 자동으로 Staged에 들어갑니다.

## 출력

### 1. 태그 변경
- **remove_tags**: 어휘에 없는 태그를 항목에서 제거합니다
- **add_tags**: 추천 태그를 항목에 추가합니다
- 선택한 Zotero 항목에 직접 적용됩니다

### 2. 제안 태그 처리
- 사용자가 팝업에서 처리 방법을 선택합니다
- 승인된 태그: `tagVocabularyJson` 환경 설정에 추가됩니다
- 보류된 태그: `tagVocabularyStagedJson` 환경 설정에 추가됩니다

## 모델 권장 사항

🟢 경량 모델로 충분합니다. 태그 규제는 본질적으로 단순한 분류 및 매칭 작업이므로 가장 강력한 모델이 필요하지 않습니다.

## 파라미터

| 파라미터 | 유형 | 설명 | 기본값 |
|------|------|------|--------|
| `infer_tag` | boolean | 태그 추론 사용 여부 | `true` |
| `valid_tags_format` | string | 어휘 형식 | `yaml` |
| `tag_note_language` | string | 제안 설명 언어 | `zh-CN` |

### valid_tags_format 사용 가능한 값

- `yaml`: YAML 형식 사용
- `json`: JSON 형식 사용
- `auto`: 자동 감지

## 의존성

- **제어된 태그 어휘**: 먼저 제어된 태그 어휘를 생성해야 합니다. [태그 관리](#doc/synthesis%2Ftags)를 참조하세요
- **백엔드**: Skill-Runner 서비스
- **백엔드 구성**: 백엔드 관리자에서 Skill-Runner 유형의 백엔드를 구성하세요
- **스킬**: `tag-regulator` 스킬이 Skill-Runner에 배포되어 있어야 합니다

## 관련 Workflow

- [태그 관리](#doc/synthesis%2Ftags) — 제어된 태그 어휘를 관리합니다
