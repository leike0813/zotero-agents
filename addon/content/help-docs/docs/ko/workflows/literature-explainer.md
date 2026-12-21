# Interactive Literature Explainer

## 목적

논문에 대해 질문하고 다시 살펴볼 내용을 학습 노트로 정리해 달라고 요청할 수 있습니다.

:::tip 답변의 근거 확인
답변은 출처와 대조합니다. 결론을 활용하기 전에 인용된 구절과 불확실하다고 표시된 부분을 확인하세요.
:::

## 사용 사례

- 논문을 읽는 동안 이해하기 어려운 개념이나 용어가 있을 때
- 논문의 특정 부분 (방법, 실험, 유도)을 더 깊이 파악하고 싶을 때
- AI와 함께 논문의 추론과 기여를 추적하고 싶을 때

## 입력 제약

| 제약 유형 | 설명 |
|---------|------|
| 입력 단위 | 첨부파일 |
| 허용 유형 | `text/markdown`, `text/x-markdown`, `text/plain`, `application/pdf` |
| 상위 항목당 제한 | 최대 1개의 첨부파일 |

### 실행 방법

- PDF 또는 Markdown 첨부파일을 직접 선택
- 상위 항목과 그 첨부 파일을 함께 선택하면 상위 항목을 기준으로 파일 하나를 고릅니다. `createdAt`이 오래된 순으로 정렬하고 시간이 같으면 파일명순으로 정렬합니다. 첫 PDF와 확장자를 제외한 이름이 같은 Markdown을 우선합니다. 일치하는 파일이 없으면 첫 Markdown을, Markdown이 하나도 없으면 첫 PDF를 사용합니다.

## 실행 흐름

```
1. 요청 빌드
   └── 선택한 백엔드에 원본 파일 전송
       └── skill_id: "literature-explainer" 호출

2. 백엔드 처리
   └── 인터랙티브 모드 시작
       └── 대시보드 채팅 패널 열기

3. 사용자 상호작용
   └── 작업 대시보드에서 AI와 대화
       └── 메시지 전송, 답변 확인

4. 대화 종료
   └── 대화를 마치려면 에이전트에게 알려 주세요.
```

### 상호작용 흐름

1. Workflow가 시작되면 작업 대시보드가 자동으로 채팅 패널을 엽니다
2. 채팅 입력창에 질문이나 지시를 입력합니다
3. AI 답변이 패널에 실시간으로 표시됩니다
4. 학습 노트를 남기려면 대화 중에 작성을 요청하세요.
5. 대화를 마치려면 에이전트에게 알려 주세요.

## 예상 소요 시간

대화 횟수에 따라 다릅니다. 문헌 로딩 및 초기화에 약 1-2분이 소요되며, 이후 실시간으로 대화가 진행됩니다.

## 모델 권장 사항

🟡 **웹 검색 기능**을 갖춘 모델이 권장됩니다. Literature Explainer에는 증거 검증 메커니즘이 내장되어 있습니다 — 모델이 웹에서 논문의 인용과 사실을 검증할 수 있으면 검증 품질이 크게 향상됩니다. 웹 접속이 불가능할 경우 검증 기능이 크게 제한되지만, 문헌 콘텐츠에 기반한 추론 및 질의응답은 여전히 가능합니다.

## 출력

완료된 작업이 학습 노트를 반환하면 Zotero가 상위 항목 아래에 새 노트로 저장합니다.

- 유형: `data-zs-note-kind="conversation"`
- 콘텐츠: 질의응답 기록 (HTML 형식), 학습 노트로 보관 가능

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-explainer_note.webp" alt="Literature Explainer 학습 노트" title="Literature Explainer 학습 노트" loading="lazy" /><figcaption>Literature Explainer 학습 노트</figcaption></figure>

## 파라미터

| 파라미터 | 유형 | 설명 | 기본값 |
|------|------|------|--------|
| `language` | string | 대화 언어 | `zh-CN` |

사용 가능한 값: `zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `de-DE`, `fr-FR`, `es-ES`, `ru-RU`. 사용자 지정 입력도 지원됩니다.

## 의존성

- 실행 설정에서 Skill-Runner 또는 ACP 백엔드를 선택하고 모델과 모드를 확인한 뒤 시작하세요.
- 선택한 백엔드에 필요한 스킬 `literature-explainer`

## 관련 Workflow

- [Literature Analysis](#doc/workflows%2Fliterature-analysis) — 문헌 다이제스트를 자동 생성합니다 (먼저 실행 권장)
- [Deep Reading](#doc/workflows%2Fliterature-deep-reading) — 구조화된 심층 독서 보기를 생성합니다
