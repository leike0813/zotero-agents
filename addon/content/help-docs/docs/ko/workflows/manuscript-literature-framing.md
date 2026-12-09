# Manuscript Literature Framing

## 목적

학술 논문의 서론과 관련 연구 절 작성을 지원합니다. 대화를 통해 논문의 위치를 명확히 하고, 관련 문헌을 수집하며, 작성 프레임워크를 분석한 뒤 LaTeX 초안을 생성합니다.

## 사용 사례

- 논문을 작성하면서 문헌 프레임워크를 구성해야 할 때
- 논문의 위치와 독창성을 결정해야 할 때
- 서론 및 관련 연구 절의 LaTeX 초안을 생성해야 할 때

## 입력 제약

| 제약 유형 | 설명 |
|---------|------|
| 입력 단위 | workflow (항목을 선택할 필요 없음) |
| 실행 방법 | 대시보드에서 직접 실행 |

## 실행 흐름

이 Workflow는 대화형으로 실행되며 다음 단계를 거칩니다:

```
1. Paper Information Confirmation
   └── Confirm paper title and research scope
       └── Clarify target journal/venue and writing style

2. Material Collection
   └── Retrieve relevant literature from the Zotero library
       └── Obtain literature metadata and citation information

3. Multi-perspective Framework Analysis
   └── Analyze the paper's positioning in the field
       └── Identify available writing angles and narrative threads

4. Writing Plan
   └── Generate Introduction structure plan
       └── Generate Related Work organization plan

5. Draft Generation
   └── Output Introduction LaTeX draft
       └── Output Related Work LaTeX draft
       └── Include citation mapping and evidence inventory
```

### 상호작용 세부 사항

- 각 단계는 진행하기 전에 사용자 확인이 필요합니다
- 사용자는 대화 중에 방향을 조정할 수 있습니다
- 대시보드에서 진행 상황을 확인할 수 있습니다

## 예상 소요 시간

대화 횟수와 문헌 라이브러리 규모에 따라 달라집니다. AI 분석 단계에는 약 5-10분이 걸리며, 각 단계에서 사용자 확인을 기다리는 시간이 추가됩니다.

## 출력

실행이 완료되면 결과물은 Apply Result 훅을 통해 Zotero 노트로 기록하거나 다운로드할 수 있습니다:

| 결과물 | 형식 | 설명 |
|------|------|------|
| `introduction.tex` | LaTeX | 서론 초안 |
| `related-work.tex` | LaTeX | 관련 연구 초안 |
| `framing-analysis.json` | JSON | 다각도 프레임워크 분석 |
| `writing-plan.json` | JSON | 작성 계획 |
| `evidence-inventory.json` | JSON | 근거/인용 목록 |
| `citation-map.json` | JSON | 인용 매핑 관계 |
| `intent-brief.json` | JSON | 논문 포지셔닝 요약 |

:::tip 결과물 확인
생성된 LaTeX 초안과 기타 결과물은 **대시보드의 결과물 영역**에서 확인할 수 있습니다. 결과물을 LaTeX 원고에 바로 배치하거나 후속 처리를 위해 내보낼 수 있습니다.
:::

## 파라미터

| 파라미터 | 유형 | 설명 | 기본값 |
|------|------|------|--------|
| `paperTitle` | string | 논문 제목 | — |
| `language` | string | 출력 언어 | `auto` |
| `targetVenue` | string | 대상 학술지/학회(선택 사항) | 비어 있음 |
| `articleType` | string | 논문 유형 | `original research` |
| `stylePreference` | string | 문체 선호(선택 사항) | 비어 있음 |

### 문체 예시

- `concise`: 간결한 문체
- `IEEE-like`: IEEE식 문체
- `Nature-like`: Nature식 문체
- `Chinese draft`: 중국어 초안

## 의존성

- **백엔드**: ACP 백엔드
- **Zotero 라이브러리**: 라이브러리에 관련 논문 항목이 있어야 합니다

:::tip 권장 Workflow
최상의 결과를 얻으려면 이 Workflow를 실행하기 전에 다음 준비를 완료하는 것이 좋습니다:
1. 관련 논문을 충분히 수집해 라이브러리에 추가합니다
2. 모든 논문에 [Literature Analysis](#doc/workflows%2Fliterature-analysis)와 [Tag Regulator](#doc/workflows%2Ftag-regulator)를 실행합니다
3. Synthesis Workbench에서 Advance Matching을 실행하고 승인 항목을 처리합니다
4. 관련 [Topic Synthesis](#doc/workflows%2Ftopic-synthesis)를 여러 개 생성합니다
:::

## 모델 권장 사항

🟡 **긴 컨텍스트**를 갖춘 모델을 권장합니다. 서론과 관련 연구를 작성하려면 다수의 논문에서 생성한 다이제스트, 인용 분석, Topic Synthesis 결과를 통합해야 하므로 컨텍스트 윈도가 커야 합니다.

## 관련 Workflow

- [Literature Analysis](#doc/workflows%2Fliterature-analysis) — 논문을 위한 구조화된 지식 기반을 구축합니다
- [Topic Synthesis](#doc/workflows%2Ftopic-synthesis) — 토픽 통합을 먼저 생성한 후 분석 결과를 바탕으로 논문을 작성합니다
