use crate::PromotionCheckpoint;
use crate::canonical_literature_artifacts::{
    LITERATURE_SCORE_ARTIFACT_SCHEMA, LITERATURE_SCORE_V2_ARTIFACT_SCHEMA,
    parse_citation_analysis_artifact, parse_literature_score_artifact,
    parse_source_reference_artifact, validate_citation_against_references,
};
use crate::ports::RepositoryPort;
use crate::reference_matching::{
    ReferenceHostCandidate, ReferenceMatchingApplication, ReferenceMatchingPrepareRequest,
    ReferenceMatchingStatus, ReferenceReviewAction, ReferenceReviewDecision,
};
use crate::reference_refresh::{
    REFERENCE_REFRESH_MATERIALIZED_MAX_BYTES, REFERENCE_REFRESH_MATERIALIZED_MAX_JSON_NODES,
    ReferenceArtifactDescriptor, ReferenceArtifactType, ReferenceRefreshApplication,
    ReferenceRefreshApplyCapacity, ReferenceRefreshApplyRequest, ReferenceRefreshItem,
    ReferenceRefreshPayload, ReferenceRefreshPrepareRequest, ReferenceRefreshRun,
    ReferenceRefreshScope, ReferenceRefreshStatus, measure_reference_refresh_apply_request,
    validate_reference_refresh_apply_request,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet, VecDeque};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use synthesis_canonical_store::canonical_json_hash;
use synthesis_repository::{
    CanonicalReferenceRecord, LiteratureMatchingMetadataRecord, OperationRecord,
    RawReferenceRecord, ReferenceArtifactRecord, ReferenceBindingFactRecord,
    ReferenceMatchProposalRecord, ReferenceRedirectFactRecord, ReferenceRedirectGraph,
    ReferenceRevisionReviewRecord, Repository, ReviewPageQuery,
};

const HOST_ARTIFACT_TYPES_PER_ITEM: usize = 4;
use crate::reference::{
    CanonicalMutationReceipt, CanonicalMutationStatus, CanonicalReferenceMutation, HOST_PAGE_LIMIT,
    MAX_HOST_PAGES, MAX_HOST_ROWS, NoopReferenceObservationPort, ReferenceApplicationError,
    ReferenceHostArtifact, ReferenceHostArtifactRead, ReferenceHostItem, ReferenceHostItemsByRef,
    ReferenceHostPort, ReferenceIndexProjection, ReferenceIndexQuery, ReferenceIndexReference,
    ReferenceIndexRow, ReferenceObservation, ReferenceObservationPort, ReferenceProjection,
    ReferenceQuery, collect_host_items, collect_host_items_bounded,
    collect_host_items_with_checkpoint, validate_host_items_page, validate_page_metadata,
};
const REFRESH_JOB_ID: &str = "reference-job:refresh";
const MATCHING_JOB_ID: &str = "reference-job:advanced-matching";
const REFERENCE_CACHE_DIAGNOSTIC_LIMIT: usize = 256;
const REFERENCE_CACHE_DIAGNOSTIC_STRING_LIMIT: usize = 4096;
const REFERENCE_REFRESH_ESTIMATED_BATCH_BYTES: usize =
    REFERENCE_REFRESH_MATERIALIZED_MAX_BYTES - 64 * 1024;
