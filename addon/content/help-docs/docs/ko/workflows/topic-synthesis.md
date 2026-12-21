# Topic Synthesis

## 목적

세 단계 자동화 파이프라인을 통해 Topic Synthesis를 생성하여 관련 논문 그룹을 체계적으로 분석하고 통합합니다.

이 Workflow는 Synthesis Workbench의 Topic 생성 흐름에 대응하며, 토픽 시드에서 완성된 분석 보고서까지 처음부터 끝까지 처리하는 흐름을 제공합니다.

## 사용 사례

- 연구 방향을 중심으로 포괄적인 토픽 분석을 생성할 때
- 분류 체계, 핵심 주장, 타임라인, 향후 연구 방향을 자동으로 구성할 때
- 구조화된 통합 분석 보고서를 생성할 때

## 입력 제약

| 제약 유형 | 설명 |
|---------|------|
| 입력 단위 | workflow (항목을 선택할 필요 없음) |
| 실행 방법 | 대시보드에서 실행하거나 Synthesis Workbench에서 실행 |

## 실행 흐름

이 Workflow는 **순차 실행 스킬 3개**로 구성되며, 각 스킬은 자동으로 다음 스킬에 작업을 넘깁니다:

```
1. create-topic-synthesis-prepare
   └── Receive topic seed
       └── Create topic intent
       └── Build paper workset
       └── Prepare analysis context

2. topic-synthesis-core-enrichment
   └── Core enrichment
       └── Write Taxonomy (classification system)
       └── Build Timeline
       └── Extract Claims
       └── Analyze Future Directions
       └── Generate Review Outline
       └── Knowledge graph completion

3. topic-synthesis-finalize
   └── Coverage determination
       └── Generate external context summary
       └── Curation suggestions
       └── Generate final analysis summary
```

## 출력

실행이 완료되면 토픽 통합 결과가 Synthesis 시스템의 영구 저장소에 기록되고 Synthesis Workbench의 Topics 및 Graph 뷰에 반영됩니다.

구체적인 결과물은 다음과 같습니다:

- **토픽 메타데이터**: 이름, 설명, 생성 시각
- **분류 체계**: 계층적 토픽 분류 시스템
- **타임라인 이벤트**: 시간순으로 정리한 주요 이벤트
- **주장**: 추출한 핵심 주장과 그 근거
- **비교**: 다차원 비교 분석
- **향후 연구 방향**: 향후 연구 방향 제안
- **범위**: 문헌 범위 분석
- **보고서**: 통합 분석 보고서

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_overview.webp" alt="Topic Synthesis 개요 페이지" title="Topic Synthesis 개요 페이지" loading="lazy" /><figcaption>Topic Synthesis 개요 페이지</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_taxonomy.webp" alt="Topic Synthesis 분류 페이지" title="Topic Synthesis 분류 페이지" loading="lazy" /><figcaption>Topic Synthesis 분류 페이지</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_claims.webp" alt="Topic Synthesis 주장 페이지" title="Topic Synthesis 주장 페이지" loading="lazy" /><figcaption>Topic Synthesis 주장 페이지</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_compare.webp" alt="Topic Synthesis 비교 페이지" title="Topic Synthesis 비교 페이지" loading="lazy" /><figcaption>Topic Synthesis 비교 페이지</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_future-directions.webp" alt="Topic Synthesis 향후 연구 방향 페이지" title="Topic Synthesis 향후 연구 방향 페이지" loading="lazy" /><figcaption>Topic Synthesis 향후 연구 방향 페이지</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_coverage.webp" alt="Topic Synthesis 범위 페이지" title="Topic Synthesis 범위 페이지" loading="lazy" /><figcaption>Topic Synthesis 범위 페이지</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_report.webp" alt="Topic Synthesis 보고서 페이지" title="Topic Synthesis 보고서 페이지" loading="lazy" /><figcaption>Topic Synthesis 보고서 페이지</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_references.webp" alt="Topic Synthesis 참고문헌 페이지" title="Topic Synthesis 참고문헌 페이지" loading="lazy" /><figcaption>Topic Synthesis 참고문헌 페이지</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_subgraph.webp" alt="Topic Synthesis 논문 하위 그래프" title="Topic Synthesis 논문 하위 그래프" loading="lazy" /><figcaption>Topic Synthesis 논문 하위 그래프</figcaption></figure>

## 파라미터

| 파라미터 | 유형 | 설명 | 기본값 |
|------|------|------|--------|
| `topicSeed` | string | 생성할 토픽을 설명하는 토픽 시드 | — |
| `language` | string | 출력 언어 | `auto` |

### language 설명

- `auto`: 자동 감지(일반적으로 플러그인 UI 언어 사용)
- `zh-CN`: 중국어
- `en-US`: 영어

## 의존성

- **백엔드**: ACP 백엔드
- **Synthesis 시스템**: Synthesis Workbench가 초기화되어 있어야 합니다
- **라이브러리 논문**: 관련 논문 항목이 라이브러리에 충분히 있어야 합니다

:::tip 권장 준비 사항
Topic을 생성하기 전에 다음을 수행하는 것이 좋습니다:
1. 관련 논문이 모두 [Literature Analysis](#doc/workflows%2Fliterature-analysis)를 거쳤는지 확인합니다
2. 관련 논문에 [Tag Regulator](#doc/workflows%2Ftag-regulator)를 실행했는지 확인합니다
3. Synthesis Workbench의 Index 페이지에서 **Advance Matching**(고급 인용 매칭 기반 중복 제거)을 실행합니다
4. Review 페이지에서 모든 승인 항목을 처리합니다(보류 중인 결정은 **적용**해야 함)

정확한 인용 그래프 관계는 Topic Synthesis의 논문 중요도 계산(PageRank, frontier score 등) 품질에 직접 영향을 주므로 Topic 개요의 전반적인 품질을 높여 줍니다.
:::

## 예상 소요 시간

| 토픽 규모 | 예상 시간 |
|---------|---------|
| 소규모 토픽(논문 ≤10편) | 8-12분 |
| 중간 규모 토픽(논문 10-30편) | 12-18분 |
| 대규모 토픽(논문 30편 이상) | 18-25분 |

논문 수가 많으면 증분 업데이트 기능을 사용해 여러 차례 나누어 갱신하는 것이 좋습니다.

## 모델 권장 사항

🔴 **강력한 텍스트 이해 능력과 긴 컨텍스트**를 갖춘 모델을 권장합니다. Topic Synthesis에는 다수의 논문 다이제스트, 인용 관계, 태그 및 개념 지식을 종합적으로 분석해야 하므로 계산량이 많은 작업입니다. 백엔드에서 서브에이전트 위임을 지원하면 다단계 파이프라인을 더 효율적으로 실행할 수 있습니다.

## 관련 Workflow

- [Synthesis Workbench 개요](#doc/synthesis%2Findex) — Synthesis Workbench 사용 가이드
- [Manuscript Literature Framing](#doc/workflows%2Fmanuscript-literature-framing) — Topic Synthesis 결과를 바탕으로 논문 서론을 작성합니다