const LITERATURE_MATCHING_METADATA_SCHEMA: &str = "literature_matching_metadata.v1";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReferenceRefreshCommand {
    Run,
    Retry,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReferenceMatchingCommand {
    Run,
    Retry,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct NativeDiagnosticEvent {
    component: &'static str,
    phase: &'static str,
    status: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    code: Option<String>,
    #[serde(flatten)]
    facts: BTreeMap<String, Value>,
}

impl From<NativeDiagnosticEvent> for ReferenceObservation {
    fn from(event: NativeDiagnosticEvent) -> Self {
        Self {
            phase: event.phase,
            status: event.status,
            code: event.code,
            fields: event.facts,
        }
    }
}

impl NativeDiagnosticEvent {
    fn new(component: &'static str, phase: &'static str, status: &'static str) -> Self {
        Self {
            component,
            phase,
            status,
            code: None,
            facts: BTreeMap::new(),
        }
    }

    fn fact(mut self, key: &str, value: impl Serialize) -> Self {
        if let Ok(value) = serde_json::to_value(value) {
            self.facts.insert(key.into(), value);
        }
        self
    }

    fn capability(self, value: impl Serialize) -> Self {
        self.fact("capability", value)
    }
    fn operation_id(self, value: impl Serialize) -> Self {
        self.fact("operationId", value)
    }
    fn returned(self, value: impl Serialize) -> Self {
        self.fact("returned", value)
    }
    fn batch_ordinal(self, value: impl Serialize) -> Self {
        self.fact("batchOrdinal", value)
    }
    fn source_count(self, value: impl Serialize) -> Self {
        self.fact("sourceCount", value)
    }
    fn page(self, value: impl Serialize) -> Self {
        self.fact("page", value)
    }
    fn total(self, value: impl Serialize) -> Self {
        self.fact("total", value)
    }
    fn payload_count(self, value: impl Serialize) -> Self {
        self.fact("payloadCount", value)
    }
    fn actual_bytes(self, value: impl Serialize) -> Self {
        self.fact("actualBytes", value)
    }
    fn limit_bytes(self, value: impl Serialize) -> Self {
        self.fact("limitBytes", value)
    }
    fn actual_json_nodes(self, value: impl Serialize) -> Self {
        self.fact("actualJsonNodes", value)
    }
    fn limit_json_nodes(self, value: impl Serialize) -> Self {
        self.fact("limitJsonNodes", value)
    }
    fn mutation_status(self, value: impl Serialize) -> Self {
        self.fact("semanticStatus", value)
    }
    fn matching_hash(self, value: impl Serialize) -> Self {
        self.fact("matchingHash", value)
    }
    fn proposal_created_count(self, value: impl Serialize) -> Self {
        self.fact("proposalCount", value)
    }
    fn fact_count(self, value: impl Serialize) -> Self {
        self.fact("factCount", value)
    }
    fn warning_count(self, value: impl Serialize) -> Self {
        self.fact("warningCount", value)
    }
    fn code(mut self, value: impl Into<String>) -> Self {
        self.code = Some(value.into());
        self
    }
}

enum RefreshBatchAttempt {
    Converged {
        promoted: bool,
        reference_hash: Option<String>,
        input_hash: Option<String>,
        affected_source_refs: Vec<String>,
        warnings: Vec<String>,
    },
    Split,
    Stale {
        reason: String,
    },
    SkippedStale {
        reason: String,
    },
    Failed {
        code: String,
        capacity: Option<ReferenceRefreshApplyCapacity>,
    },
}

#[derive(Clone, Debug)]
struct ReferenceIndexFactReference {
    raw: RawReferenceRecord,
    binding: Option<ReferenceBindingFactRecord>,
}

#[derive(Clone, Debug)]
struct ReferenceIndexFactRow {
    item: ReferenceHostItem,
    artifact_coverage: String,
    missing_artifacts: Vec<String>,
    rating_score: Option<f64>,
    needs_tag_regulation: Option<bool>,
    references: Vec<ReferenceIndexFactReference>,
    reference_count: usize,
    unbound_reference_count: usize,
}

#[derive(Clone, Copy)]
struct WorkbenchIndexQuery<'a> {
    scope: &'a str,
    search: &'a str,
    binding_status: &'a str,
    artifact_coverage: &'a str,
    projection: &'a str,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LiteratureDigestApplyRequest {
    pub library_id: i64,
    pub item_key: String,
    pub paper_ref: String,
    pub item_type: String,
    pub title: String,
    pub year: String,
    pub date: String,
    pub creators: Vec<String>,
    pub tags: Vec<String>,
    pub collections: Vec<String>,
    pub doi: String,
    pub arxiv: String,
    pub isbn: String,
    pub url: String,
    pub citekey: String,
    pub date_added: String,
    #[serde(default)]
    pub digest: Option<Map<String, Value>>,
    #[serde(default)]
    pub references: Option<Map<String, Value>>,
    #[serde(default)]
    pub citation_analysis: Option<Map<String, Value>>,
    #[serde(default)]
    pub literature_score: Option<Map<String, Value>>,
    #[serde(default)]
    pub literature_matching_metadata: Option<Value>,
    #[serde(default)]
    pub matched_references: Option<Value>,
    #[serde(default)]
    pub source: Option<Value>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CanonicalRevisionReviewRequest {
    pub review_item_id: String,
    pub action: CanonicalRevisionReviewAction,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReferenceIndexRequest {
    pub cursor: Option<String>,
    pub limit: Option<usize>,
    pub include_references: Option<bool>,
    pub source_refs: Option<Vec<String>>,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExternalReferenceRankRequest {
    pub cursor: Option<String>,
    pub limit: Option<usize>,
    pub sort_by: Option<ExternalReferenceRankSort>,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExternalReferenceRankSort {
    ExternalDegree,
    SharedSourceCount,
    Year,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReferenceAttentionRequest {
    pub limit: Option<usize>,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CanonicalRevisionReviewAction {
    Accept,
    Reject,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CanonicalMergePair {
    pub source_effective_canonical_id: String,
    pub target_effective_canonical_id: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EffectiveCanonicalMergeRequest {
    pub source_effective_canonical_id: String,
    pub target_effective_canonical_id: String,
    pub confirm_retarget_group: bool,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CanonicalMergeBatchRequest {
    pub requests: Vec<CanonicalMergePair>,
}

pub(crate) enum CanonicalPersistenceCommand {
    RevisionReview {
        request: CanonicalRevisionReviewRequest,
        operation_id: String,
    },
    Merge {
        request: EffectiveCanonicalMergeRequest,
        operation_id: String,
    },
    MergeBatch {
        request: CanonicalMergeBatchRequest,
        operation_id: String,
    },
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CanonicalMetadataPatch {
    pub title: Option<String>,
    pub normalized_title: Option<String>,
    pub year: Option<String>,
    pub authors: Option<Vec<String>>,
    pub identifiers: Option<BTreeMap<String, String>>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CanonicalMetadataUpdateRequest {
    pub canonical_reference_id: String,
    pub patch: CanonicalMetadataPatch,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CanonicalArchiveRequest {
    pub canonical_reference_id: String,
}

#[derive(Clone)]
struct PlannedMerge {
    source: String,
    target: String,
}

#[derive(Clone, Copy)]
enum MergeFailure {
    InvalidTarget,
    MissingCanonical,
    ConflictingBindings,
    RequiresConfirmation,
}

pub struct ReferenceApplication {
    repository: Arc<RepositoryPort>,
    refresh: ReferenceRefreshApplication,
    matching: ReferenceMatchingApplication,
    host: Arc<dyn ReferenceHostPort>,
    observations: Arc<dyn ReferenceObservationPort>,
    paging_checkpoint: Option<Arc<dyn Fn() + Send + Sync>>,
    mutation: Mutex<()>,
}

impl ReferenceApplication {
    pub fn new(
        repository: Arc<RepositoryPort>,
        refresh: ReferenceRefreshApplication,
        matching: ReferenceMatchingApplication,
        host: Arc<dyn ReferenceHostPort>,
    ) -> Self {
        Self {
            repository,
            refresh,
            matching,
            host,
            observations: Arc::new(NoopReferenceObservationPort),
            paging_checkpoint: None,
            mutation: Mutex::new(()),
        }
    }

    pub fn with_observations(mut self, observations: Arc<dyn ReferenceObservationPort>) -> Self {
        self.observations = observations;
        self
    }

    pub fn with_paging_checkpoint(mut self, checkpoint: Arc<dyn Fn() + Send + Sync>) -> Self {
        self.paging_checkpoint = Some(checkpoint);
        self
    }

    fn emit_debug(&self, event: impl FnOnce() -> NativeDiagnosticEvent) {
        self.observations.emit(event().into());
    }

    pub fn read(
        &self,
        query: ReferenceQuery,
    ) -> Result<ReferenceProjection, ReferenceApplicationError> {
        match query {
            ReferenceQuery::Index(query) => self.read_index(query).map(ReferenceProjection::Index),
        }
    }

    pub fn mutate_canonicals(
        &self,
        mutation: CanonicalReferenceMutation,
        checkpoint: &PromotionCheckpoint<'_>,
    ) -> Result<CanonicalMutationReceipt, ReferenceApplicationError> {
        if mutation.canonical_reference_id().trim().is_empty() {
            return Err(ReferenceApplicationError::InvalidRequest);
        }
        let mutation = match mutation {
            CanonicalReferenceMutation::Archive {
                canonical_reference_id,
            } => CanonicalReferenceMutation::Archive {
                canonical_reference_id: canonical_reference_id.trim().to_owned(),
            },
            CanonicalReferenceMutation::UpdateMetadata {
                canonical_reference_id,
                title,
                normalized_title,
                normalized_title_derived: _,
                year,
                authors,
                identifiers,
            } => {
                if title.is_none()
                    && normalized_title.is_none()
                    && year.is_none()
                    && authors.is_none()
                    && identifiers.is_none()
                {
                    return Err(ReferenceApplicationError::InvalidRequest);
                }
                if title
                    .as_deref()
                    .is_some_and(|value| value.trim().is_empty())
                    || normalized_title
                        .as_deref()
                        .is_some_and(|value| value.trim().is_empty())
                    || year.as_deref().is_some_and(|value| value.trim().is_empty())
                {
                    return Err(ReferenceApplicationError::InvalidRequest);
                }
                let normalized_title_derived = normalized_title.is_none() && title.is_some();
                let normalized_title =
                    normalized_title.or_else(|| title.as_deref().map(normalize_title));
                CanonicalReferenceMutation::UpdateMetadata {
                    canonical_reference_id: canonical_reference_id.trim().to_owned(),
                    title: title.map(|value| value.trim().to_owned()),
                    normalized_title,
                    normalized_title_derived,
                    year: year.map(|value| value.trim().to_owned()),
                    authors,
                    identifiers,
                }
            }
        };
        if checkpoint().is_err() {
            return Ok(CanonicalMutationReceipt {
                canonical_reference_id: mutation.canonical_reference_id().to_owned(),
                status: CanonicalMutationStatus::Stopping,
                idempotent: false,
                blockers: Vec::new(),
            });
        }
        self.commit_canonical_mutation(&mutation)
    }

    pub fn quiesce(&self, timeout: Duration) -> Result<(), String> {
        let deadline = Instant::now() + timeout;
        self.refresh
            .shutdown(deadline.saturating_duration_since(Instant::now()))?;
        if !self
            .matching
            .shutdown(deadline.saturating_duration_since(Instant::now()))
        {
            return Err("reference_matching_shutdown_timeout".into());
        }
        Ok(())
    }

    fn read_index(
        &self,
        query: ReferenceIndexQuery,
    ) -> Result<ReferenceIndexProjection, ReferenceApplicationError> {
        let include_references = query.include_references;
        let (mut projection, facts) = self.read_index_facts(query)?;
        projection.rows = facts
            .into_iter()
            .map(|fact| ReferenceIndexRow {
                paper_ref: fact.item.paper_ref,
                library_id: fact.item.library_id,
                item_key: fact.item.item_key,
                title: fact.item.title,
                year: fact.item.year,
                metadata_hash: fact.item.metadata_hash,
                updated_at: fact.item.updated_at,
                artifact_coverage: fact.artifact_coverage,
                missing_artifacts: fact.missing_artifacts,
                reference_count: fact.reference_count,
                unbound_reference_count: fact.unbound_reference_count,
                references: if include_references {
                    fact.references
                        .into_iter()
                        .map(|reference| reference_index_reference(reference.raw))
                        .collect()
                } else {
                    Vec::new()
                },
            })
            .collect::<Vec<_>>();
        Ok(projection)
    }

    fn read_index_facts(
        &self,
        query: ReferenceIndexQuery,
    ) -> Result<(ReferenceIndexProjection, Vec<ReferenceIndexFactRow>), ReferenceApplicationError>
    {
        if query.limit == 0 || query.limit > 100 || query.source_refs.len() > 250 {
            return Err(ReferenceApplicationError::InvalidRequest);
        }
        let source_filter = query.source_refs.into_iter().collect::<HashSet<_>>();
        let mut items = match self.collect_host_items() {
            Ok(items) => items,
            Err(error) if error == "reverse_host_unavailable" => {
                if self
                    .repository
                    .reference_sources_are_empty()
                    .map_err(|_| ReferenceApplicationError::Unavailable)?
                {
                    Vec::new()
                } else {
                    return Err(ReferenceApplicationError::Unavailable);
                }
            }
            Err(error) => return Err(reference_application_error(&error)),
        };
        if !source_filter.is_empty() {
            items.retain(|item| source_filter.contains(&item.paper_ref));
        }
        let total = items.len();
        let page_items = items
            .into_iter()
            .skip(query.cursor)
            .take(query.limit)
            .collect::<Vec<_>>();
        let rows = self
            .project_reference_index_rows(page_items, None)
            .map_err(|error| reference_application_error(&error))?;
        let next = query.cursor.saturating_add(rows.len());
        let (repository_basis_hash, canonical_basis_hash) = self
            .repository
            .reference_basis_hashes()
            .map_err(|_| ReferenceApplicationError::Unavailable)?;
        let cache_ready = self
            .repository
            .reference_cache_basis()
            .map_err(|_| ReferenceApplicationError::Unavailable)?
            .is_some_and(|row| row.status != "missing");
        Ok((
            ReferenceIndexProjection {
                returned: rows.len(),
                rows: Vec::new(),
                cursor: query.cursor,
                next_cursor: (next < total).then_some(next),
                has_more: next < total,
                total,
                limit: query.limit,
                repository_basis_hash,
                canonical_basis_hash,
                cache_ready,
            },
            rows,
        ))
    }

    #[doc(hidden)]
    pub fn replace_host_for_tests(&mut self, host: Arc<dyn ReferenceHostPort>) {
        self.host = host;
    }

    pub fn apply_literature_digest(
        &self,
        request: LiteratureDigestApplyRequest,
        checkpoint: &PromotionCheckpoint<'_>,
    ) -> Result<Value, String> {
        validate_literature_digest_request(&request)?;
        let source_hash = canonical_json_hash(
            &serde_json::to_value(&request).map_err(|_| "invalid_request".to_owned())?,
        )?;
        let operation_id = format!("literature-digest:{source_hash}");
        {
            if let Some(receipt) = self.repository.reference_operation(&operation_id)?
                && matches!(receipt.status.as_str(), "completed" | "succeeded")
            {
                let mut result = receipt_result_value(&receipt)?;
                result["idempotent"] = Value::Bool(true);
                return Ok(result);
            }
        }

        let digest_hash = literature_artifact_hash(request.digest.as_ref(), "digest")?;
        let references_hash = literature_artifact_hash(request.references.as_ref(), "references")?;
        let citation_hash =
            literature_artifact_hash(request.citation_analysis.as_ref(), "citation_analysis")?;
        let score_hash =
            literature_artifact_hash(request.literature_score.as_ref(), "literature_score")?;
        // The descriptor carries the payload's own schema; a missing score keeps
        // the v1 placeholder used by the existing note path.
        let score_payload_type = request
            .literature_score
            .as_ref()
            .and_then(|score| score.get("schema"))
            .and_then(Value::as_str)
            .unwrap_or(LITERATURE_SCORE_ARTIFACT_SCHEMA);
        let artifacts = vec![
            literature_artifact_descriptor(
                &request.paper_ref,
                ReferenceArtifactType::Digest,
                "digest-markdown",
                request.digest.is_some(),
                &digest_hash,
            )?,
            literature_artifact_descriptor(
                &request.paper_ref,
                ReferenceArtifactType::References,
                "references-json",
                request.references.is_some(),
                &references_hash,
            )?,
            literature_artifact_descriptor(
                &request.paper_ref,
                ReferenceArtifactType::CitationAnalysis,
                "citation-analysis-json",
                request.citation_analysis.is_some(),
                &citation_hash,
            )?,
            literature_artifact_descriptor(
                &request.paper_ref,
                ReferenceArtifactType::LiteratureScore,
                score_payload_type,
                request.literature_score.is_some(),
                &score_hash,
            )?,
        ];
        let item = literature_refresh_item(&request);
        let binding_candidates =
            literature_binding_candidates(self.host.as_ref(), request.matched_references.as_ref())?;
        let prepared = self.refresh.prepare_literature_apply(
            ReferenceRefreshPrepareRequest {
                expected_reference_hash: self.refresh.inspect()?.reference_hash,
                force: false,
                scope: ReferenceRefreshScope::Sources {
                    source_refs: vec![request.paper_ref.clone()],
                },
                items: vec![item],
                artifacts,
            },
            binding_candidates,
        );
        if prepared.status != ReferenceRefreshStatus::Prepared {
            return Err(refresh_status_name(&prepared.status));
        }
        let preparation_id = prepared
            .preparation_id
            .clone()
            .ok_or_else(|| "reference_refresh_preparation_missing".to_owned())?;
        let payloads = prepared
            .reads
            .iter()
            .map(|read| {
                let content = match read.artifact_type {
                    ReferenceArtifactType::References => request
                        .references
                        .clone()
                        .map(Value::Object)
                        .ok_or_else(|| "invalid_request".to_owned())?,
                    ReferenceArtifactType::CitationAnalysis => request
                        .citation_analysis
                        .clone()
                        .map(Value::Object)
                        .ok_or_else(|| "invalid_request".to_owned())?,
                    ReferenceArtifactType::Digest | ReferenceArtifactType::LiteratureScore => {
                        return Err("invalid_request".into());
                    }
                };
                Ok(ReferenceRefreshPayload {
                    locator: read.locator.clone(),
                    expected_hash: read.expected_hash.clone(),
                    status: "available".into(),
                    payload_hash: read.expected_hash.clone(),
                    content,
                    references_basis: None,
                    diagnostics: Vec::new(),
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        let input_reference_count = request
            .references
            .as_ref()
            .and_then(|value| value.get("references"))
            .and_then(Value::as_array)
            .map_or(0, Vec::len);
        let now = now_string();
        let result = json!({
            "ok":true,
            "status":"sidecar_applied",
            "sourceRef":request.paper_ref,
            "source_ref":request.paper_ref,
            "paperRef":request.paper_ref,
            "reference_count":input_reference_count,
            "input_reference_count":input_reference_count,
            "rejected_reference_count":0,
            "warning_reference_count":0,
            "matched_count":0,
            "decision_count":0,
            "stale_canonical_governance":{
                "affected":0,"autoRedirected":0,"autoStaled":0,
                "proposalsCreated":0,"blocked":0
            },
            "operationId":operation_id,
            "idempotent":false,
        });
        let receipt = OperationRecord {
            operation_id: operation_id.clone(),
            operation_type: "literature_digest_apply".into(),
            library_id: request.library_id,
            scope_kind: "paper".into(),
            scope_ref: request.paper_ref.clone(),
            status: "completed".into(),
            label: "Apply literature digest".into(),
            phase: "sidecar_applied".into(),
            progress_mode: "determinate".into(),
            processed_count: 1,
            total_count: 1,
            source_hash,
            diagnostics_json: serde_json::to_string(&json!({"result":result}))
                .map_err(|_| "serialization_failed".to_owned())?,
            created_at: now.clone(),
            started_at: now.clone(),
            completed_at: now.clone(),
            updated_at: now,
            ..OperationRecord::default()
        };
        let metadata = literature_matching_metadata_record(
            &request.paper_ref,
            request.literature_matching_metadata.as_ref(),
            &digest_hash,
            &receipt.updated_at,
        )?;
        let applied = self.refresh.apply_literature_refresh_with_checkpoint(
            ReferenceRefreshApplyRequest {
                preparation_id,
                payloads,
            },
            metadata,
            receipt,
            checkpoint,
        );
        if applied.status != ReferenceRefreshStatus::Promoted {
            return Err(refresh_status_name(&applied.status));
        }
        let result = {
            let receipt = self
                .repository
                .reference_operation(&operation_id)?
                .ok_or_else(|| "operation_receipt_missing".to_owned())?;
            receipt_result_value(&receipt)?
        };
        Ok(result)
    }

    pub fn sidecar_index(&self, request: &ReferenceIndexRequest) -> Result<Value, String> {
        let query = page_query(request.cursor.as_deref(), request.limit, 50, 100)?;
        let include_references = request.include_references.unwrap_or(false);
        let (projection, facts) = self
            .read_index_facts(ReferenceIndexQuery {
                cursor: query.cursor,
                limit: query.limit,
                include_references,
                source_refs: checked_string_list(request.source_refs.as_deref(), 250)?,
            })
            .map_err(|error| error.code().to_owned())?;
        let rows = facts
            .iter()
            .map(|row| workbench_index_row(row, include_references))
            .collect::<Vec<_>>();
        Ok(json!({
            "rows":rows,
            "cursor":projection.cursor.to_string(),
            "next_cursor":projection.next_cursor.map(|value| value.to_string()).unwrap_or_default(),
            "has_more":projection.has_more,
            "returned":projection.returned,
            "total":projection.total,
            "limit":projection.limit,
            "diagnostics":{
                "cache_found":projection.cache_ready,
                "storage":"sqlite",
                "stale":false,
                "warnings":if !projection.cache_ready {
                    vec!["reference index rows are missing"]
                } else {
                    Vec::<&str>::new()
                },
                "recommended_commands":if !projection.cache_ready {
                    vec!["refreshReferenceSidecarNow"]
                } else {
                    Vec::<&str>::new()
                },
                "repository_basis_hash":projection.repository_basis_hash,
                "canonical_basis_hash":projection.canonical_basis_hash,
            },
        }))
    }

    pub fn workbench_index(&self, state: &Value, library_id: i64) -> Result<Value, String> {
        let registry = state
            .get("registry")
            .and_then(Value::as_object)
            .ok_or_else(|| "invalid_request".to_owned())?;
        let requested_scope = registry
            .get("scope")
            .and_then(Value::as_str)
            .unwrap_or("library");
        if !matches!(requested_scope, "all" | "library" | "referenced") {
            return Err("invalid_request".into());
        }
        let scope = if requested_scope == "all" {
            "library"
        } else {
            requested_scope
        };
        let search = registry
            .get("search")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .trim()
            .to_lowercase();
        let artifact_coverage = registry
            .get("artifactCoverage")
            .and_then(Value::as_str)
            .unwrap_or("all");
        if !matches!(
            artifact_coverage,
            "all" | "complete" | "partial" | "missing"
        ) {
            return Err("invalid_request".into());
        }
        let binding_status = registry
            .get("bindingStatus")
            .and_then(Value::as_str)
            .unwrap_or("all");
        if !matches!(
            binding_status,
            "all" | "unbound" | "candidate" | "accepted" | "rejected" | "stale_target"
        ) {
            return Err("invalid_request".into());
        }
        let binding_status = if scope == "library" {
            "all"
        } else {
            binding_status
        };
        let artifact_coverage = if scope == "referenced" {
            "all"
        } else {
            artifact_coverage
        };
        let projection = registry
            .get("projection")
            .and_then(Value::as_str)
            .unwrap_or(
                if registry.get("sourceRefs").is_some() || scope == "referenced" {
                    "references"
                } else {
                    "summary"
                },
            );
        if !matches!(projection, "summary" | "references" | "matches") {
            return Err("invalid_request".into());
        }
        let query = WorkbenchIndexQuery {
            scope,
            search: &search,
            binding_status,
            artifact_coverage,
            projection,
        };
        let mut expanded_source_refs = string_list_field(
            &Value::Object(registry.clone()),
            &["expandedSourceRefs", "expanded_source_refs"],
            100,
        )?
        .into_iter()
        .collect::<HashSet<_>>();
        if registry.get("projection").is_some() {
            expanded_source_refs.clear();
        }
        let cursor_field = registry_field(registry, &["cursor"]);
        let limit_field = registry_field(registry, &["limit"]);
        let expected_basis = registry_field(registry, &["expectedBasis"])
            .map(parse_string)
            .transpose()?;
        let source_refs_field = registry_field(registry, &["sourceRefs"]);
        if source_refs_field.is_some() && (cursor_field.is_some() || limit_field.is_some()) {
            return Err("invalid_request".into());
        }
        if let Some(value) = source_refs_field {
            return self.workbench_index_details(
                library_id,
                expected_basis,
                parse_source_refs(value)?,
                &query,
            );
        }
        if cursor_field.is_some() || limit_field.is_some() || projection == "matches" {
            let cursor = cursor_field
                .map(parse_string)
                .transpose()?
                .unwrap_or_default();
            let limit = checked_limit(limit_field.map(parse_usize).transpose()?, 25, 100)?;
            return self.workbench_index_page(
                library_id,
                cursor,
                limit,
                expected_basis,
                &expanded_source_refs,
                &query,
            );
        }
        let items = self.collect_host_items_bounded(100)?;
        let rows = self.workbench_index_rows(items, &expanded_source_refs, &query, false)?;
        let cache_status = self.reference_cache_status()?;
        Ok(json!({
            "libraryId":library_id,
            "registry":{"rows":rows,"cacheStatus":cache_status},
        }))
    }

    fn workbench_index_rows(
        &self,
        items: Vec<ReferenceHostItem>,
        expanded_source_refs: &HashSet<String>,
        query: &WorkbenchIndexQuery<'_>,
        source_refs: bool,
    ) -> Result<Vec<Value>, String> {
        let WorkbenchIndexQuery {
            scope,
            search,
            binding_status,
            artifact_coverage,
            projection,
        } = *query;
        if projection == "matches"
            && scope == "library"
            && search.is_empty()
            && binding_status == "all"
            && artifact_coverage == "all"
        {
            return Ok(items.iter().map(workbench_host_item_row).collect());
        }
        let rows = self.project_reference_index_rows(items, None)?;
        let target_titles =
            if !search.is_empty() || projection == "references" || !expanded_source_refs.is_empty()
            {
                self.workbench_index_target_titles(&rows)?
            } else {
                HashMap::new()
            };
        let mut rows = rows
            .into_iter()
            .filter_map(|mut row| {
                if scope == "referenced" {
                    row.references.retain(|reference| {
                        workbench_reference_matches(
                            &row.item,
                            reference,
                            &target_titles,
                            search,
                            binding_status,
                        )
                    });
                    if row.references.is_empty() {
                        return None;
                    }
                } else if !search.is_empty() {
                    let mut fields = vec![
                        row.item.title.as_str(),
                        row.item.paper_ref.as_str(),
                        row.item.year.as_str(),
                    ];
                    let target_refs = row
                        .references
                        .iter()
                        .map(workbench_reference_target_ref)
                        .collect::<Vec<_>>();
                    for (reference, target_ref) in row.references.iter().zip(&target_refs) {
                        fields.extend([
                            reference.raw.parsed_title.as_str(),
                            reference.raw.raw_reference.as_str(),
                            target_titles
                                .get(target_ref)
                                .map(String::as_str)
                                .unwrap_or(""),
                        ]);
                    }
                    if !fields.join(" ").to_lowercase().contains(search) {
                        return None;
                    }
                }
                Some(row)
            })
            .collect::<Vec<_>>();
        let read_readiness = !((projection == "matches" && artifact_coverage == "all")
            || (source_refs && projection == "references"));
        if read_readiness {
            let paper_refs = rows
                .iter()
                .map(|row| row.item.paper_ref.clone())
                .collect::<Vec<_>>();
            let host_artifacts = if paper_refs.is_empty() {
                Vec::new()
            } else {
                let readiness = self.host.artifact_readiness(
                    &paper_refs,
                    &[
                        "digest",
                        "references",
                        "citation_analysis",
                        "literature_score",
                    ],
                )?;
                validate_artifact_readiness(&readiness.artifacts, &paper_refs)?;
                readiness.artifacts
            };
            apply_reference_index_host_readiness(&mut rows, &host_artifacts);
            if artifact_coverage != "all" {
                rows.retain(|row| row.artifact_coverage == artifact_coverage);
            }
        }
        if scope == "library" && projection == "summary" && !rows.is_empty() {
            let targets = rows
                .iter()
                .map(|row| (row.item.library_id, row.item.item_key.clone()))
                .collect::<Vec<_>>();
            let active = self.repository.active_tag_audit_keys(&targets)?;
            for (row, key) in rows.iter_mut().zip(targets) {
                row.needs_tag_regulation = Some(active.contains(&key));
            }
        }
        Ok(rows
            .into_iter()
            .map(|row| {
                let mut value = workbench_index_row(
                    &row,
                    projection == "references"
                        || expanded_source_refs.contains(&row.item.paper_ref),
                );
                if let Some(references) = value.get_mut("references").and_then(Value::as_array_mut)
                {
                    for reference in references {
                        let target_ref = reference["target_paper_ref"].as_str().unwrap_or_default();
                        if let Some(title) = target_titles.get(target_ref) {
                            reference["target_title"] = json!(title);
                        }
                    }
                }
                value
            })
            .collect())
    }

    fn workbench_index_target_titles(
        &self,
        rows: &[ReferenceIndexFactRow],
    ) -> Result<HashMap<String, String>, String> {
        let mut titles = rows
            .iter()
            .map(|row| (row.item.paper_ref.clone(), row.item.title.clone()))
            .collect::<HashMap<_, _>>();
        let mut targets = BTreeMap::<i64, BTreeSet<String>>::new();
        for reference in rows.iter().flat_map(|row| &row.references) {
            if let Some(binding) = &reference.binding {
                let target_ref = workbench_reference_target_ref(reference);
                if !titles.contains_key(&target_ref) {
                    targets
                        .entry(binding.library_id)
                        .or_default()
                        .insert(target_ref);
                }
            }
        }
        // Facts were read under a short repository reader; Host I/O happens after it closes.
        for (library_id, refs) in targets {
            let refs = refs.into_iter().collect::<Vec<_>>();
            for batch in refs.chunks(100) {
                let fetched = self.host.get_items_by_ref(batch)?;
                validate_host_items_by_ref_partition(&fetched, batch, library_id)?;
                titles.extend(
                    fetched
                        .items
                        .into_iter()
                        .map(|item| (item.paper_ref, item.title)),
                );
            }
        }
        Ok(titles)
    }

    fn workbench_index_page(
        &self,
        library_id: i64,
        cursor: String,
        limit: usize,
        expected_basis: Option<String>,
        expanded_source_refs: &HashSet<String>,
        query: &WorkbenchIndexQuery<'_>,
    ) -> Result<Value, String> {
        // A continuation cannot be silently re-bound to a different Reference
        // revision: the opaque Host cursor stays valid across Reference writes.
        if !cursor.is_empty() && expected_basis.is_none() {
            return Err("invalid_request".into());
        }
        let repository_revision = self.repository.workbench_index_revision()?;
        // A new traversal has a fresh Host epoch. Bind its query and repository
        // facts first; continuations below still require the entire exact basis.
        if cursor.is_empty()
            && expected_basis.as_deref().is_some_and(|expected| {
                !workbench_index_basis_matches(expected, library_id, repository_revision, query)
            })
        {
            return Err("basis_mismatch".into());
        }
        let page = self.host.list_items_page(&cursor, limit)?;
        validate_host_items_page(&cursor, None, &page)
            .map_err(|_| "reverse_host_result_invalid".to_owned())?;
        if page.limit != limit || page.returned > limit {
            return Err("reverse_host_result_invalid".into());
        }
        validate_workbench_page_items(&page.items, library_id)?;
        let basis = workbench_index_page_basis(
            library_id,
            &page.snapshot_revision,
            repository_revision,
            query,
        );
        if !cursor.is_empty()
            && expected_basis
                .as_deref()
                .is_some_and(|expected| expected != basis)
        {
            return Err("basis_mismatch".into());
        }
        let rows = self.workbench_index_rows(page.items, expanded_source_refs, query, false)?;
        let returned = rows.len();
        let matched_source_refs = rows
            .iter()
            .filter_map(|row| row.get("paper_ref").and_then(Value::as_str))
            .collect::<Vec<_>>();
        let cache_status = self.reference_cache_status()?;
        if self.repository.workbench_index_revision()? != repository_revision {
            return Err("basis_mismatch".into());
        }
        let mut registry = json!({
            "rows":rows,
            "cacheStatus":cache_status,
            "page":{
                "cursor":page.cursor,
                "nextCursor":page.next_cursor,
                "hasMore":page.has_more,
                "returned":returned,
                "limit":limit,
                "basis":basis,
                "total": if query.scope == "library" && query.search.is_empty() && query.binding_status == "all" && query.artifact_coverage == "all" {
                    json!(page.total)
                } else {
                    Value::Null
                },
            },
        });
        if query.projection == "matches" {
            registry["matchedSourceRefs"] = json!(matched_source_refs);
            registry["rows"] = json!([]);
        }
        Ok(json!({"libraryId":library_id,"registry":registry}))
    }

    fn workbench_index_details(
        &self,
        library_id: i64,
        expected_basis: Option<String>,
        source_refs: Vec<String>,
        query: &WorkbenchIndexQuery<'_>,
    ) -> Result<Value, String> {
        let repository_revision = self.repository.workbench_index_revision()?;
        if expected_basis.as_deref().is_some_and(|expected| {
            !workbench_index_basis_matches(expected, library_id, repository_revision, query)
        }) {
            return Err("basis_mismatch".into());
        }
        let fetched = self.host.get_items_by_ref(&source_refs)?;
        validate_host_items_by_ref(&fetched, &source_refs, library_id)?;
        let rows = self.workbench_index_rows(fetched.items, &HashSet::new(), query, true)?;
        let cache_status = self.reference_cache_status()?;
        if self.repository.workbench_index_revision()? != repository_revision {
            return Err("basis_mismatch".into());
        }
        Ok(json!({
            "libraryId":library_id,
            "registry":{"rows":rows,"cacheStatus":cache_status},
        }))
    }

    pub fn rank_external_references(
        &self,
        request: &ExternalReferenceRankRequest,
    ) -> Result<Value, String> {
        let query = page_query(request.cursor.as_deref(), request.limit, 25, 100)?;
        let sort_by = request
            .sort_by
            .unwrap_or(ExternalReferenceRankSort::ExternalDegree);
        let (canonicals, raw, bindings, basis, canonical_basis) =
            self.repository.reference_rank_facts()?;
        let bound = bindings
            .iter()
            .filter(|binding| binding.status != "revoked")
            .map(|binding| binding.canonical_reference_id.as_str())
            .collect::<HashSet<_>>();
        let mut ranked = canonicals
            .into_iter()
            .filter(|canonical| canonical.status == "active")
            .filter(|canonical| !bound.contains(canonical.canonical_reference_id.as_str()))
            .map(|canonical| {
                let source_refs = raw
                    .iter()
                    .filter(|reference| {
                        reference.status == "active"
                            && reference.canonical_reference_id == canonical.canonical_reference_id
                    })
                    .map(|reference| reference.source_ref.clone())
                    .collect::<BTreeSet<_>>()
                    .into_iter()
                    .collect::<Vec<_>>();
                let external_degree = source_refs.len();
                (canonical, source_refs, external_degree)
            })
            .collect::<Vec<_>>();
        ranked.sort_by(|left, right| {
            let metric = match sort_by {
                ExternalReferenceRankSort::Year => right.0.year.cmp(&left.0.year),
                ExternalReferenceRankSort::SharedSourceCount => right.1.len().cmp(&left.1.len()),
                ExternalReferenceRankSort::ExternalDegree => right.2.cmp(&left.2),
            };
            metric
                .then_with(|| left.0.title.cmp(&right.0.title))
                .then_with(|| {
                    left.0
                        .canonical_reference_id
                        .cmp(&right.0.canonical_reference_id)
                })
        });
        let total = ranked.len();
        let items = ranked
            .into_iter()
            .skip(query.cursor)
            .take(query.limit)
            .map(|(canonical, source_refs, external_degree)| {
                json!({
                    "node_id":canonical.canonical_reference_id,
                    "title":canonical.title,
                    "year":canonical.year,
                    "authors":parse_string_array(&canonical.authors_json),
                    "external_degree":external_degree,
                    "shared_source_count":source_refs.len(),
                    "source_paper_refs":source_refs,
                    "reason":if external_degree > 1 {
                        format!("Referenced by {external_degree} library papers")
                    } else {
                        "Referenced by one library paper".to_owned()
                    },
                })
            })
            .collect::<Vec<_>>();
        let next = query.cursor + items.len();
        Ok(json!({
            "ok":true,
            "graph_hash":basis,
            "items":items,
            "cursor":query.cursor.to_string(),
            "nextCursor":if next < total { next.to_string() } else { String::new() },
            "hasMore":next < total,
            "returned":items.len(),
            "total":total,
            "limit":query.limit,
            "diagnostics":{
                "snapshot_found":total > 0,
                "returned_count":items.len(),
                "total_external_nodes":total,
                "limits":{"limit":query.limit,"maxLimit":100},
                "warnings":[],
                "repository_basis_hash":basis,
                "canonical_basis_hash":canonical_basis,
            },
        }))
    }

    pub fn attention_queue(&self, request: &ReferenceAttentionRequest) -> Result<Value, String> {
        let query = checked_limit(request.limit, 25, 100)?;
        let (index_ready, proposals, repository_basis, canonical_basis) =
            self.repository.reference_attention_facts()?;
        let mut items = Vec::new();
        if !index_ready {
            items.push(json!({
                "severity":"error",
                "target":"reference_index",
                "reason":"Reference index is missing.",
                "source_capability":"reference_index.get",
                "suggested_commands":["refreshReferenceSidecarNow"],
            }));
        }
        for proposal in proposals
            .into_iter()
            .filter(|proposal| proposal.status == "open")
        {
            items.push(json!({
                "severity":"warning",
                "target":proposal.proposal_id,
                "reason":"Reference match proposal requires review.",
                "source_capability":"reference_matching.proposals",
                "suggested_commands":[],
                "details":{
                    "kind":proposal.kind,
                    "source_canonical_reference_id":proposal.source_canonical_reference_id,
                    "target_canonical_reference_id":proposal.target_canonical_reference_id,
                },
            }));
        }
        items.sort_by(|left, right| {
            left["target"]
                .as_str()
                .unwrap_or_default()
                .cmp(right["target"].as_str().unwrap_or_default())
        });
        let truncated = items.len() > query;
        items.truncate(query);
        Ok(json!({
            "ok":true,
            "truncated":truncated,
            "items":items,
            "diagnostics":{
                "returned_count":items.len(),
                "limits":{"limit":query,"maxLimit":100},
                "warnings":[],
                "repository_basis_hash":repository_basis,
                "canonical_basis_hash":canonical_basis,
            },
        }))
    }

    pub fn workbench_review(&self, state: &Value, library_id: i64) -> Result<Value, String> {
        let review_state = state.get("reviews").unwrap_or(state);
        let query = review_page_query(review_state)?;
        let cache_status = self.reference_cache_status()?;
        let (
            cleanup_page,
            match_page,
            canonical_context,
            target_candidates,
            reference_open,
            cleanup_open,
        ) = self.repository.reference_review_facts(&query)?;
        let cleanup_proposals = cleanup_page
            .records
            .iter()
            .cloned()
            .map(reference_revision_review_wire)
            .collect::<Vec<_>>();
        let match_proposals = match_page
            .records
            .iter()
            .map(reference_match_proposal_wire)
            .collect::<Result<Vec<_>, _>>()?;
        let canonical_rows = canonical_context
            .iter()
            .cloned()
            .map(canonical_reference_workbench_wire)
            .collect::<Result<Vec<_>, _>>()?;
        let match_target_candidates = target_candidates
            .into_iter()
            .map(canonical_reference_target_candidate_wire)
            .collect::<Vec<_>>();
        let total = match_page.total.max(cleanup_page.total);
        let next = query.offset.saturating_add(query.limit);
        Ok(json!({
            "libraryId":library_id,
            "registry":{
                "rows":[],
                "cleanupProposals":cleanup_proposals,
                "matchProposals":match_proposals,
                "matchTargetCandidates":match_target_candidates,
                "canonicalRows":canonical_rows,
                "cacheStatus":cache_status,
                "reviewPage":{
                    "cursor":query.offset.to_string(),
                    "next_cursor":if next < total { next.to_string() } else { String::new() },
                    "has_more":next < total,
                    "limit":query.limit,
                    "match_total":match_page.total,
                    "cleanup_total":cleanup_page.total,
                },
            },
            "reviews":{
                "summary":{
                    "openCount":reference_open + cleanup_open,
                    "indexCount":cleanup_open,
                    "referenceMatchingCount":reference_open,
                    "conceptCount":0,
                    "topicGraphCount":0,
                },
            },
        }))
    }

    pub fn refresh(
        &self,
        command: ReferenceRefreshCommand,
        checkpoint: &PromotionCheckpoint<'_>,
    ) -> Result<Value, String> {
        self.run_refresh(
            HashSet::new(),
            command == ReferenceRefreshCommand::Retry,
            Some(checkpoint),
        )
    }

    #[cfg(test)]
    pub fn refresh_now(&self) -> Result<Value, String> {
        self.run_refresh(HashSet::new(), false, None)
    }

    #[cfg(test)]
    pub fn retry_refresh(&self) -> Result<Value, String> {
        self.run_refresh(HashSet::new(), true, None)
    }

    pub fn match_references(
        &self,
        command: ReferenceMatchingCommand,
        checkpoint: &PromotionCheckpoint<'_>,
    ) -> Result<Value, String> {
        self.run_matching(command == ReferenceMatchingCommand::Retry, Some(checkpoint))
    }

    #[cfg(test)]
    pub fn run_advanced_matching(&self) -> Result<Value, String> {
        self.run_matching(false, None)
    }

    #[cfg(test)]
    pub fn retry_advanced_matching(&self) -> Result<Value, String> {
        self.run_matching(true, None)
    }

    pub fn apply_proposal_actions(
        &self,
        decisions: &[ReferenceReviewDecision],
        checkpoint: &PromotionCheckpoint<'_>,
    ) -> Result<Value, String> {
        let _mutation = self
            .mutation
            .lock()
            .map_err(|_| "reference_canonical_unavailable".to_owned())?;
        if decisions.is_empty() {
            return Err("invalid_request".into());
        }
        if decisions.len() == 1 {
            return self.apply_proposal_action_locked(&decisions[0], checkpoint);
        }
        let results = decisions
            .iter()
            .map(|decision| self.apply_proposal_action_locked(decision, checkpoint))
            .collect::<Result<Vec<_>, _>>()?;
        let failed_count = results
            .iter()
            .filter(|result| result.get("ok").and_then(Value::as_bool) != Some(true))
            .count();
        let skipped_count = results
            .iter()
            .filter(|result| result.get("idempotent").and_then(Value::as_bool) == Some(true))
            .count();
        let mut result = json!({
            "ok":failed_count == 0,
            "applied_count":results.len() - failed_count - skipped_count,
            "skipped_count":skipped_count,
            "failed_count":failed_count,
            "results":results,
        });
        if failed_count > 0 {
            result["diagnostic"] = json!({
                "code":"reference_match_proposal_batch_partial",
                "severity":"error",
                "message":"One or more Reference review decisions could not be applied.",
                "details":{"failed_count":failed_count},
            });
        }
        Ok(result)
    }

    fn apply_proposal_action_locked(
        &self,
        decision: &ReferenceReviewDecision,
        checkpoint: &PromotionCheckpoint<'_>,
    ) -> Result<Value, String> {
        let decisions = std::slice::from_ref(decision);
        let request = serde_json::to_value(decisions).map_err(|_| "invalid_request")?;
        let operation_id = operation_id("reference-proposal-review", &request)?;
        let (existing, basis, source_hash) = self
            .repository
            .reference_proposal_review_snapshot(&operation_id, decisions)?;
        if let Some(result) = existing {
            return Ok(with_idempotent(result));
        }
        let success_result = json!({
            "ok":true,
            "status":public_review_status(decision.action),
            "proposal_id":decision.proposal_id,
        });
        let mut receipt = completed_receipt(
            &operation_id,
            "reference_proposal_review",
            &basis,
            &success_result,
        )?;
        receipt.basis_kind = "reference_matching_review_chain.v1".into();
        receipt.source_hash = source_hash;
        checkpoint()?;
        let review = self.matching.review_with_receipt(decisions, Some(&receipt));
        if review.status == ReferenceMatchingStatus::ReviewApplied {
            Ok(success_result)
        } else {
            let status = review
                .results
                .first()
                .map(|result| result.status.as_str())
                .unwrap_or("failed");
            Ok(command_error(
                if status == "not_found" {
                    "missing"
                } else {
                    status
                },
                if status == "not_found" {
                    "reference_match_proposal_missing"
                } else {
                    "reference_match_proposal_action_failed"
                },
                json!({"proposalId":decision.proposal_id}),
            ))
        }
    }

    pub fn apply_revision_review(
        &self,
        request: CanonicalRevisionReviewRequest,
        checkpoint: &PromotionCheckpoint<'_>,
    ) -> Result<Value, String> {
        let _mutation = self
            .mutation
            .lock()
            .map_err(|_| "reference_canonical_unavailable".to_owned())?;
        if request.review_item_id.trim().is_empty() {
            return Err("invalid_request".into());
        }
        let request_value = serde_json::to_value(&request.review_item_id)
            .map_err(|_| "invalid_request".to_owned())?;
        let operation_id = operation_id(
            "canonical-revision-review",
            &json!({
                "reviewItemId":request_value,
                "action":match request.action {
                    CanonicalRevisionReviewAction::Accept => "accept",
                    CanonicalRevisionReviewAction::Reject => "reject",
                },
            }),
        )?;
        checkpoint()?;
        self.commit_canonical_persistence(CanonicalPersistenceCommand::RevisionReview {
            request,
            operation_id,
        })
    }

    pub fn merge_canonical(
        &self,
        request: EffectiveCanonicalMergeRequest,
        checkpoint: &PromotionCheckpoint<'_>,
    ) -> Result<Value, String> {
        let _mutation = self
            .mutation
            .lock()
            .map_err(|_| "reference_canonical_unavailable".to_owned())?;
        let request_value = serde_json::to_value(&request).map_err(|_| "invalid_request")?;
        let operation_id = operation_id("canonical-merge", &request_value)?;
        checkpoint()?;
        self.commit_canonical_persistence(CanonicalPersistenceCommand::Merge {
            request,
            operation_id,
        })
    }

    pub fn merge_canonical_batch(
        &self,
        request: CanonicalMergeBatchRequest,
        checkpoint: &PromotionCheckpoint<'_>,
    ) -> Result<Value, String> {
        let _mutation = self
            .mutation
            .lock()
            .map_err(|_| "reference_canonical_unavailable".to_owned())?;
        if request.requests.is_empty() || request.requests.len() > 100 {
            return Err("invalid_request".into());
        }
        let request_value =
            serde_json::to_value(&request.requests).map_err(|_| "invalid_request".to_owned())?;
        let operation_id = operation_id("canonical-merge-batch", &request_value)?;
        checkpoint()?;
        self.commit_canonical_persistence(CanonicalPersistenceCommand::MergeBatch {
            request,
            operation_id,
        })
    }

    fn run_refresh(
        &self,
        requested: HashSet<String>,
        retry: bool,
        checkpoint: Option<&PromotionCheckpoint<'_>>,
    ) -> Result<Value, String> {
        let _mutation = self
            .mutation
            .lock()
            .map_err(|_| "reference_canonical_unavailable".to_owned())?;
        let mut job = self.begin_job(
            REFRESH_JOB_ID,
            "reference_sidecar_refresh",
            if retry { "retrying" } else { "reading_host" },
        )?;
        let outcome = (|| {
            let mut items = self.collect_host_items()?;
            self.emit_debug(|| {
                NativeDiagnosticEvent::new("operation", "items-scanned", "succeeded")
                    .capability("reference_sidecar_refresh")
                    .operation_id(REFRESH_JOB_ID)
                    .returned(items.len())
            });
            if !requested.is_empty() {
                items.retain(|item| requested.contains(&item.paper_ref));
            }
            let host_artifacts = self.collect_host_artifacts()?;
            self.emit_debug(|| {
                NativeDiagnosticEvent::new("operation", "artifacts-scanned", "succeeded")
                    .capability("reference_sidecar_refresh")
                    .operation_id(REFRESH_JOB_ID)
                    .returned(host_artifacts.len())
            });
            let artifacts = complete_artifact_manifest(&items, &host_artifacts)?;
            let run = self.refresh.begin_run()?;
            let refresh_items = items.iter().map(refresh_item).collect::<Vec<_>>();
            let run_scope = if requested.is_empty() {
                ReferenceRefreshScope::Full
            } else {
                ReferenceRefreshScope::Sources {
                    source_refs: items.iter().map(|item| item.paper_ref.clone()).collect(),
                }
            };
            let changed_source_refs = run
                .changed_source_refs(&run_scope, &refresh_items, &artifacts, false)?
                .into_iter()
                .collect::<HashSet<_>>();
            let changed_items = items
                .iter()
                .filter(|item| changed_source_refs.contains(&item.paper_ref))
                .cloned()
                .collect::<Vec<_>>();
            let mut batches = VecDeque::from(partition_refresh_batches(&changed_items, &artifacts));
            let mut processed = BTreeSet::new();
            let mut failed = BTreeSet::new();
            let mut warnings = Vec::new();
            let mut promoted = false;
            let mut failure_code = None;
            let mut failure_capacity = None;
            let mut batch_ordinal = 0;

            while let Some(batch) = batches.pop_front() {
                if checkpoint.is_some_and(|checkpoint| checkpoint().is_err()) {
                    failed.extend(batch.iter().map(|item| item.paper_ref.clone()));
                    for pending in batches {
                        failed.extend(pending.into_iter().map(|item| item.paper_ref));
                    }
                    failure_code = Some("operation_timeout".to_owned());
                    break;
                }
                batch_ordinal += 1;
                let batch_artifacts = artifacts
                    .iter()
                    .filter(|artifact| {
                        batch
                            .binary_search_by(|item| item.paper_ref.cmp(&artifact.paper_ref))
                            .is_ok()
                    })
                    .cloned()
                    .collect::<Vec<_>>();
                match self.run_refresh_batch(
                    &run,
                    &batch,
                    batch_artifacts,
                    batch_ordinal,
                    &mut job,
                    checkpoint,
                )? {
                    RefreshBatchAttempt::Converged {
                        promoted: batch_promoted,
                        reference_hash,
                        input_hash,
                        affected_source_refs,
                        warnings: batch_warnings,
                    } => {
                        promoted |= batch_promoted;
                        processed.extend(batch.iter().map(|item| item.paper_ref.clone()));
                        warnings.extend(batch_warnings);
                        job.source_hash = input_hash.unwrap_or_default();
                        job.basis_value = reference_hash.unwrap_or_default();
                        job.processed_count = processed.len() as i64;
                        job.total_count = items.len() as i64;
                        job.phase = "batching".into();
                        job.progress_mode = "determinate".into();
                        job.updated_at = now_string();
                        job.diagnostics_json = serde_json::to_string(&vec![json!({
                            "batchOrdinal":batch_ordinal,
                            "affectedSourceCount":affected_source_refs.len(),
                        })])
                        .map_err(|_| "serialization_failed")?;
                        self.write_job(&job)?;
                    }
                    RefreshBatchAttempt::Split => {
                        let midpoint = batch.len() / 2;
                        let right = batch[midpoint..].to_vec();
                        let left = batch[..midpoint].to_vec();
                        batches.push_front(right);
                        batches.push_front(left);
                    }
                    RefreshBatchAttempt::SkippedStale { reason } => {
                        failed.extend(batch.iter().map(|item| item.paper_ref.clone()));
                        warnings.push(format!("payload_stale:{}:{}", batch[0].paper_ref, reason));
                    }
                    RefreshBatchAttempt::Stale { .. } => {
                        return Err("reference_refresh_stale_retry_invalid".into());
                    }
                    RefreshBatchAttempt::Failed { code, capacity } => {
                        failed.extend(batch.iter().map(|item| item.paper_ref.clone()));
                        for pending in batches {
                            failed.extend(pending.into_iter().map(|item| item.paper_ref));
                        }
                        failure_code = Some(code);
                        failure_capacity = capacity;
                        break;
                    }
                }
            }

            if failure_code.is_none() && failed.is_empty() && requested.is_empty() {
                match self.run_reference_refresh_full_sweep(
                    &run,
                    &items,
                    batch_ordinal + 1,
                    checkpoint,
                )? {
                    RefreshBatchAttempt::Converged {
                        promoted: sweep_promoted,
                        warnings: sweep_warnings,
                        ..
                    } => {
                        promoted |= sweep_promoted;
                        warnings.extend(sweep_warnings);
                    }
                    RefreshBatchAttempt::Failed { code, capacity } => {
                        failure_code = Some(code);
                        failure_capacity = capacity;
                    }
                    RefreshBatchAttempt::Split => {
                        failure_code = Some("reference_refresh_full_sweep_invalid".into());
                    }
                    RefreshBatchAttempt::Stale { reason }
                    | RefreshBatchAttempt::SkippedStale { reason } => {
                        failure_code = Some(reason);
                    }
                }
            }

            let inspection = run.inspect()?;
            let ok = failure_code.is_none();
            let retryable = !ok || !failed.is_empty();
            Ok(json!({
                "ok":ok,
                "status":if ok {
                    if promoted { "promoted" } else { "unchanged" }
                } else {
                    failure_code.as_deref().unwrap_or("reference_refresh_failed")
                },
                "operation_id":REFRESH_JOB_ID,
                "affected_source_refs":processed.iter().cloned().collect::<Vec<_>>(),
                "processed_paper_refs":processed.into_iter().collect::<Vec<_>>(),
                "failed_paper_refs":failed.into_iter().collect::<Vec<_>>(),
                "warnings":warnings,
                "reference_basis_hash":inspection.reference_hash,
                "input_hash":inspection.input_hash,
                "retryable":retryable,
                "retry":retry,
                "actual_bytes":failure_capacity.map(|capacity|capacity.bytes),
                "limit_bytes":failure_capacity.map(|_|REFERENCE_REFRESH_MATERIALIZED_MAX_BYTES),
                "actual_json_nodes":failure_capacity.map(|capacity|capacity.json_nodes),
                "limit_json_nodes":failure_capacity.map(|_|REFERENCE_REFRESH_MATERIALIZED_MAX_JSON_NODES),
            }))
        })();
        self.finish_job(job, outcome)
    }

    fn run_refresh_batch(
        &self,
        run: &ReferenceRefreshRun<'_>,
        items: &[ReferenceHostItem],
        artifacts: Vec<ReferenceArtifactDescriptor>,
        batch_ordinal: usize,
        job: &mut OperationRecord,
        checkpoint: Option<&PromotionCheckpoint<'_>>,
    ) -> Result<RefreshBatchAttempt, String> {
        let first =
            self.run_refresh_batch_once(run, items, artifacts, batch_ordinal, job, checkpoint)?;
        let RefreshBatchAttempt::Stale { .. } = first else {
            return Ok(first);
        };
        let source_refs = items
            .iter()
            .map(|item| item.paper_ref.clone())
            .collect::<Vec<_>>();
        let refreshed_artifacts =
            complete_artifact_manifest(items, &self.collect_host_artifacts_for(&source_refs)?)?;
        match self.run_refresh_batch_once(
            run,
            items,
            refreshed_artifacts,
            batch_ordinal,
            job,
            checkpoint,
        )? {
            RefreshBatchAttempt::Stale { .. } if items.len() > 1 => Ok(RefreshBatchAttempt::Split),
            RefreshBatchAttempt::Stale { reason } => {
                Ok(RefreshBatchAttempt::SkippedStale { reason })
            }
            result => Ok(result),
        }
    }

    fn run_refresh_batch_once(
        &self,
        run: &ReferenceRefreshRun<'_>,
        items: &[ReferenceHostItem],
        artifacts: Vec<ReferenceArtifactDescriptor>,
        batch_ordinal: usize,
        job: &mut OperationRecord,
        checkpoint: Option<&PromotionCheckpoint<'_>>,
    ) -> Result<RefreshBatchAttempt, String> {
        let source_refs = items
            .iter()
            .map(|item| item.paper_ref.clone())
            .collect::<Vec<_>>();
        self.emit_debug(|| {
            NativeDiagnosticEvent::new("operation", "refresh-batch-started", "started")
                .capability("reference_sidecar_refresh")
                .operation_id(REFRESH_JOB_ID)
                .batch_ordinal(batch_ordinal)
                .source_count(items.len())
        });
        let prepared = run.prepare_refresh(ReferenceRefreshPrepareRequest {
            expected_reference_hash: run.inspect()?.reference_hash,
            force: false,
            scope: ReferenceRefreshScope::Sources {
                source_refs: source_refs.clone(),
            },
            items: items.iter().map(refresh_item).collect(),
            artifacts,
        });
        if prepared.status == ReferenceRefreshStatus::Unchanged {
            return Ok(RefreshBatchAttempt::Converged {
                promoted: false,
                reference_hash: prepared.reference_hash,
                input_hash: prepared.input_hash,
                affected_source_refs: Vec::new(),
                warnings: Vec::new(),
            });
        }
        if prepared.status != ReferenceRefreshStatus::Prepared {
            return Ok(RefreshBatchAttempt::Failed {
                code: refresh_status_name(&prepared.status),
                capacity: None,
            });
        }
        job.phase = "prepared".into();
        job.scope_ref = prepared.preparation_id.clone().unwrap_or_default();
        job.source_hash = prepared.input_hash.clone().unwrap_or_default();
        job.updated_at = now_string();
        let preparation_id = prepared
            .preparation_id
            .clone()
            .ok_or_else(|| "reference_refresh_preparation_missing".to_owned())?;
        if let Err(error) = self.write_job(job) {
            run.discard_preparation(&preparation_id);
            return Err(error);
        }
        let mut payloads = Vec::with_capacity(prepared.reads.len());
        for (group_ordinal, group) in prepared.reads.chunks(2).enumerate() {
            if let Err(error) = refresh_read_admission(checkpoint) {
                run.discard_preparation(&preparation_id);
                return Ok(RefreshBatchAttempt::Failed {
                    code: error,
                    capacity: None,
                });
            }
            let base_ordinal = group_ordinal * 2;
            for index in base_ordinal..base_ordinal + group.len() {
                self.emit_debug(|| {
                    NativeDiagnosticEvent::new("operation", "artifact-read-started", "started")
                        .capability("library.artifacts.read")
                        .operation_id(REFRESH_JOB_ID)
                        .batch_ordinal(batch_ordinal)
                        .page(index)
                        .total(prepared.reads.len())
                });
            }
            let observation_context = self.observations.capture_observation_context();
            let results = std::thread::scope(|scope| {
                group
                    .iter()
                    .map(|read| {
                        let observation_context = observation_context.clone();
                        scope.spawn(move || {
                            let _observation_scope = self
                                .observations
                                .observation_scope(observation_context.as_ref());
                            self.host
                                .read_artifact(&read.locator, &read.expected_hash)
                                .and_then(|payload| refresh_payload(read, payload))
                        })
                    })
                    .collect::<Vec<_>>()
                    .into_iter()
                    .map(|handle| {
                        handle
                            .join()
                            .map_err(|_| "reverse_host_unavailable".to_owned())?
                    })
                    .collect::<Vec<_>>()
            });
            if let Err(error) = refresh_read_admission(checkpoint) {
                run.discard_preparation(&preparation_id);
                return Ok(RefreshBatchAttempt::Failed {
                    code: error,
                    capacity: None,
                });
            }
            for (offset, result) in results.into_iter().enumerate() {
                match result {
                    Ok(payload) => payloads.push(payload),
                    Err(error) => {
                        run.discard_preparation(&preparation_id);
                        self.emit_debug(|| {
                            NativeDiagnosticEvent::new(
                                "operation",
                                "artifact-read-failed",
                                "failed",
                            )
                            .capability("library.artifacts.read")
                            .operation_id(REFRESH_JOB_ID)
                            .batch_ordinal(batch_ordinal)
                            .page(base_ordinal + offset)
                            .total(prepared.reads.len())
                            .code(&error)
                        });
                        return if is_refresh_stale_code(&error) {
                            Ok(RefreshBatchAttempt::Stale { reason: error })
                        } else {
                            Ok(RefreshBatchAttempt::Failed {
                                code: error,
                                capacity: None,
                            })
                        };
                    }
                }
            }
        }
        let apply_request = ReferenceRefreshApplyRequest {
            preparation_id: preparation_id.clone(),
            payloads,
        };
        let capacity = match measure_reference_refresh_apply_request(&apply_request) {
            Ok(capacity) => capacity,
            Err(error) => {
                run.discard_preparation(&preparation_id);
                return Ok(RefreshBatchAttempt::Failed {
                    code: error.into(),
                    capacity: None,
                });
            }
        };
        if let Err(error) = validate_reference_refresh_apply_request(&apply_request) {
            run.discard_preparation(&preparation_id);
            self.emit_debug(|| {
                NativeDiagnosticEvent::new("operation", "refresh-apply-rejected", "failed")
                    .capability("reference_sidecar_refresh")
                    .operation_id(REFRESH_JOB_ID)
                    .batch_ordinal(batch_ordinal)
                    .source_count(items.len())
                    .payload_count(apply_request.payloads.len())
                    .actual_bytes(capacity.bytes)
                    .limit_bytes(REFERENCE_REFRESH_MATERIALIZED_MAX_BYTES)
                    .actual_json_nodes(capacity.json_nodes)
                    .limit_json_nodes(REFERENCE_REFRESH_MATERIALIZED_MAX_JSON_NODES)
                    .code(error)
            });
            return if items.len() > 1 && error == "reference_refresh_payload_too_large" {
                Ok(RefreshBatchAttempt::Split)
            } else {
                Ok(RefreshBatchAttempt::Failed {
                    code: error.into(),
                    capacity: Some(capacity),
                })
            };
        }
        self.emit_debug(|| {
            NativeDiagnosticEvent::new("operation", "refresh-apply-started", "started")
                .capability("reference_sidecar_refresh")
                .operation_id(REFRESH_JOB_ID)
                .batch_ordinal(batch_ordinal)
                .source_count(items.len())
                .payload_count(apply_request.payloads.len())
                .actual_bytes(capacity.bytes)
                .limit_bytes(REFERENCE_REFRESH_MATERIALIZED_MAX_BYTES)
                .actual_json_nodes(capacity.json_nodes)
                .limit_json_nodes(REFERENCE_REFRESH_MATERIALIZED_MAX_JSON_NODES)
        });
        let applied = match checkpoint {
            Some(checkpoint) => run.apply_refresh_with_checkpoint(apply_request, checkpoint),
            None => run.apply_refresh(apply_request),
        };
        if !matches!(
            applied.status,
            ReferenceRefreshStatus::Promoted | ReferenceRefreshStatus::Unchanged
        ) {
            if applied.status == ReferenceRefreshStatus::PayloadStale {
                return Ok(RefreshBatchAttempt::Stale {
                    reason: applied
                        .warnings
                        .first()
                        .cloned()
                        .unwrap_or_else(|| "payload_stale".into()),
                });
            }
            return Ok(RefreshBatchAttempt::Failed {
                code: refresh_status_name(&applied.status),
                capacity: None,
            });
        }
        self.emit_debug(|| {
            NativeDiagnosticEvent::new("operation", "refresh-batch-completed", "succeeded")
                .capability("reference_sidecar_refresh")
                .operation_id(REFRESH_JOB_ID)
                .batch_ordinal(batch_ordinal)
                .source_count(items.len())
                .payload_count(prepared.reads.len())
                .actual_bytes(capacity.bytes)
                .limit_bytes(REFERENCE_REFRESH_MATERIALIZED_MAX_BYTES)
                .actual_json_nodes(capacity.json_nodes)
                .limit_json_nodes(REFERENCE_REFRESH_MATERIALIZED_MAX_JSON_NODES)
        });
        Ok(RefreshBatchAttempt::Converged {
            promoted: applied.status == ReferenceRefreshStatus::Promoted,
            reference_hash: applied.reference_hash,
            input_hash: applied.input_hash,
            affected_source_refs: applied.affected_source_refs,
            warnings: applied.warnings,
        })
    }

    fn run_reference_refresh_full_sweep(
        &self,
        run: &ReferenceRefreshRun<'_>,
        items: &[ReferenceHostItem],
        batch_ordinal: usize,
        checkpoint: Option<&PromotionCheckpoint<'_>>,
    ) -> Result<RefreshBatchAttempt, String> {
        let prepared = run.prepare_refresh(ReferenceRefreshPrepareRequest {
            expected_reference_hash: run.inspect()?.reference_hash,
            force: false,
            scope: ReferenceRefreshScope::FullSweep {
                source_refs: items.iter().map(|item| item.paper_ref.clone()).collect(),
            },
            items: Vec::new(),
            artifacts: Vec::new(),
        });
        if prepared.status == ReferenceRefreshStatus::Unchanged {
            return Ok(RefreshBatchAttempt::Converged {
                promoted: false,
                reference_hash: prepared.reference_hash,
                input_hash: prepared.input_hash,
                affected_source_refs: Vec::new(),
                warnings: Vec::new(),
            });
        }
        if prepared.status != ReferenceRefreshStatus::Prepared {
            return Ok(RefreshBatchAttempt::Failed {
                code: refresh_status_name(&prepared.status),
                capacity: None,
            });
        }
        let preparation_id = prepared
            .preparation_id
            .clone()
            .ok_or_else(|| "reference_refresh_preparation_missing".to_owned())?;
        if !prepared.reads.is_empty() {
            run.discard_preparation(&preparation_id);
            return Ok(RefreshBatchAttempt::Failed {
                code: "reference_refresh_full_sweep_not_converged".into(),
                capacity: None,
            });
        }
        let apply_request = ReferenceRefreshApplyRequest {
            preparation_id,
            payloads: Vec::new(),
        };
        self.emit_debug(|| {
            NativeDiagnosticEvent::new("operation", "refresh-full-sweep", "started")
                .capability("reference_sidecar_refresh")
                .operation_id(REFRESH_JOB_ID)
                .batch_ordinal(batch_ordinal)
                .source_count(items.len())
                .payload_count(0)
        });
        let applied = match checkpoint {
            Some(checkpoint) => run.apply_refresh_with_checkpoint(apply_request, checkpoint),
            None => run.apply_refresh(apply_request),
        };
        if !matches!(
            applied.status,
            ReferenceRefreshStatus::Promoted | ReferenceRefreshStatus::Unchanged
        ) {
            return Ok(RefreshBatchAttempt::Failed {
                code: refresh_status_name(&applied.status),
                capacity: None,
            });
        }
        Ok(RefreshBatchAttempt::Converged {
            promoted: applied.status == ReferenceRefreshStatus::Promoted,
            reference_hash: applied.reference_hash,
            input_hash: applied.input_hash,
            affected_source_refs: applied.affected_source_refs,
            warnings: applied.warnings,
        })
    }

    fn run_matching(
        &self,
        retry: bool,
        checkpoint: Option<&PromotionCheckpoint<'_>>,
    ) -> Result<Value, String> {
        let _mutation = self
            .mutation
            .lock()
            .map_err(|_| "reference_canonical_unavailable".to_owned())?;
        let resume_preparation = retry
            .then(|| self.read_job(MATCHING_JOB_ID))
            .transpose()?
            .flatten()
            .filter(|receipt| receipt.phase == "prepared" && !receipt.scope_ref.is_empty());
        let mut job = self.begin_job(
            MATCHING_JOB_ID,
            "advanced_reference_matching",
            if retry { "retrying" } else { "reading_host" },
        )?;
        let outcome = (|| {
            let items = self.collect_host_items()?;
            let mut candidates = items
                .iter()
                .map(|item| ReferenceHostCandidate {
                    library_id: item.library_id,
                    item_key: item.item_key.clone(),
                    title: item.title.clone(),
                    year: item.year.clone(),
                    authors: item.creators.clone(),
                    doi: item.doi.clone(),
                    arxiv: item.arxiv.clone(),
                    isbn: item.isbn.clone(),
                    url: item.url.clone(),
                    citekey: item.citekey.clone(),
                })
                .collect::<Vec<_>>();
            candidates.sort_by(|left, right| {
                left.library_id
                    .cmp(&right.library_id)
                    .then_with(|| left.item_key.cmp(&right.item_key))
            });
            let host_basis_hash = canonical_json_hash(&json!(candidates))?;
            let inspect = self.matching.inspect()?;
            let Some(reference_hash) = inspect.reference_hash else {
                return Ok(json!({
                    "ok":false,
                    "status":"basis_mismatch",
                    "operation_id":MATCHING_JOB_ID,
                    "retryable":true,
                }));
            };
            let resume_preparation = resume_preparation
                .clone()
                .filter(|receipt| receipt.source_hash == host_basis_hash);
            let preparation_id = if let Some(receipt) = resume_preparation {
                receipt.scope_ref
            } else {
                let prepared = self.matching.prepare(ReferenceMatchingPrepareRequest {
                    expected_reference_hash: Some(reference_hash),
                    host_basis_hash: host_basis_hash.clone(),
                    host_candidates: candidates,
                });
                if prepared.status != ReferenceMatchingStatus::Prepared {
                    return Ok(json!({
                        "ok":false,
                        "status":prepared.status,
                        "operation_id":MATCHING_JOB_ID,
                        "retryable":true,
                        "diagnostics":prepared.diagnostics.into_iter().map(|code| json!({
                            "code":code,
                            "severity":"error",
                        })).collect::<Vec<_>>(),
                    }));
                }
                let preparation_id = prepared
                    .preparation_id
                    .ok_or_else(|| "reference_matching_preparation_missing".to_owned())?;
                job.phase = "prepared".into();
                job.scope_ref = preparation_id.clone();
                job.source_hash = host_basis_hash.clone();
                job.basis_value = prepared.repository_basis_hash.unwrap_or_default();
                job.updated_at = now_string();
                self.write_job(&job)?;
                preparation_id
            };
            let applied = match checkpoint {
                Some(checkpoint) => self.matching.apply_with_checkpoint(
                    &preparation_id,
                    &host_basis_hash,
                    checkpoint,
                ),
                None => self.matching.apply(&preparation_id, &host_basis_hash),
            };
            let ok = applied.status == ReferenceMatchingStatus::Promoted;
            Ok(json!({
                "ok":ok,
                "status":applied.status,
                "operation_id":MATCHING_JOB_ID,
                "matching_hash":applied.matching_hash,
                "proposal_created_count":applied.proposal_count,
                "fact_count":applied.fact_count,
                "warnings":applied.warnings,
                "retryable":!ok,
            }))
        })();
        self.finish_job(job, outcome)
    }

    fn project_reference_index_rows(
        &self,
        items: Vec<ReferenceHostItem>,
        host_artifacts: Option<&[ReferenceHostArtifact]>,
    ) -> Result<Vec<ReferenceIndexFactRow>, String> {
        if items.is_empty() {
            return Ok(Vec::new());
        }
        let source_refs = items
            .iter()
            .map(|item| item.paper_ref.clone())
            .collect::<Vec<_>>();
        let (artifacts, raw_references, redirects, bindings) =
            self.repository.reference_index_facts(&source_refs)?;
        let redirect_graph = ReferenceRedirectGraph::from_records(&redirects)?;

        let artifact_by_key = artifacts
            .into_iter()
            .map(|artifact| {
                (
                    (artifact.paper_ref.clone(), artifact.artifact_type.clone()),
                    artifact,
                )
            })
            .collect::<HashMap<(String, String), ReferenceArtifactRecord>>();
        let binding_by_canonical = bindings
            .into_iter()
            .filter(|binding| binding.status != "revoked")
            .map(|binding| (binding.canonical_reference_id.clone(), binding))
            .collect::<BTreeMap<_, _>>();
        let mut references_by_source = BTreeMap::<String, Vec<_>>::new();
        for raw in raw_references {
            let binding = if raw.canonical_reference_id.is_empty() {
                None
            } else {
                let effective = redirect_graph.resolve(&raw.canonical_reference_id)?;
                binding_by_canonical.get(&effective).cloned()
            };
            references_by_source
                .entry(raw.source_ref.clone())
                .or_default()
                .push(ReferenceIndexFactReference { raw, binding });
        }

        let mut rows = items
            .into_iter()
            .map(|item| {
                let missing_artifacts = [
                    "digest",
                    "references",
                    "citation_analysis",
                    "literature_score",
                ]
                .into_iter()
                .filter(|artifact_type| {
                    let key = (item.paper_ref.clone(), (*artifact_type).into());
                    artifact_by_key
                        .get(&key)
                        .map(|artifact| artifact.status == "available")
                        != Some(true)
                })
                .map(str::to_owned)
                .collect::<Vec<_>>();
                let artifact_coverage = reference_index_artifact_coverage(&missing_artifacts);
                let references = references_by_source
                    .remove(&item.paper_ref)
                    .unwrap_or_default();
                let unbound_reference_count = references
                    .iter()
                    .filter(|reference| reference.binding.is_none())
                    .count();
                ReferenceIndexFactRow {
                    item,
                    artifact_coverage,
                    missing_artifacts,
                    rating_score: None,
                    needs_tag_regulation: None,
                    reference_count: references.len(),
                    unbound_reference_count,
                    references,
                }
            })
            .collect::<Vec<_>>();
        if let Some(host_artifacts) = host_artifacts {
            apply_reference_index_host_readiness(&mut rows, host_artifacts);
        }
        Ok(rows)
    }

    fn reference_cache_status(&self) -> Result<Value, String> {
        let basis = self.repository.reference_cache_basis()?;
        let status = basis
            .as_ref()
            .map(|row| row.status.as_str())
            .filter(|status| {
                matches!(
                    *status,
                    "missing" | "ready" | "stale" | "refreshing" | "failed"
                )
            })
            .unwrap_or("missing");
        let diagnostics = basis
            .as_ref()
            .map(|row| reference_cache_diagnostics(&row.diagnostics_json))
            .unwrap_or_default();
        let mut allowed_actions = if status == "refreshing" {
            Vec::new()
        } else {
            vec!["refreshReferenceSidecarNow"]
        };
        if matches!(status, "stale" | "failed") {
            allowed_actions.push("retryReferenceSidecarRefresh");
        }
        Ok(json!({
            "cache_key":"reference-sidecar:library",
            "status":status,
            "source_hash":basis.as_ref().map(|row|row.source_hash.as_str()).unwrap_or_default(),
            "basis_hash":basis.as_ref().map(|row|row.basis_value.as_str()).unwrap_or_default(),
            "refreshed_at":basis.as_ref().map(|row|row.refreshed_at.as_str()).unwrap_or_default(),
            "updated_at":basis.as_ref().map(|row|row.updated_at.as_str()).unwrap_or_default(),
            "diagnostics":diagnostics,
            "allowed_actions":allowed_actions,
        }))
    }

    fn collect_host_items_bounded(
        &self,
        max_rows: usize,
    ) -> Result<Vec<ReferenceHostItem>, String> {
        collect_host_items_bounded(self.host.as_ref(), max_rows)
            .map_err(|error| error.code().to_owned())
    }

    fn collect_host_items(&self) -> Result<Vec<ReferenceHostItem>, String> {
        match self.paging_checkpoint.as_deref() {
            Some(checkpoint) => collect_host_items_with_checkpoint(self.host.as_ref(), checkpoint),
            None => collect_host_items(self.host.as_ref()),
        }
        .map_err(|error| error.code().to_owned())
    }

    fn collect_host_artifacts(&self) -> Result<Vec<ReferenceHostArtifact>, String> {
        self.collect_host_artifacts_for(&[])
    }

    fn collect_host_artifacts_for(
        &self,
        paper_refs: &[String],
    ) -> Result<Vec<ReferenceHostArtifact>, String> {
        let mut cursor = String::new();
        let mut revision: Option<String> = None;
        let mut seen = HashSet::new();
        let mut artifacts = Vec::new();
        for _ in 0..MAX_HOST_PAGES {
            let page = self
                .host
                .scan_artifacts_page(&cursor, HOST_PAGE_LIMIT, paper_refs, &[])?;
            validate_artifact_page(
                &cursor,
                &page.cursor,
                page.returned,
                page.artifacts.len(),
                page.limit,
                page.has_more,
                &page.next_cursor,
            )?;
            if page.snapshot_revision.is_empty()
                || revision
                    .as_ref()
                    .is_some_and(|expected| expected != &page.snapshot_revision)
            {
                return Err("reverse_host_snapshot_changed".into());
            }
            revision.get_or_insert_with(|| page.snapshot_revision.clone());
            if !seen.insert(page.cursor.clone()) {
                return Err("reverse_host_page_cycle".into());
            }
            artifacts.extend(page.artifacts);
            if artifacts.len() > MAX_HOST_ROWS * 4 {
                return Err("reverse_host_input_too_large".into());
            }
            if !page.has_more {
                artifacts.sort_by(|left, right| {
                    left.paper_ref
                        .cmp(&right.paper_ref)
                        .then_with(|| left.artifact_type.cmp(&right.artifact_type))
                });
                return Ok(artifacts);
            }
            cursor = page.next_cursor;
        }
        Err("reverse_host_page_limit_exceeded".into())
    }

    fn begin_job(
        &self,
        operation_id: &str,
        operation_type: &str,
        phase: &str,
    ) -> Result<OperationRecord, String> {
        let now = now_string();
        let previous = self.read_job(operation_id)?;
        if previous
            .as_ref()
            .is_some_and(|operation| operation.status == "running")
            && phase != "retrying"
        {
            return Err("operation_in_progress".into());
        }
        let record = OperationRecord {
            operation_id: operation_id.into(),
            operation_type: operation_type.into(),
            scope_kind: "library".into(),
            scope_ref: String::new(),
            status: "running".into(),
            label: operation_type.replace('_', " "),
            phase: phase.into(),
            progress_mode: "indeterminate".into(),
            created_at: previous
                .as_ref()
                .map(|operation| operation.created_at.clone())
                .filter(|value| !value.is_empty())
                .unwrap_or_else(|| now.clone()),
            started_at: now.clone(),
            updated_at: now,
            ..OperationRecord::default()
        };
        self.write_job(&record)?;
        self.emit_debug(|| {
            NativeDiagnosticEvent::new("operation", "operation-started", "started")
                .capability(operation_type)
                .operation_id(operation_id)
        });
        Ok(record)
    }

    fn finish_job(
        &self,
        mut job: OperationRecord,
        outcome: Result<Value, String>,
    ) -> Result<Value, String> {
        let now = now_string();
        match outcome {
            Ok(result) => {
                let ok = result.get("ok").and_then(Value::as_bool) != Some(false);
                job.status = if ok { "completed" } else { "failed" }.into();
                job.phase = if ok { "completed" } else { "failed" }.into();
                job.processed_count = result
                    .get("affected_source_refs")
                    .and_then(Value::as_array)
                    .map(|rows| rows.len() as i64)
                    .or_else(|| result.get("proposal_created_count").and_then(Value::as_i64))
                    .unwrap_or_default();
                job.failed_count = if ok { 0 } else { 1 };
                job.diagnostics_json = serde_json::to_string(&vec![json!({"result":result})])
                    .map_err(|_| "serialization_failed")?;
                job.completed_at = now.clone();
                job.updated_at = now;
                self.write_job(&job)?;
                if ok {
                    self.emit_debug(|| {
                        operation_result_event(
                            NativeDiagnosticEvent::new(
                                "operation",
                                "operation-completed",
                                "succeeded",
                            )
                            .capability(&job.operation_type)
                            .operation_id(&job.operation_id),
                            &result,
                        )
                    });
                } else {
                    self.emit_debug(|| {
                        operation_result_event(
                            NativeDiagnosticEvent::new("operation", "operation-failed", "failed")
                                .capability(&job.operation_type)
                                .operation_id(&job.operation_id)
                                .code(
                                    result
                                        .get("status")
                                        .and_then(Value::as_str)
                                        .unwrap_or("operation_failed"),
                                ),
                            &result,
                        )
                    });
                }
                Ok(result)
            }
            Err(error) => {
                job.status = "failed".into();
                job.phase = "failed".into();
                job.failed_count = 1;
                job.diagnostics_json = serde_json::to_string(&vec![json!({"code":error})])
                    .map_err(|_| "serialization_failed")?;
                job.completed_at = now.clone();
                job.updated_at = now;
                self.write_job(&job)?;
                self.emit_debug(|| {
                    NativeDiagnosticEvent::new("operation", "operation-failed", "failed")
                        .capability(&job.operation_type)
                        .operation_id(&job.operation_id)
                        .code(&error)
                });
                Err(error)
            }
        }
    }

    fn read_job(&self, operation_id: &str) -> Result<Option<OperationRecord>, String> {
        self.repository.reference_operation(operation_id)
    }

    fn write_job(&self, record: &OperationRecord) -> Result<(), String> {
        self.repository.write_reference_operation(record)
    }

    fn commit_canonical_persistence(
        &self,
        command: CanonicalPersistenceCommand,
    ) -> Result<Value, String> {
        self.repository.with_writer(|repository| {
            repository.transaction(|repository| execute_canonical_persistence(repository, command))
        })
    }

    fn commit_canonical_mutation(
        &self,
        mutation: &CanonicalReferenceMutation,
    ) -> Result<CanonicalMutationReceipt, ReferenceApplicationError> {
        self.repository
            .with_writer(|repository| {
                repository
                    .transaction(|repository| execute_canonical_mutation(repository, mutation))
            })
            .map_err(|_| ReferenceApplicationError::Unavailable)
    }
}
pub(crate) fn execute_canonical_persistence(
    repository: &mut Repository,
    command: CanonicalPersistenceCommand,
) -> Result<Value, String> {
    match command {
        CanonicalPersistenceCommand::RevisionReview {
            request,
            operation_id,
        } => execute_revision_review(repository, request, operation_id),
        CanonicalPersistenceCommand::Merge {
            request,
            operation_id,
        } => execute_canonical_merge(repository, request, operation_id),
        CanonicalPersistenceCommand::MergeBatch {
            request,
            operation_id,
        } => execute_canonical_merge_batch(repository, request, operation_id),
    }
}

fn execute_revision_review(
    repository: &mut Repository,
    request: CanonicalRevisionReviewRequest,
    operation_id: String,
) -> Result<Value, String> {
    if let Some(result) = receipt_result(repository, &operation_id)? {
        return Ok(with_idempotent(result));
    }
    let Some(mut review) = repository
        .list_reference_revision_reviews()?
        .into_iter()
        .find(|review| review.review_id == request.review_item_id)
    else {
        return Ok(command_error(
            "missing",
            "canonical_revision_review_missing",
            json!({"reviewItemId":request.review_item_id}),
        ));
    };
    let basis = canonical_basis_hash(repository)?;
    let now = now_string();
    let result = match request.action {
        CanonicalRevisionReviewAction::Reject => {
            review.status = "rejected".into();
            review.updated_at = now.clone();
            repository.upsert_reference_revision_review_record(&review)?;
            json!({
                "ok":true,
                "status":"rejected",
                "review_item_id":review.review_id,
            })
        }
        CanonicalRevisionReviewAction::Accept => {
            let payload: Value =
                serde_json::from_str(&review.payload_json).unwrap_or_else(|_| json!({}));
            let source = review.canonical_reference_id.clone();
            let target = successor_id(&payload, repository, &source)?;
            if let Some(target) = target {
                let plan = match plan_merge(repository, &source, &target, true)? {
                    Ok(plan) => plan,
                    Err(_) => {
                        return Ok(command_error(
                            "blocked",
                            "canonical_revision_successor_invalid",
                            json!({"source":source,"target":target}),
                        ));
                    }
                };
                repository.upsert_canonical_reference_redirect(&ReferenceRedirectFactRecord {
                    from_canonical_reference_id: plan.source.clone(),
                    to_canonical_reference_id: plan.target.clone(),
                    reason: "canonical_revision_review_accept".into(),
                    diagnostics_json: "[]".into(),
                    created_at: now.clone(),
                    updated_at: now.clone(),
                })?;
                repository.mark_reference_dependent_caches_stale(
                    "canonical_revision_review_accept",
                    &now,
                )?;
                review.status = "approved".into();
                review.updated_at = now.clone();
                repository.upsert_reference_revision_review_record(&review)?;
                json!({
                    "ok":true,
                    "status":"approved",
                    "review_item_id":review.review_id,
                    "action":"redirect_to_successor",
                })
            } else {
                let blockers = canonical_archive_blockers(repository, &source)?;
                if !blockers.is_empty() {
                    return Ok(command_error(
                        "blocked",
                        "canonical_revision_orphan_cleanup_blocked",
                        json!({"canonicalReferenceId":source,"blockers":blockers}),
                    ));
                }
                let Some(mut canonical) =
                    repository
                        .list_canonical_references()?
                        .into_iter()
                        .find(|canonical| {
                            canonical.canonical_reference_id == source
                                && canonical.status == "active"
                        })
                else {
                    return Ok(command_error(
                        "blocked",
                        "canonical_revision_source_missing",
                        json!({"canonicalReferenceId":source}),
                    ));
                };
                canonical.status = "archived".into();
                canonical.updated_at = now.clone();
                repository.upsert_canonical_reference_record(&canonical)?;
                review.status = "approved".into();
                review.updated_at = now.clone();
                repository.upsert_reference_revision_review_record(&review)?;
                json!({
                    "ok":true,
                    "status":"approved",
                    "review_item_id":review.review_id,
                    "action":"mark_stale",
                })
            }
        }
    };
    repository.upsert_operation(&completed_receipt(
        &operation_id,
        "canonical_revision_review",
        &basis,
        &result,
    )?)?;
    Ok(result)
}

fn execute_canonical_merge(
    repository: &mut Repository,
    request: EffectiveCanonicalMergeRequest,
    operation_id: String,
) -> Result<Value, String> {
    if let Some(result) = receipt_result(repository, &operation_id)? {
        return Ok(with_idempotent(result));
    }
    let basis = canonical_basis_hash(repository)?;
    let plan = match plan_merge(
        repository,
        request.source_effective_canonical_id.trim(),
        request.target_effective_canonical_id.trim(),
        request.confirm_retarget_group,
    )? {
        Ok(plan) => plan,
        Err(failure) => {
            return Ok(merge_failure_result(
                failure,
                "canonical_merge",
                &request.source_effective_canonical_id,
                &request.target_effective_canonical_id,
            ));
        }
    };
    let now = now_string();
    repository.upsert_canonical_reference_redirect(&ReferenceRedirectFactRecord {
        from_canonical_reference_id: plan.source.clone(),
        to_canonical_reference_id: plan.target.clone(),
        reason: "canonical_revision_manual_merge".into(),
        diagnostics_json: "[]".into(),
        created_at: now.clone(),
        updated_at: now.clone(),
    })?;
    repository.mark_reference_dependent_caches_stale("canonical_revision_manual_merge", &now)?;
    let result = json!({
        "ok":true,
        "status":"merged",
        "source_effective_canonical_id":plan.source,
        "target_effective_canonical_id":plan.target,
    });
    repository.upsert_operation(&completed_receipt(
        &operation_id,
        "canonical_reference_merge",
        &basis,
        &result,
    )?)?;
    Ok(result)
}

fn execute_canonical_merge_batch(
    repository: &mut Repository,
    request: CanonicalMergeBatchRequest,
    operation_id: String,
) -> Result<Value, String> {
    if let Some(result) = receipt_result(repository, &operation_id)? {
        return Ok(with_idempotent(result));
    }
    let basis = canonical_basis_hash(repository)?;
    let mut plans = Vec::with_capacity(request.requests.len());
    let mut seen_sources = HashSet::new();
    for pair in &request.requests {
        let plan = match plan_merge(
            repository,
            pair.source_effective_canonical_id.trim(),
            pair.target_effective_canonical_id.trim(),
            true,
        )? {
            Ok(plan) => plan,
            Err(failure) => {
                return Ok(batch_merge_error(
                    request.requests.len(),
                    merge_failure_code(failure, "canonical_revision_merge"),
                ));
            }
        };
        if !seen_sources.insert(plan.source.clone()) {
            return Ok(batch_merge_error(
                request.requests.len(),
                "canonical_revision_merge_duplicate_source",
            ));
        }
        plans.push(plan);
    }
    if creates_redirect_cycle(repository, &plans)? {
        return Ok(batch_merge_error(
            request.requests.len(),
            "canonical_revision_merge_cycle",
        ));
    }
    let now = now_string();
    let mut results = Vec::with_capacity(plans.len());
    for plan in plans {
        let proposal_id = proposal_id_for_merge(&plan.source, &plan.target)?;
        repository.upsert_reference_match_proposal(&ReferenceMatchProposalRecord {
            proposal_id: proposal_id.clone(),
            kind: "canonical_merge".into(),
            status: "accepted".into(),
            source_canonical_reference_id: plan.source.clone(),
            source_raw_reference_ids_json: "[]".into(),
            target_canonical_reference_id: plan.target.clone(),
            confidence: "manual".into(),
            score: 1.0,
            reasons_json: "[\"canonical_revision_manual_merge\"]".into(),
            evidence_json: "{\"canonical_revision\":true}".into(),
            diagnostics_json: "[]".into(),
            basis_hash: basis.clone(),
            source_hash: canonical_json_hash(&json!({
                "source":plan.source,
                "target":plan.target,
            }))?,
            created_at: now.clone(),
            updated_at: now.clone(),
            ..ReferenceMatchProposalRecord::default()
        })?;
        repository.upsert_canonical_reference_redirect(&ReferenceRedirectFactRecord {
            from_canonical_reference_id: plan.source.clone(),
            to_canonical_reference_id: plan.target.clone(),
            reason: "canonical_revision_manual_merge".into(),
            diagnostics_json: "[]".into(),
            created_at: now.clone(),
            updated_at: now.clone(),
        })?;
        results.push(json!({
            "ok":true,
            "status":"accepted",
            "proposal_id":proposal_id,
            "source_effective_canonical_id":plan.source,
            "target_effective_canonical_id":plan.target,
        }));
    }
    repository.mark_reference_dependent_caches_stale("canonical_revision_manual_merge", &now)?;
    let result = json!({
        "ok":true,
        "applied_count":results.len(),
        "failed_count":0,
        "results":results,
    });
    repository.upsert_operation(&completed_receipt(
        &operation_id,
        "canonical_reference_merge_batch",
        &basis,
        &result,
    )?)?;
    Ok(result)
}

fn execute_canonical_mutation(
    repository: &mut Repository,
    mutation: &CanonicalReferenceMutation,
) -> Result<CanonicalMutationReceipt, String> {
    match mutation {
        CanonicalReferenceMutation::Archive {
            canonical_reference_id,
        } => execute_canonical_archive(repository, canonical_reference_id),
        CanonicalReferenceMutation::UpdateMetadata {
            canonical_reference_id,
            title,
            normalized_title,
            normalized_title_derived,
            year,
            authors,
            identifiers,
        } => execute_canonical_metadata_update(
            repository,
            canonical_reference_id,
            title.as_deref(),
            normalized_title.as_deref(),
            *normalized_title_derived,
            year.as_deref(),
            authors.as_ref(),
            identifiers.as_ref(),
        ),
    }
}

fn execute_canonical_archive(
    repository: &mut Repository,
    canonical_reference_id: &str,
) -> Result<CanonicalMutationReceipt, String> {
    let operation_id = operation_id(
        "canonical-archive",
        &json!({"canonicalReferenceId":canonical_reference_id}),
    )?;
    if repository
        .get_operation(&operation_id)?
        .is_some_and(|receipt| matches!(receipt.status.as_str(), "completed" | "succeeded"))
    {
        return Ok(CanonicalMutationReceipt {
            canonical_reference_id: canonical_reference_id.to_owned(),
            status: CanonicalMutationStatus::Archived,
            idempotent: true,
            blockers: Vec::new(),
        });
    }
    let basis = canonical_basis_hash(repository)?;
    let blockers = canonical_archive_blockers(repository, canonical_reference_id)?;
    if !blockers.is_empty() {
        return Ok(CanonicalMutationReceipt {
            canonical_reference_id: canonical_reference_id.to_owned(),
            status: CanonicalMutationStatus::Blocked,
            idempotent: false,
            blockers,
        });
    }
    let Some(mut canonical) =
        repository
            .list_canonical_references()?
            .into_iter()
            .find(|canonical| {
                canonical.canonical_reference_id == canonical_reference_id
                    && canonical.status == "active"
            })
    else {
        return Ok(CanonicalMutationReceipt {
            canonical_reference_id: canonical_reference_id.to_owned(),
            status: CanonicalMutationStatus::MissingCanonical,
            idempotent: false,
            blockers: Vec::new(),
        });
    };
    let now = now_string();
    canonical.status = "archived".into();
    canonical.updated_at = now;
    repository.upsert_canonical_reference_record(&canonical)?;
    repository.upsert_operation(&completed_receipt(
        &operation_id,
        "canonical_reference_archive",
        &basis,
        &json!({
            "ok":true,
            "status":"archived",
            "canonical_reference_id":canonical_reference_id,
        }),
    )?)?;
    Ok(CanonicalMutationReceipt {
        canonical_reference_id: canonical_reference_id.to_owned(),
        status: CanonicalMutationStatus::Archived,
        idempotent: false,
        blockers: Vec::new(),
    })
}

#[allow(clippy::too_many_arguments)]
fn execute_canonical_metadata_update(
    repository: &mut Repository,
    canonical_reference_id: &str,
    title: Option<&str>,
    normalized_title: Option<&str>,
    normalized_title_derived: bool,
    year: Option<&str>,
    authors: Option<&Vec<String>>,
    identifiers: Option<&BTreeMap<String, String>>,
) -> Result<CanonicalMutationReceipt, String> {
    let request_normalized_title = if normalized_title_derived {
        Value::Null
    } else {
        serde_json::to_value(normalized_title).map_err(|_| "serialization_failed".to_owned())?
    };
    let request = json!({
        "canonicalReferenceId":canonical_reference_id,
        "patch":{
            "title":title,
            "normalizedTitle":request_normalized_title,
            "year":year,
            "authors":authors,
            "identifiers":identifiers,
        },
    });
    let operation_id = operation_id("canonical-metadata", &request)?;
    if repository
        .get_operation(&operation_id)?
        .is_some_and(|receipt| matches!(receipt.status.as_str(), "completed" | "succeeded"))
    {
        return Ok(CanonicalMutationReceipt {
            canonical_reference_id: canonical_reference_id.to_owned(),
            status: CanonicalMutationStatus::Updated,
            idempotent: true,
            blockers: Vec::new(),
        });
    }
    let basis = canonical_basis_hash(repository)?;
    let Some(mut canonical) =
        repository
            .list_canonical_references()?
            .into_iter()
            .find(|canonical| {
                canonical.canonical_reference_id == canonical_reference_id
                    && canonical.status == "active"
            })
    else {
        return Ok(CanonicalMutationReceipt {
            canonical_reference_id: canonical_reference_id.to_owned(),
            status: CanonicalMutationStatus::MissingCanonical,
            idempotent: false,
            blockers: Vec::new(),
        });
    };
    if repository.list_reference_bindings()?.iter().any(|binding| {
        binding.canonical_reference_id == canonical_reference_id && binding.status != "revoked"
    }) {
        return Ok(CanonicalMutationReceipt {
            canonical_reference_id: canonical_reference_id.to_owned(),
            status: CanonicalMutationStatus::BoundToZotero,
            idempotent: false,
            blockers: vec!["binding".into()],
        });
    }
    if let Some(title) = title {
        canonical.title = title.into();
        if normalized_title.is_none() {
            canonical.normalized_title = normalize_title(title);
        }
    }
    if let Some(normalized_title) = normalized_title {
        canonical.normalized_title = normalized_title.into();
    }
    if let Some(year) = year {
        canonical.year = year.into();
    }
    if let Some(authors) = authors {
        canonical.authors_json =
            serde_json::to_string(authors).map_err(|_| "serialization_failed".to_owned())?;
    }
    if let Some(identifiers) = identifiers {
        canonical.identifiers_json =
            serde_json::to_string(identifiers).map_err(|_| "serialization_failed".to_owned())?;
    }
    canonical.metadata_hash = canonical_json_hash(&json!({
        "title":canonical.title,
        "normalizedTitle":canonical.normalized_title,
        "year":canonical.year,
        "authors":serde_json::from_str::<Value>(&canonical.authors_json).unwrap_or(json!([])),
        "identifiers":serde_json::from_str::<Value>(&canonical.identifiers_json).unwrap_or(json!({})),
    }))?;
    let now = now_string();
    canonical.updated_at = now.clone();
    repository.upsert_canonical_reference_record(&canonical)?;
    repository.mark_reference_dependent_caches_stale("canonical_metadata_update", &now)?;
    repository.upsert_operation(&completed_receipt(
        &operation_id,
        "canonical_reference_metadata",
        &basis,
        &json!({
            "ok":true,
            "status":"updated",
            "canonical_reference_id":canonical_reference_id,
        }),
    )?)?;
    Ok(CanonicalMutationReceipt {
        canonical_reference_id: canonical_reference_id.to_owned(),
        status: CanonicalMutationStatus::Updated,
        idempotent: false,
        blockers: Vec::new(),
    })
}

fn operation_result_event(
    mut event: NativeDiagnosticEvent,
    result: &Value,
) -> NativeDiagnosticEvent {
    if let Some(status) = result
        .get("status")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
    {
        event = event.mutation_status(status);
    }
    if let Some(matching_hash) = result
        .get("matching_hash")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
    {
        event = event.matching_hash(matching_hash);
    }
    if let Some(count) = result
        .get("proposal_created_count")
        .and_then(Value::as_u64)
        .and_then(|value| usize::try_from(value).ok())
    {
        event = event.proposal_created_count(count);
    }
    if let Some(count) = result
        .get("fact_count")
        .and_then(Value::as_u64)
        .and_then(|value| usize::try_from(value).ok())
    {
        event = event.fact_count(count);
    }
    if let Some(warnings) = result.get("warnings").and_then(Value::as_array) {
        event = event.warning_count(warnings.len());
    }
    event
}

fn partition_refresh_batches(
    items: &[ReferenceHostItem],
    artifacts: &[ReferenceArtifactDescriptor],
) -> Vec<Vec<ReferenceHostItem>> {
    let estimated_by_source = artifacts
        .iter()
        .filter(|artifact| {
            matches!(
                artifact.artifact_type,
                ReferenceArtifactType::References | ReferenceArtifactType::CitationAnalysis
            )
        })
        .fold(HashMap::<&str, usize>::new(), |mut sizes, artifact| {
            let size = sizes.entry(artifact.paper_ref.as_str()).or_default();
            *size = size.saturating_add(artifact.estimated_size.unwrap_or_default());
            sizes
        });
    let mut batches = Vec::new();
    let mut batch = Vec::new();
    let mut estimated_bytes = 0usize;
    for item in items {
        let item_bytes = estimated_by_source
            .get(item.paper_ref.as_str())
            .copied()
            .unwrap_or_default();
        if !batch.is_empty()
            && (batch.len() == HOST_PAGE_LIMIT
                || estimated_bytes.saturating_add(item_bytes)
                    > REFERENCE_REFRESH_ESTIMATED_BATCH_BYTES)
        {
            batches.push(std::mem::take(&mut batch));
            estimated_bytes = 0;
        }
        estimated_bytes = estimated_bytes.saturating_add(item_bytes);
        batch.push(item.clone());
    }
    if !batch.is_empty() {
        batches.push(batch);
    }
    batches
}

fn refresh_status_name(status: &ReferenceRefreshStatus) -> String {
    serde_json::to_value(status)
        .ok()
        .and_then(|value| value.as_str().map(str::to_owned))
        .unwrap_or_else(|| "reference_refresh_failed".into())
}

fn is_refresh_stale_code(code: &str) -> bool {
    matches!(code, "payload_stale" | "reverse_host_artifact_stale")
}

#[derive(Clone, Copy)]
struct PageQuery {
    cursor: usize,
    limit: usize,
}

fn page_query(
    cursor: Option<&str>,
    limit: Option<usize>,
    default_limit: usize,
    max_limit: usize,
) -> Result<PageQuery, String> {
    let cursor = cursor
        .map(|value| {
            value
                .parse::<usize>()
                .map_err(|_| "invalid_request".to_owned())
        })
        .transpose()?
        .unwrap_or_default();
    let limit = checked_limit(limit, default_limit, max_limit)?;
    Ok(PageQuery { cursor, limit })
}

fn checked_limit(
    limit: Option<usize>,
    default_limit: usize,
    max_limit: usize,
) -> Result<usize, String> {
    let limit = limit.unwrap_or(default_limit);
    if limit == 0 || limit > max_limit {
        return Err("invalid_request".into());
    }
    Ok(limit)
}

fn review_page_query(request: &Value) -> Result<ReviewPageQuery, String> {
    let page = workbench_page_query(request, 25, 100)?;
    Ok(ReviewPageQuery {
        status: string_field_optional(request, &["status"]).unwrap_or_else(|| "open".into()),
        kind: string_field_optional(request, &["kind"]).unwrap_or_else(|| "all".into()),
        confidence: string_field_optional(request, &["confidence"]).unwrap_or_else(|| "all".into()),
        search: string_field_optional(request, &["search"]).unwrap_or_default(),
        offset: page.cursor,
        limit: page.limit,
    })
}

fn workbench_page_query(
    request: &Value,
    default_limit: usize,
    max_limit: usize,
) -> Result<PageQuery, String> {
    let object = request
        .as_object()
        .ok_or_else(|| "invalid_request".to_owned())?;
    let cursor = object
        .get("cursor")
        .map(parse_usize)
        .transpose()?
        .unwrap_or_default();
    let limit = object
        .get("limit")
        .map(parse_usize)
        .transpose()?
        .unwrap_or(default_limit);
    if limit == 0 || limit > max_limit {
        return Err("invalid_request".into());
    }
    Ok(PageQuery { cursor, limit })
}

fn parse_usize(value: &Value) -> Result<usize, String> {
    match value {
        Value::String(value) => value
            .parse::<usize>()
            .map_err(|_| "invalid_request".to_owned()),
        Value::Number(value) => value
            .as_u64()
            .and_then(|value| usize::try_from(value).ok())
            .ok_or_else(|| "invalid_request".to_owned()),
        _ => Err("invalid_request".into()),
    }
}

fn string_field_optional(request: &Value, names: &[&str]) -> Option<String> {
    names
        .iter()
        .find_map(|name| request.get(*name).and_then(Value::as_str))
        .map(str::to_owned)
}

fn checked_string_list(values: Option<&[String]>, max: usize) -> Result<Vec<String>, String> {
    let mut result = values.unwrap_or_default().to_vec();
    if result.len() > max || result.iter().any(|value| value.trim().is_empty()) {
        return Err("invalid_request".into());
    }
    let original_len = result.len();
    result.sort();
    result.dedup();
    if result.len() != original_len {
        return Err("invalid_request".into());
    }
    Ok(result)
}

fn string_list_field(request: &Value, names: &[&str], max: usize) -> Result<Vec<String>, String> {
    let Some(value) = names.iter().find_map(|name| request.get(*name)) else {
        return Ok(Vec::new());
    };
    let mut result = match value {
        Value::String(value) => vec![value.clone()],
        Value::Array(values) => values
            .iter()
            .map(|value| {
                value
                    .as_str()
                    .map(str::to_owned)
                    .ok_or_else(|| "invalid_request".to_owned())
            })
            .collect::<Result<Vec<_>, _>>()?,
        _ => return Err("invalid_request".into()),
    };
    result.retain(|value| !value.trim().is_empty());
    result.sort();
    result.dedup();
    if result.len() > max {
        return Err("invalid_request".into());
    }
    Ok(result)
}

fn registry_field<'a>(registry: &'a Map<String, Value>, names: &[&str]) -> Option<&'a Value> {
    names.iter().find_map(|name| registry.get(*name))
}

fn parse_string(value: &Value) -> Result<String, String> {
    value
        .as_str()
        .map(str::to_owned)
        .ok_or_else(|| "invalid_request".to_owned())
}

/// `sourceRefs` is an explicit detail request: 1..=100 unique non-empty refs.
fn parse_source_refs(value: &Value) -> Result<Vec<String>, String> {
    let values = value
        .as_array()
        .ok_or_else(|| "invalid_request".to_owned())?;
    if values.is_empty() || values.len() > 100 {
        return Err("invalid_request".into());
    }
    let mut seen = HashSet::new();
    let mut result = Vec::with_capacity(values.len());
    for value in values {
        let value = value.as_str().ok_or_else(|| "invalid_request".to_owned())?;
        if value.trim().is_empty() || !seen.insert(value.to_owned()) {
            return Err("invalid_request".into());
        }
        result.push(value.to_owned());
    }
    Ok(result)
}

fn workbench_index_page_basis(
    library_id: i64,
    host_revision: &str,
    repository_revision: i64,
    query: &WorkbenchIndexQuery<'_>,
) -> String {
    json!([
        library_id,
        query.scope,
        host_revision,
        repository_revision,
        query.search,
        query.binding_status,
        query.artifact_coverage
    ])
    .to_string()
}

/// Details and new traversals bind the query and repository-visible parts of
/// a page basis. Only continuations can compare the existing Host epoch.
fn workbench_index_basis_matches(
    expected: &str,
    library_id: i64,
    repository_revision: i64,
    query: &WorkbenchIndexQuery<'_>,
) -> bool {
    serde_json::from_str::<Value>(expected)
        .ok()
        .and_then(|value| value.as_array().cloned())
        .is_some_and(|parts| {
            parts.len() == 7
                && parts[0].as_i64() == Some(library_id)
                && parts[1].as_str() == Some(query.scope)
                && parts[3].as_i64() == Some(repository_revision)
                && parts[4].as_str() == Some(query.search)
                && parts[5].as_str() == Some(query.binding_status)
                && parts[6].as_str() == Some(query.artifact_coverage)
        })
}

fn validate_workbench_page_items(
    items: &[ReferenceHostItem],
    library_id: i64,
) -> Result<(), String> {
    let mut seen = HashSet::new();
    for item in items {
        if item.library_id != library_id
            || item.paper_ref != format!("{}:{}", item.library_id, item.item_key)
            || !seen.insert(item.paper_ref.as_str())
        {
            return Err("reverse_host_result_invalid".into());
        }
    }
    Ok(())
}

fn validate_host_items_by_ref(
    fetched: &ReferenceHostItemsByRef,
    requested: &[String],
    library_id: i64,
) -> Result<(), String> {
    if !fetched.missing_paper_refs.is_empty() {
        return Err("reverse_host_result_invalid".into());
    }
    validate_host_items_by_ref_partition(fetched, requested, library_id)
}

fn validate_host_items_by_ref_partition(
    fetched: &ReferenceHostItemsByRef,
    requested: &[String],
    library_id: i64,
) -> Result<(), String> {
    validate_workbench_page_items(&fetched.items, library_id)?;
    let mut remaining = requested.iter().map(String::as_str).collect::<HashSet<_>>();
    for paper_ref in fetched
        .items
        .iter()
        .map(|item| &item.paper_ref)
        .chain(&fetched.missing_paper_refs)
    {
        if !remaining.remove(paper_ref.as_str()) {
            return Err("reverse_host_result_invalid".into());
        }
    }
    if !remaining.is_empty() {
        return Err("reverse_host_result_invalid".into());
    }
    Ok(())
}

fn refresh_item(item: &ReferenceHostItem) -> ReferenceRefreshItem {
    let mut metadata = BTreeMap::new();
    metadata.insert("itemType".into(), Value::String(item.item_type.clone()));
    metadata.insert("date".into(), Value::String(item.date.clone()));
    metadata.insert("creators".into(), json!(item.creators));
    metadata.insert("tags".into(), json!(item.tags));
    metadata.insert("collections".into(), json!(item.collections));
    metadata.insert("doi".into(), Value::String(item.doi.clone()));
    metadata.insert("arxiv".into(), Value::String(item.arxiv.clone()));
    metadata.insert("isbn".into(), Value::String(item.isbn.clone()));
    metadata.insert("url".into(), Value::String(item.url.clone()));
    metadata.insert("citekey".into(), Value::String(item.citekey.clone()));
    metadata.insert("dateAdded".into(), Value::String(item.date_added.clone()));
    metadata.insert("updatedAt".into(), Value::String(item.updated_at.clone()));
    metadata.insert(
        "metadataHash".into(),
        Value::String(item.metadata_hash.clone()),
    );
    ReferenceRefreshItem {
        paper_ref: item.paper_ref.clone(),
        library_id: item.library_id,
        item_key: item.item_key.clone(),
        title: item.title.clone(),
        year: item.year.clone(),
        metadata,
    }
}

fn validate_literature_digest_request(
    request: &LiteratureDigestApplyRequest,
) -> Result<(), String> {
    if request.library_id < 0
        || request.item_key.trim().is_empty()
        || request.paper_ref != format!("{}:{}", request.library_id, request.item_key.trim())
        || request.item_type.trim().is_empty()
        || request
            .creators
            .iter()
            .chain(&request.tags)
            .chain(&request.collections)
            .any(|value| value.chars().any(char::is_control))
    {
        return Err("invalid_request".into());
    }
    let references = request
        .references
        .as_ref()
        .map(|value| parse_source_reference_artifact(&Value::Object(value.clone())))
        .transpose()
        .map_err(|_| "invalid_request")?;
    let citation = request
        .citation_analysis
        .as_ref()
        .map(|value| parse_citation_analysis_artifact(&Value::Object(value.clone())))
        .transpose()
        .map_err(|_| "invalid_request")?;
    if let (Some(citation), Some(references)) = (citation.as_ref(), references.as_ref()) {
        validate_citation_against_references(citation, references)
            .map_err(|_| "invalid_request")?;
    }
    if let Some(score) = request.literature_score.as_ref() {
        parse_literature_score_artifact(&Value::Object(score.clone()))
            .map_err(|_| "invalid_request")?;
    }
    Ok(())
}

fn literature_artifact_hash(
    artifact: Option<&Map<String, Value>>,
    artifact_type: &str,
) -> Result<String, String> {
    if let Some(hash) = artifact
        .and_then(|artifact| {
            artifact
                .get("payloadHash")
                .or_else(|| artifact.get("payload_hash"))
        })
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        return Ok(hash.to_owned());
    }
    canonical_json_hash(&json!({
        "artifactType":artifact_type,
        "payload":artifact.map(|artifact| Value::Object(artifact.clone())).unwrap_or(Value::Null),
    }))
}

fn literature_artifact_descriptor(
    paper_ref: &str,
    artifact_type: ReferenceArtifactType,
    payload_type: &str,
    available: bool,
    payload_hash: &str,
) -> Result<ReferenceArtifactDescriptor, String> {
    let locator_hash = canonical_json_hash(&json!({
        "paperRef":paper_ref,
        "artifactType":artifact_type,
        "payloadHash":payload_hash,
    }))?;
    Ok(ReferenceArtifactDescriptor {
        paper_ref: paper_ref.into(),
        artifact_type,
        payload_type: payload_type.into(),
        status: if available { "available" } else { "missing" }.into(),
        locator: format!("workflow:literature:{}", &locator_hash[7..31]),
        payload_hash: payload_hash.into(),
        estimated_size: None,
        note_key: None,
        note_title: None,
        missing_reason: None,
        diagnostics: Vec::new(),
        literature_quality: None,
    })
}

fn literature_refresh_item(request: &LiteratureDigestApplyRequest) -> ReferenceRefreshItem {
    let metadata = BTreeMap::from([
        ("itemType".into(), json!(request.item_type)),
        ("date".into(), json!(request.date)),
        ("creators".into(), json!(request.creators)),
        ("tags".into(), json!(request.tags)),
        ("collections".into(), json!(request.collections)),
        ("doi".into(), json!(request.doi)),
        ("arxiv".into(), json!(request.arxiv)),
        ("isbn".into(), json!(request.isbn)),
        ("url".into(), json!(request.url)),
        ("citekey".into(), json!(request.citekey)),
        ("dateAdded".into(), json!(request.date_added)),
    ]);
    ReferenceRefreshItem {
        paper_ref: request.paper_ref.clone(),
        library_id: request.library_id,
        item_key: request.item_key.trim().into(),
        title: request.title.trim().into(),
        year: request.year.trim().into(),
        metadata,
    }
}

fn literature_binding_candidates(
    host: &dyn ReferenceHostPort,
    value: Option<&Value>,
) -> Result<Vec<ReferenceRefreshItem>, String> {
    let paper_refs = value
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|value| {
            let object = value.as_object()?;
            let library_id = object
                .get("library_id")
                .and_then(Value::as_i64)
                .filter(|value| *value > 0)?;
            let item_key = object.get("item_key").and_then(Value::as_str)?.trim();
            if item_key.is_empty() {
                return None;
            }
            Some(format!("{library_id}:{item_key}"))
        })
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect::<Vec<_>>();
    let mut candidates = Vec::new();
    for requested in paper_refs.chunks(HOST_PAGE_LIMIT) {
        let page = host.get_items_by_ref(requested)?;
        let requested = requested.iter().map(String::as_str).collect::<HashSet<_>>();
        let mut accounted = HashSet::new();
        for item in page.items {
            if !requested.contains(item.paper_ref.as_str())
                || !accounted.insert(item.paper_ref.clone())
                || item.paper_ref != format!("{}:{}", item.library_id, item.item_key)
            {
                return Err("reverse_host_result_invalid".into());
            }
            candidates.push(ReferenceRefreshItem {
                paper_ref: item.paper_ref,
                library_id: item.library_id,
                item_key: item.item_key,
                title: item.title,
                year: item.year,
                metadata: BTreeMap::from([("citekey".into(), Value::String(item.citekey))]),
            });
        }
        for missing in page.missing_paper_refs {
            if !requested.contains(missing.as_str()) || !accounted.insert(missing) {
                return Err("reverse_host_result_invalid".into());
            }
        }
        if accounted.len() != requested.len() {
            return Err("reverse_host_result_invalid".into());
        }
    }
    candidates.sort_by(|left, right| left.paper_ref.cmp(&right.paper_ref));
    Ok(candidates)
}

fn normalize_literature_terms(value: Option<&Value>, limit: usize) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut terms = Vec::new();
    for value in value.and_then(Value::as_array).into_iter().flatten() {
        let Some(value) = value.as_str() else {
            continue;
        };
        let normalized = value.split_whitespace().collect::<Vec<_>>().join(" ");
        let key = normalized.to_lowercase();
        if normalized.is_empty() || !seen.insert(key) {
            continue;
        }
        terms.push(normalized);
        if terms.len() == limit {
            break;
        }
    }
    terms
}

fn literature_matching_metadata_record(
    paper_ref: &str,
    value: Option<&Value>,
    digest_hash: &str,
    now: &str,
) -> Result<Option<LiteratureMatchingMetadataRecord>, String> {
    let Some(value) = value.and_then(Value::as_object) else {
        return Ok(None);
    };
    let key_terms = normalize_literature_terms(value.get("key_terms"), 12);
    let methods = normalize_literature_terms(value.get("methods"), 8);
    let problems = normalize_literature_terms(value.get("problems"), 8);
    let datasets = normalize_literature_terms(value.get("datasets"), 8);
    let exclude_terms = normalize_literature_terms(value.get("exclude_terms"), 6);
    let payload = json!({
        "schema":LITERATURE_MATCHING_METADATA_SCHEMA,
        "key_terms":key_terms,
        "methods":methods,
        "problems":problems,
        "datasets":datasets,
        "exclude_terms":exclude_terms,
    });
    Ok(Some(LiteratureMatchingMetadataRecord {
        literature_item_id: paper_ref.into(),
        schema_id: LITERATURE_MATCHING_METADATA_SCHEMA.into(),
        key_terms_json: serde_json::to_string(&key_terms)
            .map_err(|_| "serialization_failed".to_owned())?,
        methods_json: serde_json::to_string(&methods)
            .map_err(|_| "serialization_failed".to_owned())?,
        problems_json: serde_json::to_string(&problems)
            .map_err(|_| "serialization_failed".to_owned())?,
        datasets_json: serde_json::to_string(&datasets)
            .map_err(|_| "serialization_failed".to_owned())?,
        exclude_terms_json: serde_json::to_string(&exclude_terms)
            .map_err(|_| "serialization_failed".to_owned())?,
        source_artifact_hash: digest_hash.into(),
        metadata_hash: canonical_json_hash(&payload)?,
        diagnostics_json: "[]".into(),
        updated_at: now.into(),
    }))
}

fn receipt_result_value(receipt: &OperationRecord) -> Result<Value, String> {
    let diagnostics: Value = serde_json::from_str(&receipt.diagnostics_json)
        .map_err(|_| "operation_receipt_invalid".to_owned())?;
    diagnostics
        .get("result")
        .cloned()
        .filter(Value::is_object)
        .ok_or_else(|| "operation_receipt_invalid".into())
}

fn workbench_reference_target_ref(reference: &ReferenceIndexFactReference) -> String {
    reference
        .binding
        .as_ref()
        .map(|binding| format!("{}:{}", binding.library_id, binding.item_key))
        .unwrap_or_default()
}

fn workbench_reference_matches(
    source: &ReferenceHostItem,
    reference: &ReferenceIndexFactReference,
    target_titles: &HashMap<String, String>,
    search: &str,
    binding_status: &str,
) -> bool {
    let status = reference
        .binding
        .as_ref()
        .map(|binding| binding.status.as_str())
        .unwrap_or("unbound");
    if binding_status != "all" && binding_status != status {
        return false;
    }
    let target_ref = workbench_reference_target_ref(reference);
    search.is_empty()
        || [
            source.title.as_str(),
            source.paper_ref.as_str(),
            reference.raw.parsed_title.as_str(),
            reference.raw.raw_reference.as_str(),
            target_titles
                .get(&target_ref)
                .map(String::as_str)
                .unwrap_or(""),
            target_ref.as_str(),
            reference.raw.raw_reference_id.as_str(),
        ]
        .join(" ")
        .to_lowercase()
        .contains(search)
}

fn reference_index_artifact_coverage(missing: &[String]) -> String {
    match missing.len() {
        0 => "complete",
        4 => "missing",
        _ => "partial",
    }
    .to_owned()
}

fn apply_reference_index_host_readiness(
    rows: &mut [ReferenceIndexFactRow],
    artifacts: &[ReferenceHostArtifact],
) {
    let by_key = artifacts
        .iter()
        .map(|artifact| {
            (
                (artifact.paper_ref.as_str(), artifact.artifact_type.as_str()),
                artifact,
            )
        })
        .collect::<HashMap<_, _>>();
    for row in rows {
        row.missing_artifacts = [
            "digest",
            "references",
            "citation_analysis",
            "literature_score",
        ]
        .into_iter()
        .filter(|kind| {
            !by_key
                .get(&(row.item.paper_ref.as_str(), *kind))
                .is_some_and(|artifact| host_artifact_is_available(artifact))
        })
        .map(str::to_owned)
        .collect();
        row.artifact_coverage = reference_index_artifact_coverage(&row.missing_artifacts);
        row.rating_score = by_key
            .get(&(row.item.paper_ref.as_str(), "literature_score"))
            .and_then(|artifact| literature_rating_score(artifact));
    }
}

fn workbench_reference_row(reference: &ReferenceIndexFactReference) -> Value {
    let target_paper_ref = workbench_reference_target_ref(reference);
    json!({
        "reference_instance_id":reference.raw.raw_reference_id,
        "reference_index":reference.raw.reference_index,
        "title":if reference.raw.parsed_title.is_empty() {
            reference.raw.raw_reference.as_str()
        } else {
            reference.raw.parsed_title.as_str()
        },
        "year":reference.raw.year,
        "raw_reference":reference.raw.raw_reference,
        "confidence":reference.binding.as_ref().map(|binding|binding.confidence.as_str()).unwrap_or_default(),
        "target_literature_item_id":target_paper_ref,
        "target_paper_ref":target_paper_ref,
        "target_binding":if reference.binding.is_some() { "library" } else { "none" },
        "binding_status":reference.binding.as_ref().map(|binding|binding.status.as_str()).unwrap_or("unbound"),
    })
}

fn workbench_index_row(row: &ReferenceIndexFactRow, include_references: bool) -> Value {
    let mut result = json!({
        "paper_ref":row.item.paper_ref,
        "library_id":row.item.library_id,
        "item_key":row.item.item_key,
        "title":row.item.title,
        "year":row.item.year,
        "metadata_hash":row.item.metadata_hash,
        "updated_at":row.item.updated_at,
        "artifactCoverage":row.artifact_coverage,
        "missing_artifacts":row.missing_artifacts,
        "reference_count":row.reference_count,
        "unbound_reference_count":row.unbound_reference_count,
    });
    if include_references {
        result["references"] =
            Value::Array(row.references.iter().map(workbench_reference_row).collect());
    }
    if let Some(rating_score) = row.rating_score {
        result["ratingScore"] = json!(rating_score);
    }
    if let Some(needs_tag_regulation) = row.needs_tag_regulation {
        result["needsTagRegulation"] = json!(needs_tag_regulation);
    }
    result
}

fn workbench_host_item_row(item: &ReferenceHostItem) -> Value {
    json!({
        "paper_ref":item.paper_ref,
        "library_id":item.library_id,
        "item_key":item.item_key,
        "title":item.title,
        "year":item.year,
        "metadata_hash":item.metadata_hash,
        "updated_at":item.updated_at,
    })
}

fn json_string_list(value: &str) -> Vec<String> {
    serde_json::from_str::<Vec<String>>(value).unwrap_or_default()
}

fn json_array(value: &str) -> Vec<Value> {
    serde_json::from_str::<Vec<Value>>(value).unwrap_or_default()
}

fn nonempty_json_string(value: &Value, key: &str) -> Option<String> {
    value
        .get(key)
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
}

fn json_string_values(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
        .collect()
}

fn reference_evidence_binding(value: Option<&Value>) -> Option<Value> {
    let value = value?.as_object()?;
    let mut binding = Map::new();
    for key in ["paper_ref", "title"] {
        if let Some(value) = value.get(key).and_then(Value::as_str)
            && !value.is_empty()
        {
            binding.insert(key.into(), json!(value));
        }
    }
    (!binding.is_empty()).then_some(Value::Object(binding))
}

fn reference_evidence_party(value: Option<&Value>, fallback_id: &str) -> Value {
    let value = value.unwrap_or(&Value::Null);
    let selected = value
        .get("selected_title_candidate")
        .or_else(|| value.get("selectedTitleCandidate"));
    let canonical_reference_id = nonempty_json_string(value, "canonical_reference_id")
        .or_else(|| nonempty_json_string(value, "canonicalReferenceId"))
        .unwrap_or_else(|| fallback_id.to_owned());
    let title = nonempty_json_string(value, "title")
        .or_else(|| selected.and_then(|value| nonempty_json_string(value, "title")))
        .unwrap_or_default();
    let normalized_title = nonempty_json_string(value, "normalized_title")
        .or_else(|| nonempty_json_string(value, "normalizedTitle"))
        .or_else(|| selected.and_then(|value| nonempty_json_string(value, "normalizedTitle")))
        .unwrap_or_default();
    let year = nonempty_json_string(value, "year")
        .or_else(|| selected.and_then(|value| nonempty_json_string(value, "year")))
        .unwrap_or_default();
    let mut party = Map::from_iter([
        (
            "canonical_reference_id".into(),
            json!(canonical_reference_id),
        ),
        ("title".into(), json!(title)),
        ("normalized_title".into(), json!(normalized_title)),
        ("year".into(), json!(year)),
    ]);
    for (stored, canonical) in [
        (
            "effective_canonical_reference_id",
            "effective_canonical_reference_id",
        ),
        (
            "effectiveCanonicalReferenceId",
            "effective_canonical_reference_id",
        ),
        (
            "projected_literature_item_id",
            "projected_literature_item_id",
        ),
        ("projectedLiteratureItemId", "projected_literature_item_id"),
    ] {
        if !party.contains_key(canonical)
            && let Some(value) = nonempty_json_string(value, stored)
        {
            party.insert(canonical.into(), json!(value));
        }
    }
    if let Some(binding) = reference_evidence_binding(value.get("binding")) {
        party.insert("binding".into(), binding);
    }
    Value::Object(party)
}

fn reference_proposal_evidence(
    proposal: &ReferenceMatchProposalRecord,
    evidence: &Value,
) -> Result<Value, String> {
    match proposal.kind.as_str() {
        "canonical_merge" => {
            let mut projected = Map::from_iter([
                (
                    "source".into(),
                    reference_evidence_party(
                        evidence.get("source"),
                        &proposal.source_canonical_reference_id,
                    ),
                ),
                (
                    "target".into(),
                    reference_evidence_party(
                        evidence.get("target"),
                        &proposal.target_canonical_reference_id,
                    ),
                ),
            ]);
            for key in ["edge_type", "containment_classification"] {
                if let Some(value) = nonempty_json_string(evidence, key) {
                    projected.insert(key.into(), json!(value));
                }
            }
            if let Some(value) = evidence.get("token_dice").and_then(Value::as_f64)
                && (0.0..=1.0).contains(&value)
            {
                projected.insert("token_dice".into(), json!(value));
            }
            if let Some(value) = evidence.get("year_delta").and_then(Value::as_i64)
                && value >= 0
            {
                projected.insert("year_delta".into(), json!(value));
            }
            for key in ["matching_identifiers", "risk_signals"] {
                let values = json_string_values(evidence.get(key));
                if !values.is_empty() {
                    projected.insert(key.into(), json!(values));
                }
            }
            Ok(Value::Object(projected))
        }
        "zotero_binding" => {
            let author_overlap = json_string_values(evidence.get("author_overlap"));
            let author_overlap_count = evidence
                .get("author_overlap_count")
                .and_then(Value::as_u64)
                .unwrap_or(author_overlap.len() as u64);
            let year_delta = evidence
                .get("year_delta")
                .and_then(Value::as_u64)
                .unwrap_or_default();
            let title_similarity = evidence
                .get("title_similarity")
                .and_then(Value::as_f64)
                .filter(|value| (0.0..=1.0).contains(value))
                .unwrap_or_default();
            Ok(json!({
                "author_overlap":author_overlap,
                "author_overlap_count":author_overlap_count,
                "year_delta":year_delta,
                "title_similarity":title_similarity,
            }))
        }
        _ => Err("production_projection_invalid".into()),
    }
}

fn reference_proposal_diagnostics(value: &str) -> Vec<Value> {
    json_array(value)
        .into_iter()
        .filter_map(|diagnostic| {
            let code = diagnostic
                .get("code")
                .and_then(Value::as_str)
                .filter(|code| !code.is_empty() && code.chars().count() <= 4096)?;
            Some(json!({"code":code}))
        })
        .take(256)
        .collect()
}

fn reference_cache_diagnostics(value: &str) -> Vec<Value> {
    json_array(value)
        .into_iter()
        .filter_map(|diagnostic| {
            let diagnostic = diagnostic.as_object()?;
            let code = diagnostic
                .get("code")
                .and_then(Value::as_str)
                .filter(|code| {
                    !code.is_empty()
                        && code.chars().count() <= REFERENCE_CACHE_DIAGNOSTIC_STRING_LIMIT
                })?;
            let mut projected = Map::from_iter([("code".into(), json!(code))]);
            if let Some(severity) = diagnostic
                .get("severity")
                .and_then(Value::as_str)
                .filter(|severity| matches!(*severity, "info" | "warning" | "error"))
            {
                projected.insert("severity".into(), json!(severity));
            }
            if let Some(message) =
                diagnostic
                    .get("message")
                    .and_then(Value::as_str)
                    .filter(|message| {
                        message.chars().count() <= REFERENCE_CACHE_DIAGNOSTIC_STRING_LIMIT
                    })
            {
                projected.insert("message".into(), json!(message));
            }
            Some(Value::Object(projected))
        })
        .take(REFERENCE_CACHE_DIAGNOSTIC_LIMIT)
        .collect()
}

fn reference_match_proposal_wire(proposal: &ReferenceMatchProposalRecord) -> Result<Value, String> {
    let evidence =
        serde_json::from_str::<Value>(&proposal.evidence_json).unwrap_or_else(|_| json!({}));
    let evidence = reference_proposal_evidence(proposal, &evidence)?;
    Ok(json!({
        "proposal_id":proposal.proposal_id,
        "kind":proposal.kind,
        "status":proposal.status,
        "source_canonical_reference_id":proposal.source_canonical_reference_id,
        "source_effective_canonical_reference_id":proposal.source_canonical_reference_id,
        "source_raw_reference_ids":json_string_list(&proposal.source_raw_reference_ids_json),
        "target_canonical_reference_id":proposal.target_canonical_reference_id,
        "target_effective_canonical_reference_id":proposal.target_canonical_reference_id,
        "target_library_id":proposal.target_library_id,
        "target_item_key":proposal.target_item_key,
        "confidence":proposal.confidence,
        "score":proposal.score,
        "reasons":json_string_list(&proposal.reasons_json),
        "evidence":evidence,
        "diagnostics":reference_proposal_diagnostics(&proposal.diagnostics_json),
        "updated_at":proposal.updated_at,
    }))
}

fn reference_revision_review_wire(review: ReferenceRevisionReviewRecord) -> Value {
    json!({
        "proposal_id":review.review_id,
        "status":review.status,
        "kind":"canonical_revision",
        "review_kind":"canonical_revision",
        "priority":0,
        "source_paper_ref":review.source_ref,
        "target_work_id":review.canonical_reference_id,
        "reason":review.reason,
        "diagnostics":reference_proposal_diagnostics(&review.payload_json),
        "updated_at":review.updated_at,
    })
}

fn canonical_reference_workbench_wire(
    canonical: CanonicalReferenceRecord,
) -> Result<Value, String> {
    let authors = json_array(&canonical.authors_json)
        .into_iter()
        .filter_map(|author| author.as_str().map(str::to_owned))
        .filter(|author| !author.is_empty() && author.chars().count() <= 4096)
        .take(25_000)
        .collect::<Vec<_>>();
    let identifiers = serde_json::from_str::<BTreeMap<String, Value>>(&canonical.identifiers_json)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|(key, value)| {
            let valid_key = key.chars().count() <= 128
                && key
                    .chars()
                    .next()
                    .is_some_and(|character| character.is_ascii_alphabetic())
                && key.chars().skip(1).all(|character| {
                    character.is_ascii_alphanumeric() || matches!(character, '_' | '.' | ':' | '-')
                });
            value
                .as_str()
                .filter(|value| valid_key && value.chars().count() <= 4096)
                .map(|value| (key, value.to_owned()))
        })
        .take(32)
        .collect::<BTreeMap<_, _>>();
    Ok(json!({
        "row_id":canonical.canonical_reference_id,
        "effective_canonical_id":canonical.canonical_reference_id,
        "projected_literature_item_id":canonical.canonical_reference_id,
        "title":canonical.title,
        "normalized_title":canonical.normalized_title,
        "year":canonical.year,
        "authors":authors,
        "identifiers":identifiers,
        "physical_canonical_ids":[canonical.canonical_reference_id],
        "effective_canonical_ids":[canonical.canonical_reference_id],
        "raw_reference_count":0,
        "raw_reference_samples":[],
        "incoming_redirects":[],
        "outgoing_redirects":[],
        "related_proposals":[],
        "duplicate_peers":[],
        "incoming_redirect_count":0,
        "outgoing_redirect_count":0,
        "proposal_count":0,
        "open_proposal_count":0,
    }))
}

fn canonical_reference_target_candidate_wire(canonical: CanonicalReferenceRecord) -> Value {
    json!({
        "kind":"canonical_reference",
        "canonicalReferenceId":canonical.canonical_reference_id,
        "title":canonical.title,
        "year":canonical.year,
        "rawReferenceIds":[],
    })
}

fn literature_rating_score(artifact: &ReferenceHostArtifact) -> Option<f64> {
    if artifact.artifact_type != "literature_score" || artifact.status != "available" {
        return None;
    }
    let quality = artifact.literature_quality.as_ref()?.as_object()?;
    if quality.get("status").and_then(Value::as_str) != Some("available")
        || !matches!(
            quality.get("schema").and_then(Value::as_str),
            Some(LITERATURE_SCORE_ARTIFACT_SCHEMA | LITERATURE_SCORE_V2_ARTIFACT_SCHEMA)
        )
    {
        return None;
    }
    let overall_score = quality.get("overall_score").and_then(Value::as_f64)?;
    let confidence = quality.get("confidence").and_then(Value::as_f64)?;
    let confidence_adjusted_score = quality
        .get("confidence_adjusted_score")
        .and_then(Value::as_f64)?;
    let quality_prior = quality.get("quality_prior").and_then(Value::as_f64)?;
    if !(0.0..=100.0).contains(&overall_score)
        || !(0.0..=1.0).contains(&confidence)
        || !(0.0..=100.0).contains(&confidence_adjusted_score)
    {
        return None;
    }
    let expected_prior = 0.5 + confidence * (overall_score / 100.0 - 0.5);
    (quality_prior - expected_prior)
        .abs()
        .le(&0.000_001)
        .then_some(overall_score)
}

fn host_artifact_is_available(artifact: &ReferenceHostArtifact) -> bool {
    artifact.status == "available"
        && (artifact.artifact_type != "literature_score"
            || literature_rating_score(artifact).is_some())
}

fn validate_artifact_readiness(
    artifacts: &[ReferenceHostArtifact],
    paper_refs: &[String],
) -> Result<(), String> {
    let paper_refs = paper_refs
        .iter()
        .map(String::as_str)
        .collect::<HashSet<_>>();
    let mut seen = HashSet::new();
    for artifact in artifacts {
        if !paper_refs.contains(artifact.paper_ref.as_str())
            || !matches!(
                artifact.artifact_type.as_str(),
                "digest" | "references" | "citation_analysis" | "literature_score"
            )
            || !seen.insert((artifact.paper_ref.as_str(), artifact.artifact_type.as_str()))
        {
            return Err("reverse_host_result_invalid".into());
        }
    }
    Ok(())
}

fn complete_artifact_manifest(
    items: &[ReferenceHostItem],
    artifacts: &[ReferenceHostArtifact],
) -> Result<Vec<ReferenceArtifactDescriptor>, String> {
    let by_key = artifacts
        .iter()
        .map(|artifact| {
            (
                (artifact.paper_ref.as_str(), artifact.artifact_type.as_str()),
                artifact,
            )
        })
        .collect::<HashMap<_, _>>();
    if by_key.len() != artifacts.len() {
        return Err("reverse_host_result_invalid".into());
    }
    let mut result = Vec::with_capacity(items.len() * 4);
    for item in items {
        for (kind, name) in [
            (ReferenceArtifactType::Digest, "digest"),
            (ReferenceArtifactType::References, "references"),
            (ReferenceArtifactType::CitationAnalysis, "citation_analysis"),
            (ReferenceArtifactType::LiteratureScore, "literature_score"),
        ] {
            let artifact = by_key.get(&(item.paper_ref.as_str(), name)).copied();
            let placeholder = canonical_json_hash(&json!({
                "paperRef":item.paper_ref,
                "artifactType":name,
                "status":"missing",
            }))?;
            let status = artifact
                .map(|artifact| artifact.status.as_str())
                .unwrap_or("missing");
            result.push(ReferenceArtifactDescriptor {
                paper_ref: item.paper_ref.clone(),
                artifact_type: kind,
                payload_type: artifact
                    .map(|artifact| artifact.payload_type.clone())
                    .filter(|value| !value.is_empty())
                    .unwrap_or_else(|| "application/json".into()),
                status: match status {
                    "available" => "available",
                    "missing" => "missing",
                    _ => "failed",
                }
                .into(),
                locator: artifact
                    .map(|artifact| artifact.locator.clone())
                    .filter(|value| !value.is_empty())
                    .unwrap_or_else(|| format!("host:missing:{placeholder}")),
                payload_hash: artifact
                    .map(|artifact| artifact.payload_hash.clone())
                    .filter(|value| !value.is_empty())
                    .unwrap_or(placeholder),
                estimated_size: artifact.and_then(|artifact| artifact.estimated_size),
                note_key: artifact.and_then(|artifact| artifact.note_key.clone()),
                note_title: artifact.and_then(|artifact| artifact.note_title.clone()),
                missing_reason: artifact.and_then(|artifact| artifact.missing_reason.clone()),
                diagnostics: artifact
                    .map(|artifact| {
                        artifact
                            .diagnostics
                            .iter()
                            .map(|diagnostic| Value::String(diagnostic.clone()))
                            .collect::<Vec<_>>()
                    })
                    .unwrap_or_default(),
                literature_quality: artifact
                    .and_then(|artifact| artifact.literature_quality.clone()),
            });
        }
    }
    Ok(result)
}

fn refresh_payload(
    read: &crate::reference_refresh::ReferenceRefreshRead,
    payload: ReferenceHostArtifactRead,
) -> Result<ReferenceRefreshPayload, String> {
    if payload.status != "available" || payload.payload_hash != read.expected_hash {
        return Err(if payload.current_hash.is_empty() {
            "reverse_host_artifact_unavailable"
        } else {
            "reverse_host_artifact_stale"
        }
        .into());
    }
    let content = match payload.content {
        Some(Value::Object(mut content)) => match content.remove("kind") {
            Some(Value::String(kind)) if kind == "json" => content
                .remove("value")
                .ok_or_else(|| "reverse_host_result_invalid".to_owned())?,
            Some(Value::String(kind)) if kind == "text" => {
                let text = content
                    .remove("text")
                    .and_then(|value| value.as_str().map(str::to_owned))
                    .ok_or_else(|| "reverse_host_result_invalid".to_owned())?;
                serde_json::from_str(&text).map_err(|_| "reverse_host_result_invalid")?
            }
            _ => Value::Object(content),
        },
        Some(value) => value,
        None => return Err("reverse_host_result_invalid".into()),
    };
    Ok(ReferenceRefreshPayload {
        locator: read.locator.clone(),
        expected_hash: read.expected_hash.clone(),
        status: "available".into(),
        payload_hash: payload.payload_hash,
        content,
        references_basis: payload.references_basis,
        diagnostics: payload.diagnostics.into_iter().map(Value::String).collect(),
    })
}

fn refresh_read_admission(checkpoint: Option<&PromotionCheckpoint<'_>>) -> Result<(), String> {
    if let Some(checkpoint) = checkpoint {
        checkpoint()?;
    }
    Ok(())
}

fn validate_artifact_page(
    requested_cursor: &str,
    returned_cursor: &str,
    returned: usize,
    actual: usize,
    limit: usize,
    has_more: bool,
    next_cursor: &str,
) -> Result<(), String> {
    validate_page_metadata(
        requested_cursor,
        returned_cursor,
        returned,
        limit,
        has_more,
        next_cursor,
    )
    .map_err(|error| error.code().to_owned())?;
    if actual > returned.saturating_mul(HOST_ARTIFACT_TYPES_PER_ITEM) {
        return Err("reverse_host_result_invalid".into());
    }
    Ok(())
}

pub(crate) fn reference_basis_hash(repository: &Repository) -> Result<String, String> {
    canonical_json_hash(&json!({
        "state":repository.get_reference_application_state()?,
        "matching":repository.get_reference_matching_state()?,
        "sources":repository.list_reference_sources()?,
        "rawReferences":repository.list_raw_references()?,
        "canonicals":repository.list_canonical_references()?,
        "bindings":repository.list_reference_bindings()?,
        "redirects":repository.list_reference_redirects()?,
        "reviews":repository.list_reference_revision_reviews()?,
    }))
}

pub(crate) fn canonical_basis_hash(repository: &Repository) -> Result<String, String> {
    canonical_json_hash(&json!({
        "canonicals":repository.list_canonical_references()?,
        "bindings":repository.list_reference_bindings()?,
        "redirects":repository.list_reference_redirects()?,
        "reviews":repository.list_reference_revision_reviews()?,
    }))
}

pub(crate) fn all_proposals(
    repository: &Repository,
) -> Result<Vec<ReferenceMatchProposalRecord>, String> {
    let mut offset = 0;
    let mut result = Vec::new();
    loop {
        let (rows, has_more) = repository.list_reference_match_proposals(offset, 100)?;
        offset += rows.len();
        result.extend(rows);
        if !has_more {
            return Ok(result);
        }
        if offset > MAX_HOST_ROWS {
            return Err("reference_proposal_limit_exceeded".into());
        }
    }
}

fn plan_merge(
    repository: &Repository,
    source_requested: &str,
    target_requested: &str,
    confirm_retarget_group: bool,
) -> Result<Result<PlannedMerge, MergeFailure>, String> {
    if source_requested.is_empty() || target_requested.is_empty() {
        return Ok(Err(MergeFailure::InvalidTarget));
    }
    let redirects = repository.list_reference_redirects()?;
    let redirect_graph = ReferenceRedirectGraph::from_records(&redirects)?;
    let source = redirect_graph.resolve(source_requested)?;
    let target = redirect_graph.resolve(target_requested)?;
    if source == target {
        return Ok(Err(MergeFailure::InvalidTarget));
    }
    let canonicals = repository.list_canonical_references()?;
    if ![&source, &target].iter().all(|id| {
        canonicals
            .iter()
            .any(|row| row.canonical_reference_id == **id && row.status == "active")
    }) {
        return Ok(Err(MergeFailure::MissingCanonical));
    }
    let bindings = repository.list_reference_bindings()?;
    let source_binding = bindings
        .iter()
        .find(|binding| binding.canonical_reference_id == source && binding.status != "revoked");
    let target_binding = bindings
        .iter()
        .find(|binding| binding.canonical_reference_id == target && binding.status != "revoked");
    if source_binding
        .zip(target_binding)
        .is_some_and(|(left, right)| {
            left.library_id != right.library_id || left.item_key != right.item_key
        })
    {
        return Ok(Err(MergeFailure::ConflictingBindings));
    }
    let incoming = redirects
        .iter()
        .filter(|redirect| {
            redirect_graph
                .resolve(&redirect.to_canonical_reference_id)
                .ok()
                .as_deref()
                == Some(source.as_str())
        })
        .count();
    if incoming > 0 && !confirm_retarget_group {
        return Ok(Err(MergeFailure::RequiresConfirmation));
    }
    Ok(Ok(PlannedMerge { source, target }))
}

fn creates_redirect_cycle(repository: &Repository, plans: &[PlannedMerge]) -> Result<bool, String> {
    let redirects = repository.list_reference_redirects()?;
    let mut graph = ReferenceRedirectGraph::from_records(&redirects)?;
    for plan in plans {
        graph.merge(&plan.source, &plan.target)?;
    }
    Ok(graph.validate_acyclic().is_err())
}

fn canonical_archive_blockers(
    repository: &Repository,
    canonical_id: &str,
) -> Result<Vec<String>, String> {
    let redirects = repository.list_reference_redirects()?;
    let redirect_graph = ReferenceRedirectGraph::from_records(&redirects)?;
    let effective = redirect_graph.resolve(canonical_id)?;
    let mut blockers = Vec::new();
    if repository.list_raw_references()?.iter().any(|raw| {
        raw.status == "active"
            && redirect_graph
                .resolve(&raw.canonical_reference_id)
                .ok()
                .as_deref()
                == Some(effective.as_str())
    }) {
        blockers.push("raw_reference".into());
    }
    if repository.list_reference_bindings()?.iter().any(|binding| {
        binding.status != "revoked"
            && redirect_graph
                .resolve(&binding.canonical_reference_id)
                .ok()
                .as_deref()
                == Some(effective.as_str())
    }) {
        blockers.push("binding".into());
    }
    if redirects.iter().any(|redirect| {
        redirect.from_canonical_reference_id == canonical_id
            || redirect.to_canonical_reference_id == canonical_id
    }) {
        blockers.push("redirect".into());
    }
    Ok(blockers)
}

fn successor_id(
    payload: &Value,
    repository: &Repository,
    source: &str,
) -> Result<Option<String>, String> {
    for key in [
        "successorCanonicalReferenceId",
        "successor_canonical_reference_id",
    ] {
        if let Some(target) = payload.get(key).and_then(Value::as_str)
            && !target.trim().is_empty()
        {
            return Ok(Some(target.trim().to_owned()));
        }
    }
    let normalized_title = payload
        .get("normalizedTitle")
        .or_else(|| payload.get("normalized_title"))
        .and_then(Value::as_str)
        .map(str::to_owned)
        .or_else(|| {
            payload
                .get("title")
                .and_then(Value::as_str)
                .map(normalize_title)
        })
        .unwrap_or_default();
    if normalized_title.is_empty() {
        return Ok(None);
    }
    Ok(repository
        .list_canonical_references()?
        .into_iter()
        .find(|canonical| {
            canonical.status == "active"
                && canonical.canonical_reference_id != source
                && canonical.normalized_title == normalized_title
        })
        .map(|canonical| canonical.canonical_reference_id))
}

fn completed_receipt(
    operation_id: &str,
    operation_type: &str,
    basis: &str,
    result: &Value,
) -> Result<OperationRecord, String> {
    let now = now_string();
    Ok(OperationRecord {
        operation_id: operation_id.into(),
        operation_type: operation_type.into(),
        scope_kind: "reference-canonical".into(),
        status: "completed".into(),
        label: operation_type.replace('_', " "),
        phase: "committed".into(),
        progress_mode: "determinate".into(),
        processed_count: 1,
        total_count: 1,
        basis_kind: "reference_canonical_basis".into(),
        basis_value: basis.into(),
        source_hash: basis.into(),
        diagnostics_json: serde_json::to_string(&vec![json!({"result":result})])
            .map_err(|_| "serialization_failed")?,
        created_at: now.clone(),
        started_at: now.clone(),
        completed_at: now.clone(),
        updated_at: now,
        ..OperationRecord::default()
    })
}

#[derive(Clone, Copy)]
pub(crate) enum ProposalReviewState {
    Current,
    AfterDecision,
}

pub(crate) fn proposal_review_state_hash(
    repository: &Repository,
    decisions: &[ReferenceReviewDecision],
    state: ProposalReviewState,
) -> Result<String, String> {
    let rows = decisions
        .iter()
        .map(|decision| {
            let proposal = repository.get_reference_match_proposal(&decision.proposal_id)?;
            let status = proposal.as_ref().map(|proposal| match state {
                ProposalReviewState::Current => proposal.status.as_str(),
                ProposalReviewState::AfterDecision => persisted_review_status(decision.action),
            });
            Ok(json!({
                "proposal_id":decision.proposal_id,
                "status":status,
            }))
        })
        .collect::<Result<Vec<_>, String>>()?;
    canonical_json_hash(&json!({"proposals":rows}))
}

fn persisted_review_status(action: ReferenceReviewAction) -> &'static str {
    match action {
        ReferenceReviewAction::Accept => "accepted",
        ReferenceReviewAction::Reverse
        | ReferenceReviewAction::Delete
        | ReferenceReviewAction::Retarget => "superseded",
        ReferenceReviewAction::Reject => "rejected",
        ReferenceReviewAction::Reopen => "open",
    }
}

pub(crate) fn receipt_result_at_source(
    repository: &Repository,
    operation_id: &str,
    source_hash: &str,
) -> Result<Option<Value>, String> {
    let Some(receipt) = repository.get_operation(operation_id)? else {
        return Ok(None);
    };
    if receipt.source_hash != source_hash {
        return Ok(None);
    }
    receipt_result(repository, operation_id)
}

fn receipt_result(repository: &Repository, operation_id: &str) -> Result<Option<Value>, String> {
    let Some(receipt) = repository.get_operation(operation_id)? else {
        return Ok(None);
    };
    if !matches!(receipt.status.as_str(), "completed" | "succeeded") {
        return Ok(None);
    }
    let diagnostics: Value =
        serde_json::from_str(&receipt.diagnostics_json).map_err(|_| "receipt_invalid")?;
    Ok(diagnostics
        .as_array()
        .and_then(|rows| rows.first())
        .and_then(|row| row.get("result"))
        .cloned())
}

fn operation_id(kind: &str, request: &Value) -> Result<String, String> {
    let hash = canonical_json_hash(&json!({"kind":kind,"request":request}))?;
    Ok(format!("reference-canonical:{}", &hash[7..39]))
}

fn proposal_id_for_merge(source: &str, target: &str) -> Result<String, String> {
    let hash = canonical_json_hash(&json!({"source":source,"target":target}))?;
    Ok(format!("proposal:{}", &hash[7..31]))
}

fn command_error(status: &str, code: &str, details: Value) -> Value {
    let diagnostic = json!({
        "code":code,
        "severity":"error",
        "details":details,
    });
    json!({
        "ok":false,
        "status":status,
        "diagnostic":diagnostic,
        "diagnostics":[diagnostic],
    })
}

fn merge_failure_code(failure: MergeFailure, prefix: &str) -> String {
    let suffix = match failure {
        MergeFailure::InvalidTarget => "invalid_target",
        MergeFailure::MissingCanonical => "missing_canonical",
        MergeFailure::ConflictingBindings => "conflicting_zotero_bindings",
        MergeFailure::RequiresConfirmation => "retarget_group_requires_confirmation",
    };
    format!("{prefix}_{suffix}")
}

fn merge_failure_result(failure: MergeFailure, prefix: &str, source: &str, target: &str) -> Value {
    let status = match failure {
        MergeFailure::InvalidTarget => "invalid_target",
        MergeFailure::MissingCanonical => "missing_canonical",
        MergeFailure::ConflictingBindings => "conflicting_bindings",
        MergeFailure::RequiresConfirmation => "requires_confirmation",
    };
    command_error(
        status,
        &merge_failure_code(failure, prefix),
        json!({"source":source,"target":target}),
    )
}

fn batch_merge_error(count: usize, code: impl Into<String>) -> Value {
    let code = code.into();
    json!({
        "ok":false,
        "applied_count":0,
        "failed_count":count,
        "results":[],
        "diagnostics":[{
            "code":code,
            "severity":"error",
        }],
    })
}

fn public_review_status(action: ReferenceReviewAction) -> &'static str {
    match action {
        ReferenceReviewAction::Accept | ReferenceReviewAction::Reverse => "accepted",
        ReferenceReviewAction::Reject => "rejected",
        ReferenceReviewAction::Reopen => "open",
        ReferenceReviewAction::Delete => "deleted",
        ReferenceReviewAction::Retarget => "accepted",
    }
}

fn with_idempotent(mut result: Value) -> Value {
    if let Some(object) = result.as_object_mut() {
        object.insert("idempotent".into(), Value::Bool(true));
    }
    result
}

fn parse_string_array(text: &str) -> Vec<String> {
    serde_json::from_str(text).unwrap_or_default()
}

fn normalize_title(value: &str) -> String {
    value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn reference_index_reference(raw: RawReferenceRecord) -> ReferenceIndexReference {
    ReferenceIndexReference {
        raw_reference_id: raw.raw_reference_id,
        source_ref: raw.source_ref,
        references_artifact_hash: raw.references_artifact_hash,
        reference_index: raw.reference_index,
        raw_hash: raw.raw_hash,
        parsed_title: raw.parsed_title,
        normalized_title: raw.normalized_title,
        year: raw.year,
        authors_json: raw.authors_json,
        raw_reference: raw.raw_reference,
        canonical_reference_id: raw.canonical_reference_id,
        status: raw.status,
        roles_json: raw.roles_json,
        diagnostics_json: raw.diagnostics_json,
        created_at: raw.created_at,
        updated_at: raw.updated_at,
    }
}

fn reference_application_error(code: &str) -> ReferenceApplicationError {
    match code {
        "invalid_request" => ReferenceApplicationError::InvalidRequest,
        "basis_mismatch" => ReferenceApplicationError::BasisMismatch,
        "reverse_host_result_invalid" | "reverse_host_page_cycle" => {
            ReferenceApplicationError::HostResultInvalid
        }
        "reverse_host_input_too_large" => ReferenceApplicationError::HostInputTooLarge,
        "reverse_host_page_limit_exceeded" => ReferenceApplicationError::HostPageLimitExceeded,
        _ => ReferenceApplicationError::Unavailable,
    }
}

fn now_string() -> String {
    synthesis_protocol::utc_now_iso8601()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::RepositoryPort;
    use crate::reference::{
        ReferenceHostArtifactReadiness, ReferenceHostArtifactsPage, ReferenceHostItemsByRef,
        ReferenceHostItemsPage, ReferenceObservationContext, ReferenceObservationScope,
    };
    use crate::reference_matching::{ReferenceMatchConfidence, ReferenceMatchDisposition};
    use crate::reference_matching::{
        ReferenceMatchKind, ReferenceMatchPass, ReferenceMatcherInput, ReferenceMatcherOutcome,
        ReferenceMatcherPort,
    };
    use std::path::Path;
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
    use std::sync::{Condvar, Mutex};
    use std::time::Duration;
    use synthesis_repository::{
        CacheBasisRecord, CanonicalReferenceRecord, RawReferenceRecord, ReferenceBindingFactRecord,
        ReferenceProjectionReplacement, ReferenceProjectionScope, ReferenceRedirectFactRecord,
        ReferenceRevisionReviewRecord, RepositoryIdentity,
    };

    #[derive(Clone)]
    struct FakeHost {
        item_calls: Arc<AtomicUsize>,
        artifact_scan_calls: Arc<AtomicUsize>,
        artifact_readiness_calls: Arc<AtomicUsize>,
        fail_items: Arc<AtomicBool>,
        fail_reads: Arc<AtomicBool>,
        fail_locator: Arc<Mutex<Option<String>>>,
        read_locators: Arc<Mutex<Vec<String>>>,
        completed_read_locators: Arc<Mutex<Vec<String>>>,
        active_reads: Arc<AtomicUsize>,
        max_active_reads: Arc<AtomicUsize>,
        synchronize_reads: Arc<AtomicBool>,
        read_completion: Arc<(Mutex<ReadCompletionState>, Condvar)>,
        include_second: Arc<AtomicBool>,
        large_estimates: Arc<AtomicBool>,
        empty_items: Arc<AtomicBool>,
        references_for_second: Arc<AtomicBool>,
        readiness_requests: Arc<Mutex<Vec<Vec<String>>>>,
        target_requests: Arc<Mutex<Vec<Vec<String>>>>,
        snapshot_revision: Arc<Mutex<String>>,
    }

    #[derive(Default)]
    struct ReadCompletionState {
        entered: usize,
        release_first: bool,
    }

    impl FakeHost {
        fn new() -> Self {
            Self {
                item_calls: Arc::new(AtomicUsize::new(0)),
                artifact_scan_calls: Arc::new(AtomicUsize::new(0)),
                artifact_readiness_calls: Arc::new(AtomicUsize::new(0)),
                fail_items: Arc::new(AtomicBool::new(false)),
                fail_reads: Arc::new(AtomicBool::new(false)),
                fail_locator: Arc::new(Mutex::new(None)),
                read_locators: Arc::new(Mutex::new(Vec::new())),
                completed_read_locators: Arc::new(Mutex::new(Vec::new())),
                active_reads: Arc::new(AtomicUsize::new(0)),
                max_active_reads: Arc::new(AtomicUsize::new(0)),
                synchronize_reads: Arc::new(AtomicBool::new(false)),
                read_completion: Arc::new((
                    Mutex::new(ReadCompletionState::default()),
                    Condvar::new(),
                )),
                include_second: Arc::new(AtomicBool::new(true)),
                large_estimates: Arc::new(AtomicBool::new(false)),
                empty_items: Arc::new(AtomicBool::new(false)),
                references_for_second: Arc::new(AtomicBool::new(true)),
                readiness_requests: Arc::new(Mutex::new(Vec::new())),
                target_requests: Arc::new(Mutex::new(Vec::new())),
                snapshot_revision: Arc::new(Mutex::new("revision:1".into())),
            }
        }

        fn item(paper_ref: &str, item_key: &str, title: &str) -> ReferenceHostItem {
            ReferenceHostItem {
                paper_ref: paper_ref.into(),
                library_id: 1,
                item_key: item_key.into(),
                item_type: "journalArticle".into(),
                title: title.into(),
                year: "2024".into(),
                date: "2024".into(),
                creators: vec!["Author".into()],
                tags: Vec::new(),
                collections: Vec::new(),
                doi: String::new(),
                arxiv: String::new(),
                isbn: String::new(),
                url: String::new(),
                citekey: String::new(),
                date_added: "1".into(),
                updated_at: "1".into(),
                metadata_hash: format!("sha256:{}", "a".repeat(64)),
            }
        }
    }

    impl ReferenceHostPort for FakeHost {
        fn list_items_page(
            &self,
            cursor: &str,
            limit: usize,
        ) -> Result<ReferenceHostItemsPage, String> {
            self.item_calls.fetch_add(1, Ordering::Relaxed);
            if self.fail_items.load(Ordering::Relaxed) {
                return Err("reverse_host_unavailable".into());
            }
            if self.empty_items.load(Ordering::Relaxed) {
                return Ok(ReferenceHostItemsPage {
                    items: Vec::new(),
                    cursor: cursor.into(),
                    next_cursor: String::new(),
                    snapshot_revision: self.snapshot_revision.lock().unwrap().clone(),
                    has_more: false,
                    returned: 0,
                    total: 0,
                    limit,
                });
            }
            match cursor {
                "" => {
                    let has_more = self.include_second.load(Ordering::Relaxed);
                    Ok(ReferenceHostItemsPage {
                        items: vec![Self::item("1:AAAA1111", "AAAA1111", "Paper A")],
                        cursor: String::new(),
                        next_cursor: if has_more {
                            "items:2".into()
                        } else {
                            String::new()
                        },
                        snapshot_revision: self.snapshot_revision.lock().unwrap().clone(),
                        has_more,
                        returned: 1,
                        total: if has_more { 2 } else { 1 },
                        limit,
                    })
                }
                "items:2" => Ok(ReferenceHostItemsPage {
                    items: vec![Self::item("1:BBBB2222", "BBBB2222", "Paper B")],
                    cursor: cursor.into(),
                    next_cursor: String::new(),
                    snapshot_revision: self.snapshot_revision.lock().unwrap().clone(),
                    has_more: false,
                    returned: 1,
                    total: 2,
                    limit,
                }),
                _ => Err("reverse_host_result_invalid".into()),
            }
        }

        fn get_items_by_ref(
            &self,
            paper_refs: &[String],
        ) -> Result<ReferenceHostItemsByRef, String> {
            self.target_requests
                .lock()
                .unwrap()
                .push(paper_refs.to_vec());
            let items = paper_refs
                .iter()
                .filter_map(|paper_ref| match paper_ref.as_str() {
                    "1:AAAA1111" => Some(Self::item("1:AAAA1111", "AAAA1111", "Paper A")),
                    "1:BBBB2222" => Some(Self::item("1:BBBB2222", "BBBB2222", "Paper B")),
                    _ => None,
                })
                .collect::<Vec<_>>();
            let returned = items
                .iter()
                .map(|item| item.paper_ref.clone())
                .collect::<HashSet<_>>();
            Ok(ReferenceHostItemsByRef {
                items,
                missing_paper_refs: paper_refs
                    .iter()
                    .filter(|paper_ref| !returned.contains(*paper_ref))
                    .cloned()
                    .collect(),
            })
        }
        fn scan_artifacts_page(
            &self,
            cursor: &str,
            limit: usize,
            _paper_refs: &[String],
            _artifact_types: &[&str],
        ) -> Result<ReferenceHostArtifactsPage, String> {
            self.artifact_scan_calls.fetch_add(1, Ordering::Relaxed);
            if !cursor.is_empty() {
                return Err("reverse_host_result_invalid".into());
            }
            let mut artifacts = vec![
                ReferenceHostArtifact {
                    paper_ref: "1:AAAA1111".into(),
                    artifact_type: "references".into(),
                    payload_type: "application/json".into(),
                    status: "available".into(),
                    locator: "reference:a".into(),
                    payload_hash: "sha256:reference-a".into(),
                    estimated_size: Some(if self.large_estimates.load(Ordering::Relaxed) {
                        REFERENCE_REFRESH_ESTIMATED_BATCH_BYTES / 2 + 1
                    } else {
                        100
                    }),
                    note_key: None,
                    note_title: None,
                    missing_reason: None,
                    diagnostics: Vec::new(),
                    literature_quality: None,
                },
                ReferenceHostArtifact {
                    paper_ref: "1:BBBB2222".into(),
                    artifact_type: "references".into(),
                    payload_type: "application/json".into(),
                    status: "available".into(),
                    locator: "reference:b".into(),
                    payload_hash: "sha256:reference-b".into(),
                    estimated_size: Some(if self.large_estimates.load(Ordering::Relaxed) {
                        REFERENCE_REFRESH_ESTIMATED_BATCH_BYTES / 2 + 1
                    } else {
                        100
                    }),
                    note_key: None,
                    note_title: None,
                    missing_reason: None,
                    diagnostics: Vec::new(),
                    literature_quality: None,
                },
                ReferenceHostArtifact {
                    paper_ref: "1:AAAA1111".into(),
                    artifact_type: "digest".into(),
                    payload_type: "text/markdown".into(),
                    status: "missing".into(),
                    locator: String::new(),
                    payload_hash: String::new(),
                    estimated_size: None,
                    note_key: None,
                    note_title: None,
                    missing_reason: None,
                    diagnostics: Vec::new(),
                    literature_quality: None,
                },
                ReferenceHostArtifact {
                    paper_ref: "1:AAAA1111".into(),
                    artifact_type: "literature_score".into(),
                    payload_type: "application/json".into(),
                    status: "available".into(),
                    locator: "literature-score:a".into(),
                    payload_hash: "sha256:literature-score-a".into(),
                    estimated_size: Some(100),
                    note_key: None,
                    note_title: None,
                    missing_reason: None,
                    diagnostics: Vec::new(),
                    literature_quality: Some(json!({
                        "status":"available",
                        "schema":"literature_score.v1",
                        "overall_score":68.0,
                        "confidence":0.8,
                        "confidence_adjusted_score":64.4,
                        "quality_prior":0.644,
                    })),
                },
            ];
            if !self.references_for_second.load(Ordering::Relaxed) {
                artifacts.retain(|artifact| {
                    !(artifact.paper_ref == "1:BBBB2222" && artifact.artifact_type == "references")
                });
            }
            Ok(ReferenceHostArtifactsPage {
                artifacts,
                cursor: String::new(),
                next_cursor: String::new(),
                has_more: false,
                returned: 2,
                limit,
                snapshot_revision: "revision-1".into(),
            })
        }

        fn artifact_readiness(
            &self,
            paper_refs: &[String],
            _artifact_types: &[&str],
        ) -> Result<ReferenceHostArtifactReadiness, String> {
            self.artifact_readiness_calls
                .fetch_add(1, Ordering::Relaxed);
            self.readiness_requests
                .lock()
                .expect("readiness request log")
                .push(paper_refs.to_vec());
            let mut artifacts = paper_refs
                .iter()
                .map(|paper_ref| ReferenceHostArtifact {
                    paper_ref: paper_ref.clone(),
                    artifact_type: "references".into(),
                    payload_type: "application/json".into(),
                    status: "available".into(),
                    locator: format!("reference:{paper_ref}"),
                    payload_hash: format!("sha256:reference:{paper_ref}"),
                    estimated_size: Some(100),
                    note_key: None,
                    note_title: None,
                    missing_reason: None,
                    diagnostics: Vec::new(),
                    literature_quality: None,
                })
                .collect::<Vec<_>>();
            if paper_refs.iter().any(|paper_ref| paper_ref == "1:AAAA1111") {
                artifacts.push(ReferenceHostArtifact {
                    paper_ref: "1:AAAA1111".into(),
                    artifact_type: "literature_score".into(),
                    payload_type: "application/json".into(),
                    status: "available".into(),
                    locator: "literature-score:a".into(),
                    payload_hash: "sha256:literature-score-a".into(),
                    estimated_size: Some(100),
                    note_key: None,
                    note_title: None,
                    missing_reason: None,
                    diagnostics: Vec::new(),
                    literature_quality: Some(json!({
                        "status":"available",
                        "schema":"literature_score.v1",
                        "overall_score":68.0,
                        "confidence":0.8,
                        "confidence_adjusted_score":64.4,
                        "quality_prior":0.644,
                    })),
                });
            }
            Ok(ReferenceHostArtifactReadiness { artifacts })
        }

        fn read_artifact(
            &self,
            locator: &str,
            expected_hash: &str,
        ) -> Result<ReferenceHostArtifactRead, String> {
            if self.fail_reads.load(Ordering::Relaxed) {
                return Err("reverse_host_response_body_truncated".into());
            }
            self.read_locators
                .lock()
                .expect("read locator log")
                .push(locator.into());
            let active_reads = self.active_reads.fetch_add(1, Ordering::SeqCst) + 1;
            self.max_active_reads
                .fetch_max(active_reads, Ordering::SeqCst);
            let synchronize_reads = self.synchronize_reads.load(Ordering::Relaxed);
            if synchronize_reads {
                let (state, changed) = &*self.read_completion;
                let mut state = state.lock().expect("read completion state");
                state.entered += 1;
                changed.notify_all();
                while state.entered < 2 {
                    let (next, timeout) = changed
                        .wait_timeout(state, Duration::from_secs(5))
                        .expect("both reads entered");
                    state = next;
                    assert!(!timeout.timed_out(), "second read did not enter");
                }
                if locator == "reference:a" {
                    while !state.release_first {
                        let (next, timeout) = changed
                            .wait_timeout(state, Duration::from_secs(5))
                            .expect("second read completed");
                        state = next;
                        assert!(!timeout.timed_out(), "second read did not complete");
                    }
                }
            }
            self.active_reads.fetch_sub(1, Ordering::SeqCst);
            self.completed_read_locators
                .lock()
                .expect("completed read locator log")
                .push(locator.into());
            if synchronize_reads && locator == "reference:b" {
                let (state, changed) = &*self.read_completion;
                state.lock().expect("read completion state").release_first = true;
                changed.notify_all();
            }
            if self.fail_locator.lock().expect("failed locator").as_deref() == Some(locator) {
                return Err("reverse_host_response_body_truncated".into());
            }
            let title = match locator {
                "reference:a" => "External A",
                "reference:b" => "External B",
                _ => return Err("reverse_host_result_invalid".into()),
            };
            let source_reference_id = match locator {
                "reference:a" => "fixture-source-reference-a",
                "reference:b" => "fixture-source-reference-b",
                _ => return Err("reverse_host_result_invalid".into()),
            };
            Ok(ReferenceHostArtifactRead {
                status: "available".into(),
                payload_hash: expected_hash.into(),
                current_hash: String::new(),
                content: Some(json!({
                    "kind":"json",
                    "value":{
                        "schema":"source_reference_artifact.v1",
                        "references":[{
                            "sourceReferenceId":source_reference_id,
                            "extraction":null,
                            "bibliography":{
                                "title":title,
                                "authors":["External Author"],
                                "year":2020
                            },
                            "matching":{}
                        }]
                    },
                })),
                references_basis: None,
                diagnostics: Vec::new(),
            })
        }
    }

    struct FakeMatcher {
        fail: Arc<AtomicBool>,
    }

    impl ReferenceMatcherPort for FakeMatcher {
        fn match_pass(
            &self,
            pass: ReferenceMatchPass,
            input: &ReferenceMatcherInput,
        ) -> Result<Vec<ReferenceMatcherOutcome>, String> {
            if self.fail.load(Ordering::Relaxed) {
                return Err("worker_failed".into());
            }
            if pass == ReferenceMatchPass::CanonicalRedirect {
                return Ok(Vec::new());
            }
            let source = input
                .raw_references
                .first()
                .ok_or_else(|| "missing_reference".to_owned())?;
            let target = input
                .host_candidates
                .first()
                .ok_or_else(|| "missing_candidate".to_owned())?;
            Ok(vec![ReferenceMatcherOutcome {
                semantic_key: format!(
                    "binding::{}::{}::{}",
                    source.canonical_reference_id, target.library_id, target.item_key
                ),
                kind: ReferenceMatchKind::Binding,
                disposition: ReferenceMatchDisposition::Review,
                confidence: ReferenceMatchConfidence::Low,
                source_canonical_reference_id: source.canonical_reference_id.clone(),
                source_raw_reference_ids: vec![source.raw_reference_id.clone()],
                target_canonical_reference_id: String::new(),
                target_library_id: target.library_id,
                target_item_key: target.item_key.clone(),
                score: 0.5,
                reasons: vec!["fixture".into()],
                evidence: json!({"source":"fixture"}),
                diagnostics: Vec::new(),
            }])
        }
    }

    fn test_root(label: &str) -> synthesis_test_support::TestRoot {
        synthesis_test_support::TestRoot::new(&format!("synthesis-reference-canonical-{label}"))
    }

    #[test]
    fn matching_terminal_event_projects_counts_without_warning_text() {
        let event = operation_result_event(
            NativeDiagnosticEvent::new("operation", "operation-completed", "succeeded")
                .capability("advanced_reference_matching")
                .operation_id(MATCHING_JOB_ID),
            &json!({
                "ok":true,
                "status":"promoted",
                "matching_hash":format!("sha256:{}", "c".repeat(64)),
                "proposal_created_count":0,
                "fact_count":2,
                "warnings":["private paper title"],
            }),
        );
        let source = serde_json::to_string(&event).expect("terminal event");
        assert!(source.contains("\"semanticStatus\":\"promoted\""));
        assert!(source.contains("\"proposalCount\":0"));
        assert!(source.contains("\"factCount\":2"));
        assert!(source.contains("\"warningCount\":1"));
        assert!(!source.contains("private paper title"));

        let early_failure = operation_result_event(
            NativeDiagnosticEvent::new("operation", "operation-failed", "failed")
                .code("basis_mismatch"),
            &json!({"ok":false,"status":"basis_mismatch"}),
        );
        let source = serde_json::to_string(&early_failure).expect("early failure event");
        assert!(source.contains("\"semanticStatus\":\"basis_mismatch\""));
        assert!(!source.contains("matchingHash"));
        assert!(!source.contains("proposalCount"));
    }

    fn application(
        root: &Path,
        host: Arc<FakeHost>,
        fail: Arc<AtomicBool>,
    ) -> ReferenceApplication {
        let repository = Repository::open(
            root,
            RepositoryIdentity {
                profile_id: "profile".into(),
                data_root_id: "data".into(),
            },
        )
        .expect("repository");
        let repository = Arc::new(RepositoryPort::new(Arc::new(Mutex::new(repository))));
        ReferenceApplication::new(
            repository.clone(),
            ReferenceRefreshApplication::new(repository.clone()),
            ReferenceMatchingApplication::new(repository, Arc::new(FakeMatcher { fail })),
            host,
        )
    }

    fn canonical(id: &str) -> CanonicalReferenceRecord {
        CanonicalReferenceRecord {
            canonical_reference_id: id.into(),
            title: id.into(),
            normalized_title: id.to_lowercase(),
            authors_json: "[]".into(),
            identifiers_json: "{}".into(),
            metadata_hash: format!("sha256:{id}"),
            status: "active".into(),
            created_at: "1".into(),
            updated_at: "1".into(),
            ..CanonicalReferenceRecord::default()
        }
    }

    fn redirect(from: &str, to: &str) -> ReferenceRedirectFactRecord {
        ReferenceRedirectFactRecord {
            from_canonical_reference_id: from.into(),
            to_canonical_reference_id: to.into(),
            reason: "canonical_revision_manual_merge".into(),
            diagnostics_json: "[]".into(),
            created_at: "1".into(),
            updated_at: "2".into(),
        }
    }

    fn seed_canonical_review_fixture(root: &Path) {
        let mut repository = Repository::open(
            root,
            RepositoryIdentity {
                profile_id: "profile".into(),
                data_root_id: "data".into(),
            },
        )
        .expect("repository fixture");
        for id in ["a", "b", "c", "d", "e", "f", "g"] {
            repository
                .upsert_canonical_reference_record(&canonical(id))
                .expect("canonical fixture");
        }
        repository
            .upsert_reference_revision_review_record(&ReferenceRevisionReviewRecord {
                review_id: "review:f".into(),
                source_ref: "1:AAAA1111".into(),
                canonical_reference_id: "f".into(),
                status: "open".into(),
                reason: "protected_canonical_changed".into(),
                payload_json: "{\"successorCanonicalReferenceId\":\"g\"}".into(),
                created_at: "1".into(),
                updated_at: "1".into(),
            })
            .expect("revision review fixture");
    }

    #[test]
    fn workbench_index_pages_read_one_host_batch_and_bind_reference_basis() {
        let root = test_root("workbench-index-pages");
        let host = Arc::new(FakeHost::new());
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        app.refresh_now().expect("reference refresh");
        let calls = host.item_calls.load(Ordering::Relaxed);
        host.readiness_requests
            .lock()
            .expect("readiness log")
            .clear();
        let first = app
            .workbench_index(
                &json!({"registry":{
                    "scope":"library", "expandedSourceRefs":[], "cursor":"", "limit":25
                }}),
                1,
            )
            .expect("first page");
        assert_eq!(host.item_calls.load(Ordering::Relaxed), calls + 1);
        assert_eq!(first["registry"]["rows"].as_array().unwrap().len(), 1);
        assert_eq!(first["registry"]["rows"][0]["paper_ref"], "1:AAAA1111");
        assert!(first["registry"]["rows"][0].get("references").is_none());
        assert_eq!(first["registry"]["page"]["hasMore"], true);
        assert_eq!(first["registry"]["page"]["total"], 2);
        assert_eq!(
            host.readiness_requests.lock().unwrap().as_slice(),
            &[vec!["1:AAAA1111".to_owned()]]
        );
        let next = first["registry"]["page"]["nextCursor"].as_str().unwrap();
        let basis = first["registry"]["page"]["basis"].as_str().unwrap();
        let second = app
            .workbench_index(
                &json!({"registry":{
                    "scope":"library", "expandedSourceRefs":[], "cursor":next,
                    "limit":25, "expectedBasis":basis
                }}),
                1,
            )
            .expect("second page");
        assert_eq!(second["registry"]["page"]["basis"], basis);
        assert_eq!(second["registry"]["page"]["hasMore"], false);
        assert_eq!(second["registry"]["page"]["total"], 2);
        assert_eq!(second["registry"]["rows"][0]["paper_ref"], "1:BBBB2222");
        let continuation_calls = host.item_calls.load(Ordering::Relaxed);
        assert_eq!(
            app.workbench_index(
                &json!({"registry":{
                    "scope":"library", "expandedSourceRefs":[], "cursor":next, "limit":25
                }}),
                1
            )
            .unwrap_err(),
            "invalid_request",
            "a continuation without expectedBasis must be rejected before the Host call",
        );
        assert_eq!(host.item_calls.load(Ordering::Relaxed), continuation_calls);
        let change = redirect("changed", "changed-target");
        app.repository
            .with_writer(|repository| repository.upsert_canonical_reference_redirect(&change))
            .unwrap();
        assert_eq!(
            app.workbench_index(
                &json!({"registry":{
                    "scope":"library", "expandedSourceRefs":[], "cursor":next,
                    "limit":25, "expectedBasis":basis
                }}),
                1
            )
            .unwrap_err(),
            "basis_mismatch"
        );
    }

    #[test]
    fn workbench_index_rescan_refreshes_host_epoch_but_continuations_require_exact_basis() {
        let root = test_root("workbench-index-rescan");
        let host = Arc::new(FakeHost::new());
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        let first = app.workbench_index(
            &json!({"registry":{"scope":"library","search":" Paper ","projection":"matches","cursor":"","limit":25}}),
            1,
        ).expect("initial directory scan");
        let old_basis = first["registry"]["page"]["basis"].as_str().unwrap();
        *host.snapshot_revision.lock().unwrap() = "revision:2".into();
        let rescan = app.workbench_index(
            &json!({"registry":{"scope":"all","search":"paper","projection":"matches","cursor":"","limit":25,"expectedBasis":old_basis}}),
            1,
        ).expect("first batch accepts a fresh Host epoch");
        let fresh_basis = rescan["registry"]["page"]["basis"].as_str().unwrap();
        assert_ne!(fresh_basis, old_basis);
        assert_eq!(
            rescan["registry"]["matchedSourceRefs"],
            json!(["1:AAAA1111"])
        );
        assert!(rescan["registry"]["rows"].as_array().unwrap().is_empty());
        let next = rescan["registry"]["page"]["nextCursor"].as_str().unwrap();
        assert_eq!(app.workbench_index(
            &json!({"registry":{"scope":"library","search":"paper","projection":"matches","cursor":next,"limit":25,"expectedBasis":old_basis}}),
            1,
        ).unwrap_err(), "basis_mismatch");
        let continuation = app.workbench_index(
            &json!({"registry":{"scope":"library","search":"paper","projection":"matches","cursor":next,"limit":25,"expectedBasis":fresh_basis}}),
            1,
        ).expect("continuation uses the new exact basis");
        assert_eq!(
            continuation["registry"]["matchedSourceRefs"],
            json!(["1:BBBB2222"])
        );
        for (scope, search, library_id) in [
            ("referenced", "paper", 1),
            ("library", "changed", 1),
            ("library", "paper", 2),
        ] {
            assert_eq!(app.workbench_index(
                &json!({"registry":{"scope":scope,"search":search,"projection":"matches","cursor":"","limit":25,"expectedBasis":old_basis}}),
                library_id,
            ).unwrap_err(), "basis_mismatch");
        }
        let change = redirect("rescan-change", "rescan-target");
        app.repository
            .with_writer(|repository| repository.upsert_canonical_reference_redirect(&change))
            .unwrap();
        assert_eq!(app.workbench_index(
            &json!({"registry":{"scope":"library","search":"paper","projection":"matches","cursor":"","limit":25,"expectedBasis":fresh_basis}}),
            1,
        ).unwrap_err(), "basis_mismatch");
    }

    #[test]
    fn workbench_index_details_skip_library_enumeration_and_readiness() {
        let root = test_root("workbench-index-details");
        let host = Arc::new(FakeHost::new());
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        app.refresh_now().expect("reference refresh");
        let page = app
            .workbench_index(
                &json!({"registry":{
                    "scope":"library", "expandedSourceRefs":[], "cursor":"", "limit":25
                }}),
                1,
            )
            .expect("first page");
        let basis = page["registry"]["page"]["basis"]
            .as_str()
            .unwrap()
            .to_owned();
        let calls = host.item_calls.load(Ordering::Relaxed);
        let readiness = host.artifact_readiness_calls.load(Ordering::Relaxed);
        let result = app.workbench_index(&json!({"registry":{
            "scope":"library", "expandedSourceRefs":[], "sourceRefs":["1:AAAA1111"], "expectedBasis":basis
        }}), 1).expect("details");
        assert_eq!(host.item_calls.load(Ordering::Relaxed), calls);
        assert_eq!(
            host.artifact_readiness_calls.load(Ordering::Relaxed),
            readiness
        );
        let rows = result["registry"]["rows"].as_array().unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["paper_ref"], "1:AAAA1111");
        assert!(rows[0]["artifactCoverage"].is_string());
        assert!(rows[0]["missing_artifacts"].is_array());
        assert!(
            !rows[0]["references"].as_array().unwrap().is_empty(),
            "detail rows embed references for every requested source",
        );
        assert!(
            app.workbench_index(
                &json!({"registry":{
                    "scope":"library", "expandedSourceRefs":[], "sourceRefs":["1:ZZZZ9999"]
                }}),
                1
            )
            .is_err(),
            "a missing detail ref must fail"
        );
        assert!(
            app.workbench_index(
                &json!({"registry":{
                    "scope":"library", "expandedSourceRefs":[], "sourceRefs":["1:AAAA1111"]
                }}),
                2
            )
            .is_err(),
            "an out-of-scope detail ref must fail"
        );
        assert!(app.workbench_index(&json!({"registry":{
            "scope":"library", "expandedSourceRefs":[], "sourceRefs":["1:AAAA1111"], "limit":25
        }}), 1).is_err());
    }

    #[test]
    fn workbench_referenced_index_keeps_empty_nonterminal_source_pages() {
        let root = test_root("workbench-index-empty-batch");
        let host = Arc::new(FakeHost::new());
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        // No Reference refresh: the first source batch has no indexed references.
        let result = app
            .workbench_index(
                &json!({"registry":{
                    "scope":"referenced", "expandedSourceRefs":[], "cursor":"", "limit":25
                }}),
                1,
            )
            .expect("empty source page");
        assert!(result["registry"]["rows"].as_array().unwrap().is_empty());
        assert_eq!(result["registry"]["page"]["hasMore"], true);
        assert_eq!(result["registry"]["page"]["total"], Value::Null);
        assert_eq!(host.artifact_readiness_calls.load(Ordering::Relaxed), 0);
    }

    #[test]
    fn workbench_index_projects_the_strict_registry_contract() {
        let root = test_root("workbench-index-contract");
        let host = Arc::new(FakeHost::new());
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        app.refresh_now().expect("reference refresh");
        app.repository
            .with_writer(|repository| {
                for (library_id, item_key) in [(1_i64, "BBBB2222"), (2, "AAAA1111")] {
                    repository.execute(
                        "INSERT INTO synt_tag_audit_active(
                           library_id,item_key,snapshot_revision,audited_revision,
                           audited_tag_digest,non_compliant_tags_json
                         ) VALUES(?,?,?,?,?,?)",
                        &[
                            json!(library_id),
                            json!(item_key),
                            json!("snapshot"),
                            json!("revision"),
                            json!("digest"),
                            json!("[\"topic:agents\"]"),
                        ],
                    )?;
                }
                Ok(())
            })
            .expect("tag audit fixture");
        let scans_before_index = host.artifact_scan_calls.load(Ordering::Relaxed);
        let readiness_before_index = host.artifact_readiness_calls.load(Ordering::Relaxed);

        let projection = app
            .workbench_index(
                &json!({
                    "registry":{
                        "scope":"library",
                        "expandedSourceRefs":["1:AAAA1111"],
                    },
                }),
                1,
            )
            .expect("workbench index");
        assert_eq!(
            host.artifact_scan_calls.load(Ordering::Relaxed),
            scans_before_index,
            "Workbench Index must not request artifact payload scans",
        );
        assert_eq!(
            host.artifact_readiness_calls.load(Ordering::Relaxed),
            readiness_before_index + 1,
        );
        assert_eq!(
            host.readiness_requests
                .lock()
                .expect("readiness request log")
                .as_slice(),
            &[vec!["1:AAAA1111".to_owned(), "1:BBBB2222".to_owned()]],
            "Workbench Index must read readiness for the displayed page",
        );
        let registry = projection["registry"].as_object().expect("registry");
        assert_eq!(
            registry.keys().cloned().collect::<BTreeSet<_>>(),
            BTreeSet::from(["cacheStatus".into(), "rows".into()])
        );
        assert_eq!(registry["cacheStatus"]["status"], "ready");
        let rows = registry["rows"].as_array().expect("registry rows");
        assert_eq!(rows.len(), 2);
        let first = rows[0].as_object().expect("registry row");
        assert_eq!(
            first.keys().cloned().collect::<BTreeSet<_>>(),
            BTreeSet::from([
                "artifactCoverage".into(),
                "item_key".into(),
                "library_id".into(),
                "metadata_hash".into(),
                "missing_artifacts".into(),
                "needsTagRegulation".into(),
                "paper_ref".into(),
                "ratingScore".into(),
                "reference_count".into(),
                "references".into(),
                "title".into(),
                "unbound_reference_count".into(),
                "updated_at".into(),
                "year".into(),
            ]),
        );
        assert_eq!(first["paper_ref"], "1:AAAA1111");
        assert_eq!(first["library_id"], 1);
        assert_eq!(first["item_key"], "AAAA1111");
        assert_eq!(first["metadata_hash"], format!("sha256:{}", "a".repeat(64)));
        assert_eq!(first["updated_at"], "1");
        assert_eq!(first["ratingScore"], 68.0);
        assert_eq!(first["references"].as_array().expect("references").len(), 1);
        assert_eq!(
            first["needsTagRegulation"], false,
            "library 2 does not leak into library 1"
        );
        assert_eq!(
            rows[1]["needsTagRegulation"], true,
            "a published active row is an explicit true",
        );
        assert_eq!(rows[1]["item_key"], "BBBB2222");
    }

    fn rating_artifact(quality: Option<Value>) -> ReferenceHostArtifact {
        ReferenceHostArtifact {
            paper_ref: "1:AAAA1111".into(),
            artifact_type: "literature_score".into(),
            payload_type: "application/json".into(),
            status: "available".into(),
            locator: "literature-score:a".into(),
            payload_hash: "sha256:literature-score-a".into(),
            estimated_size: Some(100),
            note_key: None,
            note_title: None,
            missing_reason: None,
            diagnostics: Vec::new(),
            literature_quality: quality,
        }
    }

    #[test]
    fn literature_rating_score_accepts_boundaries_and_rejects_invalid_quality() {
        let quality = |overall: f64, confidence: f64, adjusted: f64, prior: f64| {
            Some(json!({
                "status":"available",
                "schema":"literature_score.v1",
                "overall_score":overall,
                "confidence":confidence,
                "confidence_adjusted_score":adjusted,
                "quality_prior":prior,
            }))
        };
        assert_eq!(
            literature_rating_score(&rating_artifact(quality(68.0, 0.8, 64.4, 0.644))),
            Some(68.0),
        );
        assert_eq!(
            literature_rating_score(&rating_artifact(quality(0.0, 0.5, 0.0, 0.25))),
            Some(0.0),
        );
        assert_eq!(
            literature_rating_score(&rating_artifact(quality(100.0, 1.0, 100.0, 1.0))),
            Some(100.0),
        );
        assert_eq!(
            literature_rating_score(&rating_artifact(quality(68.0, 0.8, 64.4, 0.9))),
            None,
            "a mismatched quality prior is not a valid score",
        );
        assert_eq!(
            literature_rating_score(&rating_artifact(quality(120.0, 0.8, 64.4, 0.8))),
            None,
            "an out-of-range overall score is not a valid score",
        );
        assert_eq!(literature_rating_score(&rating_artifact(None)), None);
        let mut unavailable = rating_artifact(quality(68.0, 0.8, 64.4, 0.644));
        unavailable.status = "missing".into();
        assert_eq!(literature_rating_score(&unavailable), None);
    }

    #[test]
    fn workbench_index_reads_readiness_only_for_displayed_reference_rows() {
        let root = test_root("workbench-index-referenced-readiness");
        let host = Arc::new(FakeHost::new());
        host.references_for_second.store(false, Ordering::Relaxed);
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        app.refresh_now().expect("reference refresh");
        host.readiness_requests
            .lock()
            .expect("readiness request log")
            .clear();

        let projection = app
            .workbench_index(&json!({"registry":{"scope":"referenced"}}), 1)
            .expect("workbench index");
        let rows = projection["registry"]["rows"].as_array().expect("rows");
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["paper_ref"], "1:AAAA1111");
        assert_eq!(rows[0]["ratingScore"], 68.0);
        assert_eq!(
            host.readiness_requests
                .lock()
                .expect("readiness request log")
                .as_slice(),
            &[vec!["1:AAAA1111".to_owned()]],
            "referenced scope must filter before reading readiness",
        );
    }

    #[test]
    fn workbench_index_searches_unexpanded_references_and_matches_without_readiness() {
        let root = test_root("workbench-index-search");
        let host = Arc::new(FakeHost::new());
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        app.refresh_now().expect("reference refresh");
        let expanded = app
            .workbench_index(
                &json!({"registry":{"scope":"library","expandedSourceRefs":["1:AAAA1111"]}}),
                1,
            )
            .expect("expanded row");
        let reference_title = expanded["registry"]["rows"][0]["references"][0]["title"]
            .as_str()
            .expect("reference title");
        host.readiness_requests.lock().unwrap().clear();

        let matches = app
            .workbench_index(
                &json!({"registry":{"scope":"library","search":reference_title,"projection":"matches","cursor":"","limit":25}}),
                1,
            )
            .expect("search matches");
        assert!(matches["registry"]["rows"].as_array().unwrap().is_empty());
        assert_eq!(matches["registry"]["page"]["returned"], 1);
        assert_eq!(matches["registry"]["page"]["total"], Value::Null);
        assert_eq!(
            matches["registry"]["matchedSourceRefs"],
            json!(["1:AAAA1111"])
        );
        assert!(host.readiness_requests.lock().unwrap().is_empty());
        let basis = matches["registry"]["page"]["basis"]
            .as_str()
            .expect("matches basis");
        assert_eq!(
            app.workbench_index(
                &json!({"registry":{"scope":"library","search":"changed query","projection":"summary","sourceRefs":["1:AAAA1111"],"expectedBasis":basis}}),
                1,
            )
            .unwrap_err(),
            "basis_mismatch"
        );
        let summary = app
            .workbench_index(
                &json!({"registry":{"scope":"library","search":reference_title,"projection":"summary","sourceRefs":["1:AAAA1111"],"expectedBasis":basis}}),
                1,
            )
            .expect("summary on matches basis");
        assert_eq!(summary["registry"]["rows"].as_array().unwrap().len(), 1);
        assert_eq!(summary["registry"]["rows"][0].get("references"), None);
        host.readiness_requests.lock().unwrap().clear();
        let references = app
            .workbench_index(
                &json!({"registry":{"scope":"library","search":reference_title,"projection":"references","sourceRefs":["1:AAAA1111"],"expectedBasis":basis}}),
                1,
            )
            .expect("references on matches basis");
        assert!(
            !references["registry"]["rows"][0]["references"]
                .as_array()
                .unwrap()
                .is_empty()
        );
        assert!(host.readiness_requests.lock().unwrap().is_empty());
    }

    #[test]
    fn workbench_index_matches_and_retains_the_same_reference_with_external_target_title() {
        let root = test_root("workbench-index-target-search");
        let host = Arc::new(FakeHost::new());
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        app.repository
            .with_writer(|repository| {
                repository.replace_reference_projection(&ReferenceProjectionReplacement {
                    reference_hash: format!("sha256:{}", "9".repeat(64)),
                    input_hash: format!("sha256:{}", "8".repeat(64)),
                    scope: ReferenceProjectionScope::Sources,
                    raw_references: vec![
                        RawReferenceRecord {
                            raw_reference_id: "instance:chosen".into(),
                            source_ref: "1:AAAA1111".into(),
                            canonical_reference_id: "chosen".into(),
                            parsed_title: "Original citation".into(),
                            raw_reference: "Original raw text".into(),
                            status: "active".into(),
                            ..RawReferenceRecord::default()
                        },
                        RawReferenceRecord {
                            raw_reference_id: "instance:other".into(),
                            source_ref: "1:AAAA1111".into(),
                            canonical_reference_id: "other".into(),
                            parsed_title: "Distractor".into(),
                            status: "active".into(),
                            ..RawReferenceRecord::default()
                        },
                    ],
                    canonicals: vec![canonical("chosen"), canonical("other")],
                    bindings: vec![ReferenceBindingFactRecord {
                        binding_id: "binding:chosen".into(),
                        canonical_reference_id: "chosen".into(),
                        library_id: 1,
                        item_key: "BBBB2222".into(),
                        status: "accepted".into(),
                        reviewer: "fixture".into(),
                        ..ReferenceBindingFactRecord::default()
                    }],
                    now: "1".into(),
                    ..ReferenceProjectionReplacement::default()
                })
            })
            .expect("source-bound fixture");

        for search in [
            " Paper B ",
            "instance:chosen",
            "Paper A",
            "1:AAAA1111",
            "1:BBBB2222",
        ] {
            let calls = host.item_calls.load(Ordering::Relaxed);
            let matches = app
                .workbench_index(
                    &json!({"registry":{"scope":"referenced","search":search,"bindingStatus":"accepted","projection":"matches","cursor":"","limit":25}}),
                    1,
                )
                .expect("referenced matches");
            assert_eq!(
                matches["registry"]["matchedSourceRefs"],
                json!(["1:AAAA1111"]),
                "{search}"
            );
            assert_eq!(matches["registry"]["page"]["returned"], 1);
            assert!(matches["registry"]["rows"].as_array().unwrap().is_empty());
            assert_eq!(host.item_calls.load(Ordering::Relaxed), calls + 1);
            let basis = matches["registry"]["page"]["basis"].as_str().unwrap();
            let details = app
                .workbench_index(
                    &json!({"registry":{"scope":"referenced","search":search.trim().to_lowercase(),"bindingStatus":"accepted","projection":"references","sourceRefs":["1:AAAA1111"],"expectedBasis":basis}}),
                    1,
                )
                .expect("matching references");
            let row = &details["registry"]["rows"][0];
            assert_eq!(row["reference_count"], 2);
            let references = row["references"].as_array().unwrap();
            assert_eq!(references.len(), 1, "{search}");
            assert_eq!(references[0]["reference_instance_id"], "instance:chosen");
            assert_eq!(references[0]["target_title"], "Paper B");
        }
        assert!(host.readiness_requests.lock().unwrap().is_empty());
        assert!(
            host.target_requests
                .lock()
                .unwrap()
                .iter()
                .any(|refs| refs == &["1:BBBB2222"])
        );

        for (scope, search, binding, expected) in [
            ("referenced", "Distractor", "accepted", false),
            ("referenced", "Distractor", "unbound", true),
            ("referenced", "2024", "all", false),
            ("library", "Paper B", "all", true),
            ("library", "2024", "all", true),
            ("library", "instance:chosen", "all", false),
        ] {
            let result = app
                .workbench_index(
                    &json!({"registry":{"scope":scope,"search":search,"bindingStatus":binding,"projection":"matches","cursor":"","limit":25}}),
                    1,
                )
                .expect("scope-specific search");
            assert_eq!(
                result["registry"]["page"]["returned"],
                usize::from(expected),
                "{scope}: {search}"
            );
            assert_eq!(result["registry"]["page"]["hasMore"], true);
        }
        let covered = app.workbench_index(
            &json!({"registry":{"scope":"library","search":"paper b","artifactCoverage":"partial","projection":"matches","cursor":"","limit":25}}),
            1,
        ).expect("coverage comes from Host readiness despite missing repository artifacts");
        assert_eq!(
            covered["registry"]["matchedSourceRefs"],
            json!(["1:AAAA1111"])
        );
        host.readiness_requests.lock().unwrap().clear();
        let details = app.workbench_index(
            &json!({"registry":{"scope":"library","search":"paper b","artifactCoverage":"partial","projection":"references","sourceRefs":["1:AAAA1111"],"expectedBasis":covered["registry"]["page"]["basis"]}}),
            1,
        ).expect("hydrate references on the coverage-filtered basis");
        assert_eq!(details["registry"]["rows"].as_array().unwrap().len(), 1);
        assert_eq!(
            details["registry"]["rows"][0]["references"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        assert!(host.readiness_requests.lock().unwrap().is_empty());
    }

    #[test]
    fn workbench_index_ignores_inactive_filters_in_matching_and_basis() {
        let root = test_root("workbench-index-inactive-filters");
        let host = Arc::new(FakeHost::new());
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        app.refresh_now().expect("reference refresh");
        for (scope, filter, value) in [
            ("library", "bindingStatus", "accepted"),
            ("referenced", "artifactCoverage", "complete"),
        ] {
            host.readiness_requests.lock().unwrap().clear();
            let mut registry = json!({"scope":scope,"search":"external a","projection":"matches","cursor":"","limit":25});
            let baseline = app
                .workbench_index(&json!({"registry":registry}), 1)
                .unwrap();
            registry[filter] = json!(value);
            let filtered = app
                .workbench_index(&json!({"registry":registry}), 1)
                .unwrap();
            assert_eq!(
                filtered["registry"]["matchedSourceRefs"],
                json!(["1:AAAA1111"])
            );
            assert_eq!(
                filtered["registry"]["page"]["basis"],
                baseline["registry"]["page"]["basis"]
            );
            assert!(host.readiness_requests.lock().unwrap().is_empty());
            let basis = filtered["registry"]["page"]["basis"].as_str().unwrap();
            for projection in ["summary", "references"] {
                let byref = app.workbench_index(
                    &json!({"registry":{"scope":scope,"search":" External A ","projection":projection,"sourceRefs":["1:AAAA1111"],"expectedBasis":basis}}),
                    1,
                ).expect("byref reuses normalized query basis");
                assert_eq!(byref["registry"]["rows"].as_array().unwrap().len(), 1);
            }
        }
    }

    #[test]
    fn workbench_index_source_ref_summary_reads_readiness_without_references() {
        let root = test_root("workbench-index-source-summary");
        let host = Arc::new(FakeHost::new());
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        app.refresh_now().expect("reference refresh");

        let result = app
            .workbench_index(
                &json!({"registry":{"scope":"library","sourceRefs":["1:AAAA1111"],"projection":"summary"}}),
                1,
            )
            .expect("direct summary");
        assert_eq!(result["registry"]["rows"].as_array().unwrap().len(), 1);
        assert!(
            result["registry"]["rows"][0]
                .get("artifactCoverage")
                .is_some()
        );
        assert_eq!(result["registry"]["rows"][0].get("references"), None);
        assert!(result["registry"].get("page").is_none());
        assert_eq!(
            host.readiness_requests.lock().unwrap().as_slice(),
            &[vec!["1:AAAA1111".to_owned()]],
        );
    }

    #[test]
    fn workbench_index_combines_reference_binding_search_and_host_coverage() {
        let root = test_root("workbench-index-filter-combination");
        let host = Arc::new(FakeHost::new());
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        app.refresh_now().expect("reference refresh");
        let expanded = app
            .workbench_index(
                &json!({"registry":{"scope":"library","expandedSourceRefs":["1:AAAA1111"]}}),
                1,
            )
            .expect("expanded row");
        let reference = &expanded["registry"]["rows"][0]["references"][0];
        let title = reference["title"].as_str().expect("reference title");
        let binding = reference["binding_status"]
            .as_str()
            .expect("binding status");
        let coverage = expanded["registry"]["rows"][0]["artifactCoverage"]
            .as_str()
            .expect("host coverage");
        host.readiness_requests.lock().unwrap().clear();

        let result = app
            .workbench_index(
                &json!({"registry":{"scope":"library","search":title,"bindingStatus":binding,"artifactCoverage":coverage,"projection":"matches","cursor":"","limit":25}}),
                1,
            )
            .expect("combined filters");
        assert_eq!(
            result["registry"]["matchedSourceRefs"],
            json!(["1:AAAA1111"])
        );
        assert!(result["registry"]["rows"].as_array().unwrap().is_empty());
        assert!(!host.readiness_requests.lock().unwrap().is_empty());
    }

    #[test]
    fn workbench_index_skips_readiness_for_an_empty_library() {
        let root = test_root("workbench-index-empty-readiness");
        let host = Arc::new(FakeHost::new());
        host.empty_items.store(true, Ordering::Relaxed);
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));

        let projection = app
            .workbench_index(&json!({"registry":{"scope":"library"}}), 1)
            .expect("workbench index");
        assert!(
            projection["registry"]["rows"]
                .as_array()
                .expect("rows")
                .is_empty()
        );
        assert!(
            host.readiness_requests
                .lock()
                .expect("readiness request log")
                .is_empty()
        );
    }

    #[test]
    fn validate_artifact_readiness_rejects_out_of_scope_or_duplicate_results() {
        let artifact = |paper_ref: &str, artifact_type: &str| {
            serde_json::from_value::<ReferenceHostArtifact>(json!({
                "paperRef": paper_ref,
                "artifactType": artifact_type,
                "payloadType": "application/json",
                "status": "available",
            }))
            .expect("artifact fixture")
        };
        let paper_refs = vec!["1:AAAA1111".to_owned()];
        assert!(
            validate_artifact_readiness(&[artifact("1:AAAA1111", "digest")], &paper_refs).is_ok()
        );
        assert!(
            validate_artifact_readiness(&[artifact("1:BBBB2222", "digest")], &paper_refs).is_err(),
            "an out-of-scope paper ref is not a valid readiness result",
        );
        assert!(
            validate_artifact_readiness(&[artifact("1:AAAA1111", "unknown")], &paper_refs).is_err(),
            "an unsupported artifact type is not a valid readiness result",
        );
        assert!(
            validate_artifact_readiness(
                &[
                    artifact("1:AAAA1111", "digest"),
                    artifact("1:AAAA1111", "digest")
                ],
                &paper_refs,
            )
            .is_err(),
            "a duplicate readiness result is not valid",
        );
    }

    #[test]
    fn workbench_review_projects_only_bounded_public_cache_diagnostics() {
        let root = test_root("workbench-review-cache-diagnostics");
        let mut stored_diagnostics = (0..284)
            .map(|index| json!(format!("legacy-cache-probe:{index}")))
            .collect::<Vec<_>>();
        stored_diagnostics.extend((0..260).map(|index| {
            if index == 1 {
                json!({
                    "code":"diagnostic:1",
                    "severity":"private",
                    "message":"x".repeat(4097),
                })
            } else {
                json!({
                    "code":format!("diagnostic:{index}"),
                    "severity":"warning",
                    "message":"cache diagnostic",
                })
            }
        }));
        let repository = Repository::open(
            &root,
            RepositoryIdentity {
                profile_id: "profile".into(),
                data_root_id: "data".into(),
            },
        )
        .expect("repository fixture");
        repository
            .upsert_cache_basis(&CacheBasisRecord {
                cache_key: "reference-sidecar:library".into(),
                cache_kind: "reference-sidecar".into(),
                status: "stale".into(),
                diagnostics_json: serde_json::to_string(&stored_diagnostics)
                    .expect("stored diagnostics"),
                ..CacheBasisRecord::default()
            })
            .expect("cache basis");
        repository.close().expect("close fixture repository");
        let app = application(
            &root,
            Arc::new(FakeHost::new()),
            Arc::new(AtomicBool::new(false)),
        );

        let projection = app
            .workbench_review(
                &json!({
                    "reviews":{
                        "status":"open",
                        "kind":"all",
                        "confidence":"all",
                        "search":"",
                        "limit":25,
                    },
                }),
                1,
            )
            .expect("review projection");
        let diagnostics = projection["registry"]["cacheStatus"]["diagnostics"]
            .as_array()
            .expect("public diagnostics");
        assert_eq!(diagnostics.len(), 256);
        assert_eq!(diagnostics[0]["code"], "diagnostic:0");
        assert_eq!(diagnostics[255]["code"], "diagnostic:255");
        assert!(diagnostics.iter().all(Value::is_object));
        assert!(diagnostics[1].get("severity").is_none());
        assert!(diagnostics[1].get("message").is_none());
    }

    #[test]
    fn workbench_review_sanitizes_persisted_canonical_rows_and_review_diagnostics() {
        let root = test_root("workbench-review-storage-projection");
        seed_canonical_review_fixture(&root);
        let mut repository = Repository::open(
            &root,
            RepositoryIdentity {
                profile_id: "profile".into(),
                data_root_id: "data".into(),
            },
        )
        .expect("repository fixture");
        let mut stored = canonical("f");
        stored.authors_json = json!(["Ada", 42, ""]).to_string();
        stored.identifiers_json = json!({
            "DOI":"10.1000/example",
            "invalid value":42,
            "9invalid-key":"private",
        })
        .to_string();
        repository
            .upsert_canonical_reference_record(&stored)
            .expect("stored canonical");
        repository
            .upsert_reference_revision_review_record(&ReferenceRevisionReviewRecord {
                review_id: "review:f".into(),
                source_ref: "1:AAAA1111".into(),
                canonical_reference_id: "f".into(),
                status: "open".into(),
                reason: "protected_canonical_changed".into(),
                payload_json: json!([
                    {"code":"revision_required","message":"storage-only"},
                    {"message":"missing-code"},
                ])
                .to_string(),
                created_at: "1".into(),
                updated_at: "1".into(),
            })
            .expect("stored review");
        repository.close().expect("close fixture repository");
        let app = application(
            &root,
            Arc::new(FakeHost::new()),
            Arc::new(AtomicBool::new(false)),
        );

        let projection = app
            .workbench_review(
                &json!({
                    "reviews":{
                        "status":"open",
                        "kind":"canonical_revision",
                        "confidence":"all",
                        "search":"",
                        "limit":10,
                    },
                }),
                1,
            )
            .expect("review projection");

        assert_eq!(
            projection["registry"]["canonicalRows"][0]["authors"],
            json!(["Ada"]),
        );
        assert_eq!(
            projection["registry"]["canonicalRows"][0]["identifiers"],
            json!({"DOI":"10.1000/example"}),
        );
        assert_eq!(
            projection["registry"]["cleanupProposals"][0]["diagnostics"],
            json!([{"code":"revision_required"}]),
        );
    }

    #[test]
    fn refresh_reads_two_artifacts_concurrently_and_preserves_source_order() {
        let root = test_root("refresh-read-concurrency");
        let host = Arc::new(FakeHost::new());
        host.synchronize_reads.store(true, Ordering::Relaxed);
        let app = application(&root, host.clone(), Arc::new(AtomicBool::new(false)));

        let refreshed = app.refresh_now().expect("reference refresh");
        assert_eq!(refreshed["status"], "promoted");
        assert_eq!(host.max_active_reads.load(Ordering::SeqCst), 2);
        assert_eq!(
            *host
                .completed_read_locators
                .lock()
                .expect("completed read locators"),
            vec!["reference:b", "reference:a"],
            "the gated second read should finish first",
        );

        let index = app
            .sidecar_index(&ReferenceIndexRequest {
                include_references: Some(true),
                ..ReferenceIndexRequest::default()
            })
            .expect("reference index");
        let rows = index["rows"].as_array().expect("reference rows");
        assert_eq!(rows[0]["paper_ref"], "1:AAAA1111");
        assert_eq!(rows[0]["references"][0]["title"], "External A");
        assert_eq!(rows[1]["paper_ref"], "1:BBBB2222");
        assert_eq!(rows[1]["references"][0]["title"], "External B");
    }

    #[derive(Default)]
    struct RecordingObservations {
        capture_thread: Mutex<Option<std::thread::ThreadId>>,
        scopes: Mutex<Vec<(std::thread::ThreadId, Option<Value>)>>,
    }

    impl ReferenceObservationPort for RecordingObservations {
        fn emit(&self, _observation: ReferenceObservation) {}

        fn capture_observation_context(&self) -> Option<ReferenceObservationContext> {
            *self.capture_thread.lock().expect("capture thread") =
                Some(std::thread::current().id());
            Some(ReferenceObservationContext::from_json(
                json!({"traceId":"1".repeat(32)}),
            ))
        }

        fn observation_scope(
            &self,
            context: Option<&ReferenceObservationContext>,
        ) -> Box<dyn ReferenceObservationScope> {
            self.scopes.lock().expect("observation scopes").push((
                std::thread::current().id(),
                context.map(|context| context.as_json().clone()),
            ));
            Box::new(NoopTestObservationScope)
        }
    }

    struct NoopTestObservationScope;

    impl ReferenceObservationScope for NoopTestObservationScope {}

    #[test]
    fn refresh_batch_attaches_concurrent_reads_to_the_captured_observation_context() {
        let root = test_root("refresh-read-observation-scope");
        let host = Arc::new(FakeHost::new());
        let observations = Arc::new(RecordingObservations::default());
        let app = application(&root, host, Arc::new(AtomicBool::new(false)))
            .with_observations(observations.clone());

        let refreshed = app.refresh_now().expect("reference refresh");
        assert_eq!(refreshed["status"], "promoted");

        let capture_thread = observations
            .capture_thread
            .lock()
            .expect("capture thread")
            .expect("context captured before spawning reads");
        let expected_trace_id = "1".repeat(32);
        let scopes = observations.scopes.lock().expect("observation scopes");
        assert_eq!(scopes.len(), 2, "one observation scope per concurrent read");
        assert!(
            scopes.iter().all(|(thread, token)| {
                *thread != capture_thread
                    && token.as_ref().and_then(|token| token["traceId"].as_str())
                        == Some(expected_trace_id.as_str())
            }),
            "each read thread installs the context captured on the refresh worker",
        );
    }

    #[test]
    fn pages_host_inputs_retries_worker_and_applies_proposal_batch_independently() {
        let root = test_root("jobs");
        let host = Arc::new(FakeHost::new());
        let fail = Arc::new(AtomicBool::new(true));
        let app = application(&root, host.clone(), fail.clone());

        host.fail_items.store(true, Ordering::Relaxed);
        assert_eq!(app.refresh_now(), Err("reverse_host_unavailable".into()),);
        assert_eq!(
            app.read_job(REFRESH_JOB_ID)
                .expect("receipt")
                .expect("refresh receipt")
                .status,
            "failed"
        );
        host.fail_items.store(false, Ordering::Relaxed);
        let refreshed = app.retry_refresh().expect("refresh retry");
        assert_eq!(refreshed["status"], "promoted");
        assert!(host.item_calls.load(Ordering::Relaxed) >= 2);
        let index = app
            .sidecar_index(&ReferenceIndexRequest {
                limit: Some(1),
                ..ReferenceIndexRequest::default()
            })
            .expect("index");
        assert_eq!(index["returned"], 1);
        assert_eq!(index["total"], 2);
        assert_eq!(index["has_more"], true);

        let failed = app.run_advanced_matching().expect("worker failure result");
        assert_eq!(failed["status"], "matcher_failed");
        assert_eq!(
            app.read_job(MATCHING_JOB_ID)
                .expect("receipt")
                .expect("matching receipt")
                .status,
            "failed"
        );
        fail.store(false, Ordering::Relaxed);
        let retried = app.retry_advanced_matching().expect("matching retry");
        assert_eq!(retried["status"], "promoted");
        let attention = app
            .attention_queue(&ReferenceAttentionRequest::default())
            .expect("attention");
        assert_eq!(attention["items"].as_array().expect("items").len(), 1);
        let proposal_id = attention["items"][0]["target"]
            .as_str()
            .expect("proposal id")
            .to_owned();
        let rejected_batch = app
            .apply_proposal_actions(
                &[
                    ReferenceReviewDecision {
                        proposal_id: proposal_id.clone(),
                        action: ReferenceReviewAction::Accept,
                        target_canonical_reference_id: String::new(),
                        target_library_id: 0,
                        target_item_key: String::new(),
                    },
                    ReferenceReviewDecision {
                        proposal_id: "missing".into(),
                        action: ReferenceReviewAction::Accept,
                        target_canonical_reference_id: String::new(),
                        target_library_id: 0,
                        target_item_key: String::new(),
                    },
                ],
                &|| Ok(()),
            )
            .expect("atomic batch result");
        assert_eq!(rejected_batch["ok"], false);
        assert_eq!(rejected_batch["applied_count"], 1);
        assert_eq!(rejected_batch["failed_count"], 1);
        let reopened_before_process_restart = app
            .apply_proposal_actions(
                &[ReferenceReviewDecision {
                    proposal_id: proposal_id.clone(),
                    action: ReferenceReviewAction::Reopen,
                    target_canonical_reference_id: String::new(),
                    target_library_id: 0,
                    target_item_key: String::new(),
                }],
                &|| Ok(()),
            )
            .expect("reopen accepted batch decision");
        assert_eq!(reopened_before_process_restart["status"], "open");
        drop(app);

        let reopened = application(&root, host, fail);
        assert_eq!(
            reopened
                .attention_queue(&ReferenceAttentionRequest::default())
                .expect("reopened attention")["items"]
                .as_array()
                .expect("items")
                .len(),
            1
        );
        let review_projection = reopened
            .workbench_review(
                &json!({
                    "reviews":{
                        "status":"open",
                        "kind":"all",
                        "confidence":"all",
                        "search":"",
                        "limit":25,
                    },
                }),
                1,
            )
            .expect("review projection");
        assert_eq!(
            review_projection["registry"]["matchProposals"]
                .as_array()
                .expect("match proposals")
                .len(),
            1
        );
        assert_eq!(
            review_projection["registry"]["matchProposals"][0]["proposal_id"],
            proposal_id
        );
        assert!(
            review_projection["registry"]["matchProposals"][0]
                .get("proposalId")
                .is_none()
        );
        assert_eq!(
            review_projection["reviews"]["summary"]["referenceMatchingCount"],
            1
        );
        let accept = ReferenceReviewDecision {
            proposal_id: proposal_id.clone(),
            action: ReferenceReviewAction::Accept,
            target_canonical_reference_id: String::new(),
            target_library_id: 0,
            target_item_key: String::new(),
        };
        let accepted = reopened
            .apply_proposal_actions(std::slice::from_ref(&accept), &|| Ok(()))
            .expect("accept proposal");
        assert_eq!(accepted["status"], "accepted");
        assert!(accepted.get("idempotent").is_none());
        let replayed_accept = reopened
            .apply_proposal_actions(std::slice::from_ref(&accept), &|| Ok(()))
            .expect("replay accept proposal");
        assert_eq!(replayed_accept["idempotent"], true);
        let reopened_result = reopened
            .apply_proposal_actions(
                &[ReferenceReviewDecision {
                    action: ReferenceReviewAction::Reopen,
                    ..accept.clone()
                }],
                &|| Ok(()),
            )
            .expect("reopen proposal");
        assert_eq!(reopened_result["status"], "open");
        let accepted_again = reopened
            .apply_proposal_actions(&[accept], &|| Ok(()))
            .expect("accept reopened proposal");
        assert_eq!(accepted_again["status"], "accepted");
        assert!(accepted_again.get("idempotent").is_none());
        let accepted_projection = reopened
            .workbench_review(
                &json!({
                    "reviews":{
                        "status":"accepted",
                        "kind":"all",
                        "confidence":"all",
                        "search":proposal_id,
                        "limit":1,
                    },
                }),
                1,
            )
            .expect("accepted review projection");
        assert_eq!(
            accepted_projection["registry"]["matchProposals"]
                .as_array()
                .expect("accepted proposals")
                .len(),
            1
        );
    }

    #[test]
    fn discards_prepared_refresh_after_host_read_failure_and_allows_same_process_retry() {
        let root = test_root("refresh-read-retry");
        let host = Arc::new(FakeHost::new());
        let fail = Arc::new(AtomicBool::new(false));
        let app = application(&root, host.clone(), fail);

        host.fail_reads.store(true, Ordering::Relaxed);
        let failed = app.refresh_now().expect("partial refresh result");
        assert_eq!(failed["ok"], false);
        assert_eq!(failed["status"], "reverse_host_response_body_truncated");
        assert_eq!(failed["retryable"], true);

        host.fail_reads.store(false, Ordering::Relaxed);
        let retried = app.retry_refresh().expect("same-process retry");
        assert_eq!(retried["status"], "promoted");
    }

    #[test]
    fn partitions_refresh_sources_by_stable_count_and_estimated_capacity() {
        let items = (0..101)
            .map(|index| FakeHost::item(&format!("1:{index:08}"), &format!("{index:08}"), "Paper"))
            .collect::<Vec<_>>();
        let artifacts = items
            .iter()
            .map(|item| ReferenceArtifactDescriptor {
                paper_ref: item.paper_ref.clone(),
                artifact_type: ReferenceArtifactType::References,
                payload_type: "application/json".into(),
                status: "available".into(),
                locator: format!("reference:{}", item.paper_ref),
                payload_hash: format!("sha256:{}", item.paper_ref),
                estimated_size: Some(1),
                note_key: None,
                note_title: None,
                missing_reason: None,
                diagnostics: Vec::new(),
                literature_quality: None,
            })
            .collect::<Vec<_>>();
        let count_batches = partition_refresh_batches(&items, &artifacts);
        assert_eq!(
            count_batches.iter().map(Vec::len).collect::<Vec<_>>(),
            vec![100, 1]
        );

        let large_items = items[..3].to_vec();
        let large_artifacts = large_items
            .iter()
            .map(|item| ReferenceArtifactDescriptor {
                paper_ref: item.paper_ref.clone(),
                artifact_type: ReferenceArtifactType::References,
                payload_type: "application/json".into(),
                status: "available".into(),
                locator: format!("reference:{}", item.paper_ref),
                payload_hash: format!("sha256:{}", item.paper_ref),
                estimated_size: Some(REFERENCE_REFRESH_ESTIMATED_BATCH_BYTES / 2 + 1),
                note_key: None,
                note_title: None,
                missing_reason: None,
                diagnostics: Vec::new(),
                literature_quality: None,
            })
            .collect::<Vec<_>>();
        assert_eq!(
            partition_refresh_batches(&large_items, &large_artifacts)
                .iter()
                .map(Vec::len)
                .collect::<Vec<_>>(),
            vec![1, 1, 1]
        );
    }

    #[test]
    fn retains_completed_batches_retries_only_stale_sources_and_sweeps_deletions() {
        let root = test_root("refresh-batch-convergence");
        let host = Arc::new(FakeHost::new());
        host.large_estimates.store(true, Ordering::Relaxed);
        *host.fail_locator.lock().expect("failed locator") = Some("reference:b".into());
        let app = application(&root, host.clone(), Arc::new(AtomicBool::new(false)));

        let partial = app.refresh_now().expect("partial refresh");
        assert_eq!(partial["ok"], false);
        assert_eq!(partial["processed_paper_refs"], json!(["1:AAAA1111"]));
        assert_eq!(partial["failed_paper_refs"], json!(["1:BBBB2222"]));
        let partial_index = app
            .sidecar_index(&ReferenceIndexRequest::default())
            .expect("partial index");
        assert_eq!(partial_index["total"], 2);
        assert_eq!(partial_index["rows"][0]["artifactCoverage"], "partial");
        assert_eq!(partial_index["rows"][1]["artifactCoverage"], "missing");
        assert_eq!(
            host.read_locators
                .lock()
                .expect("read locators")
                .iter()
                .filter(|locator| locator.as_str() == "reference:a")
                .count(),
            1
        );

        *host.fail_locator.lock().expect("failed locator") = None;
        let retried = app.retry_refresh().expect("retry convergence");
        assert_eq!(retried["ok"], true);
        assert_eq!(
            app.sidecar_index(&ReferenceIndexRequest::default())
                .expect("converged index")["total"],
            2
        );
        assert_eq!(
            host.read_locators
                .lock()
                .expect("read locators")
                .iter()
                .filter(|locator| locator.as_str() == "reference:a")
                .count(),
            1,
            "the converged source must not be read again",
        );

        host.include_second.store(false, Ordering::Relaxed);
        let swept = app.refresh_now().expect("deletion sweep");
        assert_eq!(swept["ok"], true);
        let index = app
            .sidecar_index(&ReferenceIndexRequest::default())
            .expect("swept index");
        assert_eq!(index["total"], 1);
        assert_eq!(index["rows"][0]["paper_ref"], "1:AAAA1111");
    }

    #[test]
    fn commits_canonical_batches_receipts_and_revision_review_atomically() {
        let root = test_root("canonical");
        let host = Arc::new(FakeHost::new());
        let fail = Arc::new(AtomicBool::new(false));
        seed_canonical_review_fixture(&root);
        let app = application(&root, host.clone(), fail.clone());
        let review_projection = app
            .workbench_review(
                &json!({
                    "reviews":{
                        "status":"open",
                        "kind":"canonical_revision",
                        "confidence":"all",
                        "search":"protected",
                        "limit":10,
                    },
                }),
                1,
            )
            .expect("canonical revision review projection");
        assert_eq!(
            review_projection["registry"]["cleanupProposals"]
                .as_array()
                .expect("cleanup proposals")
                .len(),
            1
        );
        assert!(
            review_projection["registry"]["matchProposals"]
                .as_array()
                .expect("match proposals")
                .is_empty()
        );
        assert_eq!(
            review_projection["registry"]["canonicalRows"][0]["effective_canonical_id"],
            "f"
        );

        let invalid = app
            .merge_canonical_batch(
                CanonicalMergeBatchRequest {
                    requests: vec![
                        CanonicalMergePair {
                            source_effective_canonical_id: "a".into(),
                            target_effective_canonical_id: "b".into(),
                        },
                        CanonicalMergePair {
                            source_effective_canonical_id: "c".into(),
                            target_effective_canonical_id: "missing".into(),
                        },
                    ],
                },
                &|| Ok(()),
            )
            .expect("invalid batch");
        assert_eq!(invalid["applied_count"], 0);
        let valid_request = CanonicalMergeBatchRequest {
            requests: vec![
                CanonicalMergePair {
                    source_effective_canonical_id: "a".into(),
                    target_effective_canonical_id: "b".into(),
                },
                CanonicalMergePair {
                    source_effective_canonical_id: "c".into(),
                    target_effective_canonical_id: "d".into(),
                },
            ],
        };
        let valid = app
            .merge_canonical_batch(valid_request.clone(), &|| Ok(()))
            .expect("valid batch");
        assert_eq!(valid["applied_count"], 2);

        let updated = app
            .mutate_canonicals(
                CanonicalReferenceMutation::UpdateMetadata {
                    canonical_reference_id: "e".into(),
                    title: Some("Updated E".into()),
                    normalized_title: None,
                    normalized_title_derived: false,
                    year: None,
                    authors: None,
                    identifiers: None,
                },
                &|| Ok(()),
            )
            .expect("metadata");
        assert_eq!(updated.status, CanonicalMutationStatus::Updated);
        let archived = app
            .mutate_canonicals(
                CanonicalReferenceMutation::Archive {
                    canonical_reference_id: "e".into(),
                },
                &|| Ok(()),
            )
            .expect("archive");
        assert_eq!(archived.status, CanonicalMutationStatus::Archived);
        let reviewed = app
            .apply_revision_review(
                CanonicalRevisionReviewRequest {
                    review_item_id: "review:f".into(),
                    action: CanonicalRevisionReviewAction::Accept,
                },
                &|| Ok(()),
            )
            .expect("revision review");
        assert_eq!(reviewed["status"], "approved");
        drop(app);

        let reopened = application(&root, host, fail);
        let replayed_batch = reopened
            .merge_canonical_batch(valid_request, &|| Ok(()))
            .expect("batch replay after reopen");
        assert_eq!(replayed_batch["idempotent"], true);
        let replayed = reopened
            .mutate_canonicals(
                CanonicalReferenceMutation::Archive {
                    canonical_reference_id: "e".into(),
                },
                &|| Ok(()),
            )
            .expect("archive replay");
        assert_eq!(replayed.status, CanonicalMutationStatus::Archived);
        assert!(replayed.idempotent);

        // Durable facts, not just statuses: the accepted merges materialized
        // their redirect targets, the metadata update and archive persisted on
        // canonical e, and the revision review approval is stored.
        let facts = Repository::open(
            &root,
            RepositoryIdentity {
                profile_id: "profile".into(),
                data_root_id: "data".into(),
            },
        )
        .expect("facts repository");
        let mut redirects = facts.list_reference_redirects().expect("redirect facts");
        redirects.sort_by(|left, right| {
            left.from_canonical_reference_id
                .cmp(&right.from_canonical_reference_id)
        });
        let pairs = redirects
            .iter()
            .map(|redirect| {
                format!(
                    "{}->{}",
                    redirect.from_canonical_reference_id, redirect.to_canonical_reference_id
                )
            })
            .collect::<Vec<_>>();
        assert!(
            pairs.contains(&"a->b".to_owned()),
            "merge a->b must leave a durable redirect, got {pairs:?}"
        );
        assert!(
            pairs.contains(&"c->d".to_owned()),
            "merge c->d must leave a durable redirect, got {pairs:?}"
        );

        let canonicals = facts.list_canonical_references().expect("canonical facts");
        let e = canonicals
            .iter()
            .find(|canonical| canonical.canonical_reference_id == "e")
            .expect("canonical e");
        assert_eq!(
            e.title, "Updated E",
            "metadata update must persist on reopen"
        );
        assert_eq!(e.status, "archived", "archive must persist on reopen");

        let reviews = facts
            .list_reference_revision_reviews()
            .expect("review facts");
        let f = reviews
            .iter()
            .find(|review| review.review_id == "review:f")
            .expect("review f");
        assert_eq!(
            f.status, "approved",
            "revision review approval must persist"
        );
    }

    #[test]
    fn update_metadata_trims_canonical_reference_id_like_archive() {
        let root = test_root("canonical-metadata-trim");
        let host = Arc::new(FakeHost::new());
        let fail = Arc::new(AtomicBool::new(false));
        seed_canonical_review_fixture(&root);
        let app = application(&root, host, fail);

        let updated = app
            .mutate_canonicals(
                CanonicalReferenceMutation::UpdateMetadata {
                    canonical_reference_id: "  e  ".into(),
                    title: Some("Trimmed E".into()),
                    normalized_title: None,
                    normalized_title_derived: false,
                    year: None,
                    authors: None,
                    identifiers: None,
                },
                &|| Ok(()),
            )
            .expect("padded metadata update");
        assert_eq!(updated.status, CanonicalMutationStatus::Updated);
        assert_eq!(updated.canonical_reference_id, "e");

        let replayed = app
            .mutate_canonicals(
                CanonicalReferenceMutation::UpdateMetadata {
                    canonical_reference_id: "e".into(),
                    title: Some("Trimmed E".into()),
                    normalized_title: None,
                    normalized_title_derived: false,
                    year: None,
                    authors: None,
                    identifiers: None,
                },
                &|| Ok(()),
            )
            .expect("trimmed replay");
        assert_eq!(replayed.status, CanonicalMutationStatus::Updated);
        assert!(replayed.idempotent);
    }

    fn seed_canonical_mutation_fixture(root: &Path) {
        let mut repository = Repository::open(
            root,
            RepositoryIdentity {
                profile_id: "profile".into(),
                data_root_id: "data".into(),
            },
        )
        .expect("repository fixture");
        repository
            .replace_reference_projection(&ReferenceProjectionReplacement {
                expected_reference_hash: None,
                reference_hash: format!("sha256:{}", "9".repeat(64)),
                input_hash: format!("sha256:{}", "8".repeat(64)),
                scope: ReferenceProjectionScope::Sources,
                raw_references: vec![RawReferenceRecord {
                    raw_reference_id: "raw:1".into(),
                    source_ref: "1:AAAA1111".into(),
                    canonical_reference_id: "raw-bound".into(),
                    status: "active".into(),
                    ..RawReferenceRecord::default()
                }],
                canonicals: vec![canonical("raw-bound"), canonical("zotero-bound")],
                bindings: vec![ReferenceBindingFactRecord {
                    binding_id: "binding:1".into(),
                    canonical_reference_id: "zotero-bound".into(),
                    library_id: 1,
                    item_key: "AAAA1111".into(),
                    status: "active".into(),
                    reviewer: "fixture".into(),
                    ..ReferenceBindingFactRecord::default()
                }],
                now: "1".into(),
                ..ReferenceProjectionReplacement::default()
            })
            .expect("mutation fixture projection");
    }

    #[test]
    fn canonical_mutations_report_blocked_bound_and_missing_outcomes() {
        let root = test_root("canonical-mutation-outcomes");
        seed_canonical_mutation_fixture(&root);
        let app = application(
            &root,
            Arc::new(FakeHost::new()),
            Arc::new(AtomicBool::new(false)),
        );

        let blocked = app
            .mutate_canonicals(
                CanonicalReferenceMutation::Archive {
                    canonical_reference_id: "raw-bound".into(),
                },
                &|| Ok(()),
            )
            .expect("blocked archive");
        assert_eq!(blocked.status, CanonicalMutationStatus::Blocked);
        assert!(
            blocked
                .blockers
                .iter()
                .any(|blocker| blocker == "raw_reference")
        );

        let bound = app
            .mutate_canonicals(
                CanonicalReferenceMutation::UpdateMetadata {
                    canonical_reference_id: "zotero-bound".into(),
                    title: Some("Retitled".into()),
                    normalized_title: None,
                    normalized_title_derived: false,
                    year: None,
                    authors: None,
                    identifiers: None,
                },
                &|| Ok(()),
            )
            .expect("bound metadata update");
        assert_eq!(bound.status, CanonicalMutationStatus::BoundToZotero);
        assert!(bound.blockers.iter().any(|blocker| blocker == "binding"));

        let missing_archive = app
            .mutate_canonicals(
                CanonicalReferenceMutation::Archive {
                    canonical_reference_id: "absent".into(),
                },
                &|| Ok(()),
            )
            .expect("missing archive");
        assert_eq!(
            missing_archive.status,
            CanonicalMutationStatus::MissingCanonical
        );
        let missing_update = app
            .mutate_canonicals(
                CanonicalReferenceMutation::UpdateMetadata {
                    canonical_reference_id: "absent".into(),
                    title: Some("Retitled".into()),
                    normalized_title: None,
                    normalized_title_derived: false,
                    year: None,
                    authors: None,
                    identifiers: None,
                },
                &|| Ok(()),
            )
            .expect("missing metadata update");
        assert_eq!(
            missing_update.status,
            CanonicalMutationStatus::MissingCanonical
        );
    }

    #[test]
    fn rejected_canonical_checkpoint_writes_nothing_and_can_succeed_after_reopen() {
        let root = test_root("canonical-checkpoint-reopen");
        let host = Arc::new(FakeHost::new());
        let fail = Arc::new(AtomicBool::new(false));
        seed_canonical_review_fixture(&root);
        let app = application(&root, host.clone(), fail.clone());
        let request = EffectiveCanonicalMergeRequest {
            source_effective_canonical_id: "a".into(),
            target_effective_canonical_id: "b".into(),
            confirm_retarget_group: true,
        };

        assert_eq!(
            app.merge_canonical(request.clone(), &|| Err("stopping".into())),
            Err("stopping".into()),
        );
        drop(app);

        let reopened = application(&root, host, fail);
        let merged = reopened
            .merge_canonical(request, &|| Ok(()))
            .expect("merge after rejected checkpoint and reopen");
        assert_eq!(merged["status"], "merged");
        assert!(merged.get("idempotent").is_none());
    }

    #[test]
    fn workbench_reference_proposals_project_closed_evidence() {
        let proposal = ReferenceMatchProposalRecord {
            proposal_id: "proposal:merge".into(),
            kind: "canonical_merge".into(),
            status: "open".into(),
            source_canonical_reference_id: "cref:source".into(),
            source_raw_reference_ids_json: "[]".into(),
            target_canonical_reference_id: "cref:target".into(),
            confidence: "high".into(),
            score: 0.95,
            reasons_json: "[]".into(),
            evidence_json: json!({
                "source":{
                    "canonical_reference_id":"cref:source",
                    "title":"Source",
                    "normalized_title":"source",
                    "year":"2024",
                    "selected_title_candidate":{"internal":true},
                    "raw_sample":"storage-only",
                },
                "target":{
                    "canonical_reference_id":"cref:target",
                    "title":"Target",
                    "normalized_title":"target",
                    "year":"2024",
                },
                "token_dice":0.95,
                "year_delta":0,
                "source_record":{"storage":"only"},
                "representative":{"storage":"only"},
            })
            .to_string(),
            diagnostics_json: json!([
                {"code":"review_required","message":"storage-only"},
                {"message":"missing-code"},
            ])
            .to_string(),
            updated_at: "fixed".into(),
            ..ReferenceMatchProposalRecord::default()
        };

        let projected = reference_match_proposal_wire(&proposal).expect("workbench proposal");
        assert_eq!(projected["evidence"]["source"]["title"], "Source");
        assert_eq!(projected["evidence"]["token_dice"], 0.95);
        assert!(projected["evidence"].get("source_record").is_none());
        assert!(
            projected["evidence"]["source"]
                .get("selected_title_candidate")
                .is_none()
        );
        assert_eq!(
            projected["diagnostics"],
            json!([{"code":"review_required"}])
        );
    }

    fn literature_score_v2() -> Value {
        json!({
            "schema": LITERATURE_SCORE_V2_ARTIFACT_SCHEMA,
            "rubric_id": "literature-score.interpretive_historical.v1",
            "literature_classification": {
                "disciplines": ["synthetic history"],
                "profile_id": "interpretive_historical",
                "confidence": "high",
                "reason": "Synthetic historical source interpretation.",
            },
            "overall_score": 50,
            "confidence": 0.8,
            "confidence_adjusted_score": 40,
            "dimensions": (0..6)
                .map(|index| {
                    json!({
                        "dimension_key": format!("dimension-{index}"),
                        "name": "Dimension",
                        "configured_weight": 1.0 / 6.0,
                        "effective_weight": 1.0 / 6.0,
                        "raw_score": 1,
                        "applicable_max_score": 2,
                        "score": 50,
                        "confidence": 0.8,
                        "summary": "Evidence summary",
                        "criteria": [{
                            "criterion_key": "criterion-1",
                            "name": "Criterion",
                            "status": "scored",
                            "score": 1,
                            "max_score": 2,
                            "reason": "Evidence is sufficient",
                            "evidence": [{
                                "line_start": 1,
                                "line_end": 2,
                                "quote": "A source quote"
                            }]
                        }]
                    })
                })
                .collect::<Vec<_>>(),
        })
    }

    fn literature_apply_request(score: Value) -> LiteratureDigestApplyRequest {
        LiteratureDigestApplyRequest {
            library_id: 1,
            item_key: "AAAA1111".into(),
            paper_ref: "1:AAAA1111".into(),
            item_type: "journalArticle".into(),
            title: "Source paper".into(),
            year: "2026".into(),
            date: "2026-01-01".into(),
            creators: vec!["Source Author".into()],
            tags: Vec::new(),
            collections: Vec::new(),
            doi: String::new(),
            arxiv: String::new(),
            isbn: String::new(),
            url: String::new(),
            citekey: String::new(),
            date_added: "2026-01-01".into(),
            digest: None,
            references: None,
            citation_analysis: None,
            literature_score: Some(score.as_object().cloned().expect("score object")),
            literature_matching_metadata: None,
            matched_references: None,
            source: None,
        }
    }

    #[test]
    fn literature_digest_apply_registers_the_score_payload_schema() {
        let root = test_root("literature-digest-score-schema");
        let host = Arc::new(FakeHost::new());
        let app = application(&root, Arc::clone(&host), Arc::new(AtomicBool::new(false)));
        let applied = app
            .apply_literature_digest(literature_apply_request(literature_score_v2()), &|| Ok(()))
            .expect("v2 score apply");
        assert_eq!(applied["status"], "sidecar_applied");
        let artifacts = app
            .repository
            .with_reader(|repository| repository.list_reference_artifacts(&["1:AAAA1111".into()]))
            .expect("registered artifacts");
        let score = artifacts
            .iter()
            .find(|artifact| artifact.artifact_type == "literature_score")
            .expect("score artifact");
        assert_eq!(score.status, "available");
        assert_eq!(score.payload_type, LITERATURE_SCORE_V2_ARTIFACT_SCHEMA);
    }
}
