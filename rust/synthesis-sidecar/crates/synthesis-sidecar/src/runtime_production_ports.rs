use crate::runtime_contract::NativeLaunchConfig;
use crate::runtime_host_collection::{
    HostItemCollectionPort, ReferenceHostItem, ReferenceHostItemsByRef, ReferenceHostItemsPage,
    TopicLibraryQueryAdapter,
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use synthesis_application::citation_graph::{
    CITATION_GRAPH_LAYOUT_EDGE_MAX, CITATION_GRAPH_LAYOUT_NODE_MAX, CitationBuildOutput,
    CitationGraphComputePort, CitationLayoutRequest, CitationMetricsOutput,
};
use synthesis_application::concept_kb::{ConceptIndexOutput, ConceptKbComputePort};
use synthesis_application::reference_matching::{
    ReferenceMatchConfidence, ReferenceMatchDisposition, ReferenceMatchKind, ReferenceMatchPass,
    ReferenceMatcherInput, ReferenceMatcherOutcome, ReferenceMatcherPort,
};
use synthesis_application::related_items::{
    RelatedItemsApplication, RelatedItemsHostEffect, RelatedItemsHostEffectPort,
    RelatedItemsHostReceipt,
};
use synthesis_application::tag_audit::{
    TagAuditApplication, TagAuditFreshState, TagAuditFreshStatePort, TagAuditItemRef,
    TagAuditRuntimePort,
};
use synthesis_application::tag_vocabulary::{
    TagHostEffectPort, TagHostEffectReceipt, TagIndexOutput, TagLegacyBindingResolution,
    TagLegacyBindingResolverPort, TagParentBinding, TagValidationWarning, TagVocabularyComputePort,
};
use synthesis_application::topic_digest::{
    RepresentativeImageHostResult, RepresentativeImageReadFailure, RepresentativeImageReadPort,
    TopicDigestArtifactReadPort, TopicDigestArtifactReadResult, TopicPaperDigestApplication,
};
use synthesis_application::topic_graph::{
    TopicGraphComputePort, TopicGraphIndexOutput, TopicGraphMaterializedTopic,
};
use synthesis_application::webdav_sync::{
    WebDavHostDescription, WebDavHostPort, WebDavReadResult, WebDavWriteResult,
};
use synthesis_application::{
    CanonicalStorePort, CitationGraphApplication, ConceptKbApplication,
    DebugMaintenanceApplication, DurableBundleApplication, HostEffectDiagnostic,
    ReferenceApplication, ReferenceMatchingApplication, ReferenceRefreshApplication,
    RepositoryPort, TagVocabularyApplication, TopicApplication, TopicGraphApplication,
    TopicLibraryQueryPort, WebDavSyncApplication, WorkbenchApplication,
};
use synthesis_canonical_store::{CanonicalStore, canonical_json_hash};
use synthesis_protocol::utc_now_iso8601;
use synthesis_reference_matcher::{
    BINDING_ALGORITHM_VERSION, CONTRACT_VERSION as REFERENCE_MATCHER_CONTRACT_VERSION,
    DEDUPE_ALGORITHM_VERSION,
};
use synthesis_repository::{
    CanonicalReferenceRecord, CitationComplexMetricsRecord, CitationEdgeRecord,
    CitationGraphApplicationStateRecord, CitationGraphReplacement, CitationIncomingGroupRecord,
    CitationLayoutRecord, CitationLightMetricsRecord, CitationNodeRecord,
    CitationSourceOwnershipRecord, ConceptAliasRecord, ConceptRecord, ConceptSenseRecord,
    RawReferenceRecord, TagEffectRecord, TagProtocolRecord, TagValidationWarningRecord,
    TagVocabularyEntryRecord, TagVocabularyReplacement, TopicGraphReplacement,
};

use crate::runtime_canonical_autosync::{
    CANONICAL_AUTOSYNC_DEBOUNCE, CanonicalAutosyncCoordinator,
};
use crate::runtime_diagnostics::{
    NativeDiagnosticEvent, ObservationContextGuard, TraceContext, child_observation_context,
    emit_debug,
};
use crate::runtime_reverse_host::call_reverse_host;
use crate::runtime_test_checkpoint::{REFERENCE_AFTER_FIRST_PAGE, hold_once};
use crate::runtime_webdav_runtime::{FileWebDavStateStore, InterruptibleWebDavRetryScheduler};
use crate::runtime_worker_pool::NativeComputePool;
use synthesis_application::reference::{
    ReferenceHostArtifactRead, ReferenceHostArtifactReadiness, ReferenceHostArtifactsPage,
    ReferenceHostPort, ReferenceObservation, ReferenceObservationContext, ReferenceObservationPort,
    ReferenceObservationScope,
};

pub(crate) struct ProductionApplications {
    pub(crate) activity: Arc<crate::runtime_reset::RuntimeActivity>,
    pub(crate) reset: crate::runtime_reset::RuntimeReset,
    pub(crate) repository: Arc<RepositoryPort>,
    pub(crate) canonical: Arc<CanonicalStorePort>,
    pub(crate) workbench: WorkbenchApplication,
    pub(crate) topics: TopicApplication,
    pub(crate) topic_digests: TopicPaperDigestApplication,
    pub(crate) evidence: synthesis_application::evidence_search::EvidenceSearchApplication,
    pub(crate) retrieval: Arc<synthesis_application::retrieval::RetrievalApplication>,
    pub(crate) citations: CitationGraphApplication,
    pub(crate) related_items: RelatedItemsApplication,
    pub(crate) references: ReferenceApplication,
    pub(crate) library_snapshot: synthesis_application::LibrarySnapshotIndexApplication,
    pub(crate) tags: TagVocabularyApplication,
    pub(crate) tag_audits: TagAuditApplication,
    pub(crate) concepts: Arc<ConceptKbApplication>,
    pub(crate) topic_graph: Arc<TopicGraphApplication>,
    pub(crate) debug: DebugMaintenanceApplication,
    pub(crate) webdav: Arc<WebDavSyncApplication>,
    pub(crate) canonical_autosync: CanonicalAutosyncCoordinator,
    pub(crate) host_items: Arc<dyn HostItemCollectionPort>,
    pub(crate) topic_library: Arc<dyn TopicLibraryQueryPort>,
    config: Option<Arc<NativeLaunchConfig>>,
    service_instance_id: String,
}

impl ProductionApplications {
    pub(crate) fn library_id(&self) -> i64 {
        self.config
            .as_deref()
            .map(|config| config.library_id)
            .unwrap_or_default()
    }

    pub(crate) fn test_checkpoint_root(&self) -> Option<std::path::PathBuf> {
        self.config
            .as_deref()
            .filter(|config| config.diagnostics_enabled)
            .map(|config| {
                config
                    .test_checkpoint_root
                    .clone()
                    .unwrap_or_else(|| config.profile_runtime_root.join("test-checkpoints"))
            })
    }

    pub(crate) fn call_host(&self, capability: &str, payload: Value) -> Result<Value, String> {
        let config = self
            .config
            .as_deref()
            .ok_or_else(|| "reverse_host_unavailable".to_owned())?;
        call_reverse_host(config, &self.service_instance_id, capability, payload)
    }

    pub(crate) fn consume_related_items_sync_echo(
        &self,
        library_id: i64,
        item_key: &str,
        related_item_key: Option<&str>,
    ) -> Result<Value, String> {
        let consumed = self
            .repository
            .owner()
            .lock()
            .map_err(|_| "repository_unavailable".to_owned())?
            .consume_related_items_sync_echo(
                library_id,
                item_key,
                related_item_key,
                &utc_now_iso8601(),
            )?;
        Ok(json!({"consumed":consumed}))
    }
}

pub(crate) fn build_production_applications(
    repository: Arc<RepositoryPort>,
    canonical: Arc<Mutex<CanonicalStore>>,
    compute: Arc<NativeComputePool>,
    config: Option<Arc<NativeLaunchConfig>>,
    service_instance_id: String,
    webdav_state_path: PathBuf,
) -> Result<ProductionApplications, String> {
    let canonical = Arc::new(CanonicalStorePort::new(canonical));
    let workbench = WorkbenchApplication::new(repository.clone());
    let host = Arc::new(ReverseHostApplicationPort {
        config: config.clone(),
        service_instance_id: service_instance_id.clone(),
    });
    let host_items: Arc<dyn HostItemCollectionPort> = host.clone();
    let topic_library: Arc<dyn TopicLibraryQueryPort> =
        Arc::new(TopicLibraryQueryAdapter::new(host_items.clone()));
    let topic_graph = Arc::new(TopicGraphApplication::new(
        repository.clone(),
        Arc::new(NativeTopicGraphComputePort {
            compute: Arc::clone(&compute),
        }),
    ));
    let materialized_topics =
        repository
            .owner()
            .lock()
            .ok()
            .and_then(|repository| {
                let mut offset = 0;
                let mut topics = Vec::new();
                loop {
                    let (records, total) = repository
                        .list_topic_application_records(offset, 250)
                        .ok()?;
                    let returned = records.len();
                    topics.extend(records.into_iter().map(|(state, _)| {
                        TopicGraphMaterializedTopic {
                            topic_id: state.topic_id,
                            title: state.title,
                            definition: state.definition,
                            current_artifact_path: format!(
                                "topics/{}/current/artifact.json",
                                state.path_id
                            ),
                            paper_count: state.paper_count,
                            synthesized_at: state.updated_at,
                        }
                    }));
                    offset += returned;
                    if returned == 0 || offset >= total {
                        break;
                    }
                }
                Some(topics)
            })
            .unwrap_or_default();
    if !materialized_topics.is_empty() {
        let _ = topic_graph.reconcile_materialized_topics(&materialized_topics);
    }
    let concepts = Arc::new(ConceptKbApplication::new(
        repository.clone(),
        Arc::new(NativeConceptKbComputePort {
            compute: Arc::clone(&compute),
        }),
    ));
    let topics = TopicApplication::new(
        repository.clone(),
        canonical.clone(),
        Arc::new(NativeStructuredArtifactPort {
            compute: Arc::clone(&compute),
        }),
    )
    .with_topic_graph(Arc::clone(&topic_graph))
    .with_concept_kb(Arc::clone(&concepts));
    let topic_digests = TopicPaperDigestApplication::new(host.clone(), host.clone());
    let retrieval = Arc::new(synthesis_application::retrieval::RetrievalApplication::new(
        repository.clone(),
        host.clone(),
        host.clone(),
        canonical.clone(),
    ));
    let topics = topics.with_retrieval(Arc::clone(&retrieval));
    let evidence =
        synthesis_application::evidence_search::EvidenceSearchApplication::new(host.clone())
            .with_retrieval(Arc::clone(&retrieval));
    let citations = CitationGraphApplication::new(
        repository.clone(),
        Arc::new(NativeCitationGraphComputePort {
            compute: Arc::clone(&compute),
        }),
    );
    let related_items = RelatedItemsApplication::new(
        repository.clone(),
        host.clone(),
        config.as_deref().map_or(0, |config| config.library_id),
    );
    let reference_refresh = ReferenceRefreshApplication::new(repository.clone());
    let reference_matching = ReferenceMatchingApplication::new(
        repository.clone(),
        Arc::new(NativeReferenceMatcherPort {
            compute: Arc::clone(&compute),
        }),
    );
    let mut references = ReferenceApplication::new(
        repository.clone(),
        reference_refresh,
        reference_matching,
        host.clone(),
    )
    .with_observations(Arc::new(NativeReferenceObservationPort));
    if let Some(config) = config
        .as_deref()
        .filter(|config| config.diagnostics_enabled)
    {
        let checkpoint_root = config
            .test_checkpoint_root
            .clone()
            .unwrap_or_else(|| config.profile_runtime_root.join("test-checkpoints"));
        references = references.with_paging_checkpoint(Arc::new(move || {
            hold_once(&checkpoint_root, REFERENCE_AFTER_FIRST_PAGE);
        }));
    }
    let tags = TagVocabularyApplication::new(
        repository.clone(),
        Arc::new(NativeTagVocabularyComputePort {
            compute: Arc::clone(&compute),
        }),
        host.clone(),
        host.clone(),
    )
    .with_library_id(config.as_deref().map_or(0, |config| config.library_id));
    let _ = tags.repair_case_collisions();
    let _ = tags.ensure_staged_bindings_migrated();
    let tag_audits = TagAuditApplication::new(
        repository.clone(),
        host.clone(),
        Arc::new(NativeTagAuditRuntimePort {
            service_instance_id: service_instance_id.clone(),
            sequence: AtomicU64::new(0),
        }),
    );
    let debug = DebugMaintenanceApplication::new(repository.clone(), canonical.clone());
    let durable = DurableBundleApplication::acquire(repository.clone(), canonical.clone())?;
    let webdav = Arc::new(WebDavSyncApplication::new(
        host.clone(),
        Arc::new(FileWebDavStateStore::new(webdav_state_path)),
        Arc::new(InterruptibleWebDavRetryScheduler::default()),
        Arc::new(durable),
        Arc::new(utc_now_iso8601),
    ));
    let activity = Arc::new(crate::runtime_reset::RuntimeActivity::default());
    let canonical_autosync = CanonicalAutosyncCoordinator::with_activity(
        webdav.clone(),
        CANONICAL_AUTOSYNC_DEBOUNCE,
        activity.clone(),
    )?;
    Ok(ProductionApplications {
        library_snapshot: synthesis_application::LibrarySnapshotIndexApplication::new(
            repository.clone(),
        ),
        reset: crate::runtime_reset::RuntimeReset::new(
            repository.clone(),
            canonical.owner(),
            config.clone(),
            activity.clone(),
        ),
        activity,
        repository,
        canonical,
        workbench,
        topics,
        topic_digests,
        evidence,
        retrieval,
        citations,
        related_items,
        references,
        tags,
        tag_audits,
        concepts,
        topic_graph,
        debug,
        webdav,
        canonical_autosync,
        host_items,
        topic_library,
        config,
        service_instance_id,
    })
}

struct NativeTagAuditRuntimePort {
    service_instance_id: String,
    sequence: AtomicU64,
}

impl TagAuditRuntimePort for NativeTagAuditRuntimePort {
    fn now(&self) -> String {
        utc_now_iso8601()
    }

    fn opaque_id(&self, kind: &str) -> String {
        let sequence = self.sequence.fetch_add(1, Ordering::Relaxed);
        canonical_json_hash(&json!({
            "kind": kind,
            "serviceInstanceId": self.service_instance_id,
            "sequence": sequence,
            "at": utc_now_iso8601(),
        }))
        .unwrap_or_else(|_| format!("{kind}-{sequence}"))
    }
}

struct NativeCitationGraphComputePort {
    compute: Arc<NativeComputePool>,
}

const CITATION_GRAPH_COMPUTE_TITLE_MAX_CHARS: usize = 500;
const CITATION_GRAPH_COMPUTE_TEXT_MAX_UTF16: usize = 4_096;

fn citation_node_kind(record: &CitationNodeRecord) -> &'static str {
    serde_json::from_str::<Value>(&record.summary_json)
        .ok()
        .and_then(|summary| summary["kind"].as_str().map(str::to_owned))
        .filter(|kind| {
            matches!(
                kind.as_str(),
                "library_paper" | "external_reference" | "unresolved_reference"
            )
        })
        .map(|kind| match kind.as_str() {
            "external_reference" => "external_reference",
            "unresolved_reference" => "unresolved_reference",
            _ => "library_paper",
        })
        .unwrap_or(if record.has_zotero_binding {
            "library_paper"
        } else {
            "external_reference"
        })
}

fn citation_paper_parts(node_id: &str) -> (Option<u64>, Option<String>) {
    node_id
        .split_once(':')
        .and_then(|(library_id, item_key)| {
            Some((
                library_id.parse::<u64>().ok()?,
                (!item_key.is_empty()).then(|| item_key.to_owned())?,
            ))
        })
        .map(|(library_id, item_key)| (Some(library_id), Some(item_key)))
        .unwrap_or((None, None))
}

fn citation_initial_coordinate(node_id: &str, axis: &str) -> Result<f64, String> {
    let hash = canonical_json_hash(&serde_json::json!({"nodeId":node_id,"axis":axis}))?;
    let value = u32::from_str_radix(hash.get(7..15).unwrap_or_default(), 16)
        .map_err(|_| "worker_result_invalid".to_owned())?;
    Ok((f64::from(value) / f64::from(u32::MAX) - 0.5) * 100.0)
}

fn bounded_citation_compute_text(
    value: &str,
    max_chars: usize,
    max_utf16_units: usize,
) -> Option<String> {
    let normalized = value.trim();
    if normalized.is_empty() {
        return None;
    }
    let mut chars = 0;
    let mut utf16_units = 0;
    Some(
        normalized
            .chars()
            .take_while(|character| {
                if chars >= max_chars {
                    return false;
                }
                let next = utf16_units + character.len_utf16();
                if next > max_utf16_units {
                    return false;
                }
                chars += 1;
                utf16_units = next;
                true
            })
            .collect(),
    )
}

fn citation_compute_node_identity(record: &CitationNodeRecord) -> Map<String, Value> {
    Map::from_iter([
        (
            "nodeId".into(),
            Value::String(record.literature_item_id.clone()),
        ),
        (
            "kind".into(),
            Value::String(citation_node_kind(record).into()),
        ),
    ])
}

fn citation_compute_node(record: &CitationNodeRecord) -> Map<String, Value> {
    let mut node = citation_compute_node_identity(record);
    if let Some(title) = bounded_citation_compute_text(
        &record.title,
        CITATION_GRAPH_COMPUTE_TITLE_MAX_CHARS,
        CITATION_GRAPH_COMPUTE_TEXT_MAX_UTF16,
    ) {
        node.insert("title".into(), Value::String(title));
    }
    if let Some(year) = bounded_citation_compute_text(
        &record.year,
        usize::MAX,
        CITATION_GRAPH_COMPUTE_TEXT_MAX_UTF16,
    ) {
        node.insert("year".into(), Value::String(year));
    }
    node
}

impl CitationGraphComputePort for NativeCitationGraphComputePort {
    fn build(
        &self,
        input: &Value,
        _canceled: &Arc<AtomicBool>,
    ) -> Result<CitationBuildOutput, String> {
        let result = self.compute.run_direct(
            crate::runtime_worker_pool::WorkerOperation::CitationGraphBuild,
            input.clone(),
        )?;
        let graph_hash = canonical_json_hash(&result)?;
        let updated_at = utc_now_iso8601();
        let metadata = input["references"]
            .as_array()
            .ok_or_else(|| "worker_result_invalid".to_owned())?
            .iter()
            .filter_map(|row| {
                Some((
                    row["edgeId"].as_str()?.to_owned(),
                    (
                        row["targetId"].as_str().unwrap_or_default().to_owned(),
                        serde_json::to_string(&row["roles"]).ok()?,
                    ),
                ))
            })
            .collect::<std::collections::HashMap<_, _>>();
        let nodes = result["nodes"]
            .as_array()
            .ok_or_else(|| "worker_result_invalid".to_owned())?
            .iter()
            .map(|row| {
                let kind = row["kind"]
                    .as_str()
                    .ok_or_else(|| "worker_result_invalid".to_owned())?;
                Ok(CitationNodeRecord {
                    literature_item_id: row["nodeId"]
                        .as_str()
                        .ok_or_else(|| "worker_result_invalid".to_owned())?
                        .to_owned(),
                    node_status: "active".into(),
                    has_zotero_binding: kind == "library_paper",
                    title: row["title"].as_str().unwrap_or_default().to_owned(),
                    year: row["year"].as_str().unwrap_or_default().to_owned(),
                    authors_json: serde_json::to_string(
                        row["authors"].as_array().unwrap_or(&Vec::new()),
                    )
                    .map_err(|_| "worker_result_invalid".to_owned())?,
                    summary_json: serde_json::to_string(&serde_json::json!({
                        "kind":kind,
                        "aliases":row["aliases"],
                        "cache_owner":"citation_graph_application",
                    }))
                    .map_err(|_| "worker_result_invalid".to_owned())?,
                    updated_at: updated_at.clone(),
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        let edges = result["resolvedEdges"]
            .as_array()
            .ok_or_else(|| "worker_result_invalid".to_owned())?
            .iter()
            .map(|row| {
                let edge_id = row["edgeId"]
                    .as_str()
                    .ok_or_else(|| "worker_result_invalid".to_owned())?;
                let edge_metadata = metadata.get(edge_id);
                Ok(CitationEdgeRecord {
                    edge_id: edge_id.to_owned(),
                    source_literature_item_id: row["sourceId"]
                        .as_str()
                        .ok_or_else(|| "worker_result_invalid".to_owned())?
                        .to_owned(),
                    target_literature_item_id: row["targetId"]
                        .as_str()
                        .ok_or_else(|| "worker_result_invalid".to_owned())?
                        .to_owned(),
                    reference_instance_id: row["referenceId"]
                        .as_str()
                        .ok_or_else(|| "worker_result_invalid".to_owned())?
                        .to_owned(),
                    resolution_id: edge_metadata
                        .map(|metadata| metadata.0.clone())
                        .unwrap_or_default(),
                    edge_status: row["status"]
                        .as_str()
                        .ok_or_else(|| "worker_result_invalid".to_owned())?
                        .to_owned(),
                    roles_json: edge_metadata
                        .map(|metadata| metadata.1.clone())
                        .unwrap_or_else(|| "[]".into()),
                    weight: row["weight"]
                        .as_f64()
                        .ok_or_else(|| "worker_result_invalid".to_owned())?,
                    created_at: updated_at.clone(),
                    updated_at: updated_at.clone(),
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        let project_ownership = |row: &Value| -> Result<CitationSourceOwnershipRecord, String> {
            Ok(CitationSourceOwnershipRecord {
                source_literature_item_id: row["sourceId"]
                    .as_str()
                    .ok_or_else(|| "worker_result_invalid".to_owned())?
                    .to_owned(),
                edge_id: row["edgeId"]
                    .as_str()
                    .ok_or_else(|| "worker_result_invalid".to_owned())?
                    .to_owned(),
                reference_instance_id: row["referenceId"]
                    .as_str()
                    .ok_or_else(|| "worker_result_invalid".to_owned())?
                    .to_owned(),
                target_literature_item_id: row["targetId"]
                    .as_str()
                    .ok_or_else(|| "worker_result_invalid".to_owned())?
                    .to_owned(),
                edge_status: row["status"]
                    .as_str()
                    .ok_or_else(|| "worker_result_invalid".to_owned())?
                    .to_owned(),
                updated_at: updated_at.clone(),
            })
        };
        let ownership = result["sourceOwnership"]
            .as_array()
            .ok_or_else(|| "worker_result_invalid".to_owned())?
            .iter()
            .map(project_ownership)
            .collect::<Result<Vec<_>, _>>()?;
        let incoming_groups = result["incomingGroups"]
            .as_array()
            .ok_or_else(|| "worker_result_invalid".to_owned())?
            .iter()
            .map(|row| {
                let ownership = project_ownership(row)?;
                Ok(CitationIncomingGroupRecord {
                    target_literature_item_id: ownership.target_literature_item_id,
                    source_literature_item_id: ownership.source_literature_item_id,
                    edge_id: ownership.edge_id,
                    reference_instance_id: ownership.reference_instance_id,
                    edge_status: ownership.edge_status,
                    updated_at: ownership.updated_at,
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        let source_structure_version = updated_at.parse::<i64>().unwrap_or_default();
        let light_metrics = result["lightMetrics"]
            .as_array()
            .ok_or_else(|| "worker_result_invalid".to_owned())?
            .iter()
            .map(|row| {
                let integer = |field: &str| {
                    row[field]
                        .as_i64()
                        .ok_or_else(|| "worker_result_invalid".to_owned())
                };
                Ok(CitationLightMetricsRecord {
                    literature_item_id: row["nodeId"]
                        .as_str()
                        .ok_or_else(|| "worker_result_invalid".to_owned())?
                        .to_owned(),
                    outgoing_count: integer("outgoingCount")?,
                    incoming_count: integer("incomingCount")?,
                    matched_outgoing_count: integer("matchedOutgoingCount")?,
                    unresolved_outgoing_count: integer("unresolvedOutgoingCount")?,
                    ambiguous_outgoing_count: integer("ambiguousOutgoingCount")?,
                    local_degree: integer("localDegree")?,
                    source_structure_version,
                    updated_at: updated_at.clone(),
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        let replacement = CitationGraphReplacement {
            state: CitationGraphApplicationStateRecord {
                graph_hash: graph_hash.clone(),
                input_hash: canonical_json_hash(input)?,
                metrics_hash: None,
                node_count: result["nodes"].as_array().map_or(0, |rows| rows.len()) as i64,
                edge_count: result["resolvedEdges"]
                    .as_array()
                    .map_or(0, |rows| rows.len()) as i64,
                updated_at,
            },
            nodes,
            edges,
            ownership,
            incoming_groups,
            light_metrics,
            complex_metrics: Vec::new(),
        };
        Ok(CitationBuildOutput {
            graph_hash,
            replacement,
        })
    }

    fn metrics(
        &self,
        graph_hash: &str,
        nodes: &[synthesis_repository::CitationNodeRecord],
        edges: &[synthesis_repository::CitationEdgeRecord],
        _canceled: &Arc<AtomicBool>,
    ) -> Result<CitationMetricsOutput, String> {
        let request = serde_json::json!({
            "graphHash":graph_hash,
            "nodes":nodes.iter().map(|node| {
                let (library_id,item_key) = citation_paper_parts(&node.literature_item_id);
                let mut projected = citation_compute_node(node);
                if let Some(library_id) = library_id {
                    projected.insert("libraryId".into(), Value::from(library_id));
                }
                if let Some(item_key) = item_key {
                    projected.insert("itemKey".into(), Value::String(item_key));
                }
                Value::Object(projected)
            }).collect::<Vec<_>>(),
            "edges":edges.iter().map(|edge| serde_json::json!({
                "edgeId":edge.edge_id,
                "source":edge.source_literature_item_id,
                "target":edge.target_literature_item_id,
                "mentionCount":1,
            })).collect::<Vec<_>>(),
        });
        let result = self.compute.run_direct(
            crate::runtime_worker_pool::WorkerOperation::CitationGraphMetrics,
            request,
        )?;
        let metrics_hash = canonical_json_hash(&result)?;
        let updated_at = utc_now_iso8601();
        let records = result
            .get("libraryNodeMetrics")
            .and_then(Value::as_array)
            .ok_or_else(|| "worker_result_invalid".to_owned())?
            .iter()
            .map(|row| {
                let integer = |field: &str| {
                    row[field]
                        .as_f64()
                        .filter(|value| value.is_finite())
                        .map(|value| value.round() as i64)
                        .ok_or_else(|| "worker_result_invalid".to_owned())
                };
                let number = |field: &str| {
                    row[field]
                        .as_f64()
                        .filter(|value| value.is_finite())
                        .ok_or_else(|| "worker_result_invalid".to_owned())
                };
                Ok(CitationComplexMetricsRecord {
                    literature_item_id: row["nodeId"].as_str().unwrap_or_default().to_owned(),
                    node_id: row["nodeId"].as_str().unwrap_or_default().to_owned(),
                    paper_ref: row["paperRef"].as_str().unwrap_or_default().to_owned(),
                    item_key: row["itemKey"].as_str().unwrap_or_default().to_owned(),
                    title: row["title"].as_str().unwrap_or_default().to_owned(),
                    year: row["year"].as_str().unwrap_or_default().to_owned(),
                    internal_in_degree: integer("internalInDegree")?,
                    internal_out_degree: integer("internalOutDegree")?,
                    external_reference_count: integer("externalReferenceCount")?,
                    unresolved_reference_count: integer("unresolvedReferenceCount")?,
                    internal_pagerank: number("internalPagerank")?,
                    component_id: row["componentId"].as_str().unwrap_or_default().to_owned(),
                    component_size: integer("componentSize")?,
                    is_isolated: row["isIsolated"].as_bool().unwrap_or(false),
                    age_norm: number("ageNorm")?,
                    recency_norm: number("recencyNorm")?,
                    in_degree_norm: number("inDegreeNorm")?,
                    out_degree_norm: number("outDegreeNorm")?,
                    pagerank_norm: number("pagerankNorm")?,
                    foundation_score: number("foundationScore")?,
                    frontier_score: number("frontierScore")?,
                    synthesis_role_hints_json: serde_json::to_string(&row["synthesisRoleHints"])
                        .map_err(|_| "worker_result_invalid".to_owned())?,
                    source_structure_version: updated_at.parse().unwrap_or_default(),
                    source_graph_hash: graph_hash.to_owned(),
                    metrics_hash: metrics_hash.clone(),
                    status: "ready".into(),
                    updated_at: updated_at.clone(),
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        Ok(CitationMetricsOutput {
            metrics_hash,
            records,
        })
    }

    fn layout(
        &self,
        request: &CitationLayoutRequest,
        nodes: &[synthesis_repository::CitationNodeRecord],
        edges: &[synthesis_repository::CitationEdgeRecord],
        _canceled: &Arc<AtomicBool>,
    ) -> Result<CitationLayoutRecord, String> {
        let diagnostic = |stage: &'static str, status: &'static str| {
            NativeDiagnosticEvent::new("operation", stage, status)
                .capability("client.recomputeCitationGraphLayout")
                .algorithm(request.preset.clone())
                .graph_hash(request.expected_graph_hash.clone())
                .node_count(nodes.len())
                .edge_count(edges.len())
                .node_limit(CITATION_GRAPH_LAYOUT_NODE_MAX)
                .edge_limit(CITATION_GRAPH_LAYOUT_EDGE_MAX)
        };
        emit_debug(|| diagnostic("layout-worker-started", "started"));
        let started_at = Instant::now();
        let fields =
            &crate::runtime_worker::compute_schema()["$defs"]["LayoutRequestNode"]["properties"];
        let text_limit = |field: &str| {
            fields[field]["maxLength"]
                .as_u64()
                .expect("layout node text capacity") as usize
        };
        let title_limit = CITATION_GRAPH_COMPUTE_TITLE_MAX_CHARS.min(text_limit("title"));
        let year_limit = text_limit("year");
        let worker_request = serde_json::json!({
            "graphHash":request.expected_graph_hash,
            "algorithm":request.preset,
            "nodes":nodes.iter().map(|node| {
                let mut projected = citation_compute_node_identity(node);
                for (field, text, limit) in [
                    ("title", node.title.as_str(), title_limit),
                    ("year", node.year.as_str(), year_limit),
                ] {
                    let single_line = text.replace(char::is_control, " ");
                    if let Some(text) = bounded_citation_compute_text(
                        &single_line,
                        limit,
                        CITATION_GRAPH_COMPUTE_TEXT_MAX_UTF16,
                    ) {
                        projected.insert(field.into(), Value::String(text.trim_end().to_owned()));
                    }
                }
                projected.insert(
                    "initialX".into(),
                    Value::from(citation_initial_coordinate(&node.literature_item_id,"x")?),
                );
                projected.insert(
                    "initialY".into(),
                    Value::from(citation_initial_coordinate(&node.literature_item_id,"y")?),
                );
                Ok(Value::Object(projected))
            }).collect::<Result<Vec<Value>,String>>()?,
            "edges":edges.iter().map(|edge| serde_json::json!({
                "edgeId":edge.edge_id,
                "source":edge.source_literature_item_id,
                "target":edge.target_literature_item_id,
            })).collect::<Vec<_>>(),
        });
        let result: Value = match self.compute.run_direct(
            crate::runtime_worker_pool::WorkerOperation::CitationGraphLayout,
            worker_request,
        ) {
            Ok(result) => {
                emit_debug(|| {
                    diagnostic("layout-worker-completed", "succeeded")
                        .duration_ms(started_at.elapsed().as_millis() as u64)
                });
                result
            }
            Err(error) => {
                emit_debug(|| {
                    diagnostic("layout-worker-failed", "failed")
                        .code(error.clone())
                        .worker_code(error.clone())
                        .duration_ms(started_at.elapsed().as_millis() as u64)
                });
                return Err(error);
            }
        };
        let layout_nodes = result["nodes"]
            .as_array()
            .ok_or_else(|| "worker_result_invalid".to_owned())?
            .iter()
            .map(|node| {
                let node_id = node["nodeId"]
                    .as_str()
                    .filter(|value| !value.is_empty())
                    .ok_or_else(|| "worker_result_invalid".to_owned())?;
                let x = node["x"]
                    .as_f64()
                    .filter(|value| value.is_finite())
                    .ok_or_else(|| "worker_result_invalid".to_owned())?;
                let y = node["y"]
                    .as_f64()
                    .filter(|value| value.is_finite())
                    .ok_or_else(|| "worker_result_invalid".to_owned())?;
                Ok((node_id.to_owned(), serde_json::json!({"x":x,"y":y})))
            })
            .collect::<Result<serde_json::Map<String, Value>, String>>()?;
        let layout_base = serde_json::json!({
            "graph_hash":result["graphHash"],
            "layout_engine":result["layoutEngine"],
            "layout_version":result["layoutVersion"],
            "algorithm":result["algorithm"],
            "preset":result["algorithm"],
            "params":result["params"],
            "nodes":layout_nodes,
        });
        let layout_hash = canonical_json_hash(&layout_base)?;
        let mut layout = layout_base
            .as_object()
            .cloned()
            .ok_or_else(|| "worker_result_invalid".to_owned())?;
        layout.insert("layout_hash".into(), Value::String(layout_hash));
        let now = utc_now_iso8601();
        Ok(CitationLayoutRecord {
            layout_key: request.layout_key.clone(),
            view_key: request.view_key.clone(),
            preset: request.preset.clone(),
            graph_hash: request.expected_graph_hash.clone(),
            status: "ready".into(),
            layout_json: synthesis_protocol::canonical_json(&Value::Object(layout))
                .map_err(|_| "worker_result_invalid".to_owned())?,
            diagnostics_json: "[]".into(),
            created_at: now.clone(),
            updated_at: now,
        })
    }
}

struct NativeTagVocabularyComputePort {
    compute: Arc<NativeComputePool>,
}

fn tag_worker_entries(entries: &[TagVocabularyEntryRecord]) -> Result<Vec<Value>, String> {
    entries
        .iter()
        .map(|entry| {
            Ok(json!({
                "tag":entry.tag,
                "facet":entry.facet,
                "note":entry.note,
                "deprecated":entry.deprecated != 0,
                "replacement":entry.replacement,
                "aliases":serde_json::from_str::<Vec<Value>>(&entry.aliases_json)
                    .map_err(|_| "invalid_request")?,
                "abbrev":serde_json::from_str::<Vec<Value>>(&entry.abbrev_json)
                    .map_err(|_| "invalid_request")?,
            }))
        })
        .collect()
}

fn tag_worker_aliases(candidate: &TagVocabularyReplacement) -> Value {
    Value::Object(
        candidate
            .aliases
            .iter()
            .map(|record| (record.alias.clone(), Value::String(record.tag.clone())))
            .collect(),
    )
}

fn tag_worker_abbrevs(candidate: &TagVocabularyReplacement) -> Value {
    Value::Object(
        candidate
            .abbrevs
            .iter()
            .map(|record| {
                (
                    record.abbrev_key.clone(),
                    Value::String(record.abbrev_value.clone()),
                )
            })
            .collect(),
    )
}

fn tag_worker_protocol(protocol: &TagProtocolRecord) -> Result<Value, String> {
    Ok(json!({
        "version":protocol.version,
        "tagPattern":protocol.tag_pattern,
        "maxTagLength":protocol.max_tag_length,
        "facets":serde_json::from_str::<Vec<Value>>(&protocol.facets_json)
            .map_err(|_| "invalid_request")?,
    }))
}

impl TagVocabularyComputePort for NativeTagVocabularyComputePort {
    fn validate(
        &self,
        candidate: &TagVocabularyReplacement,
        _canceled: &Arc<AtomicBool>,
    ) -> Result<TagVocabularyReplacement, String> {
        let protocol = candidate
            .protocols
            .first()
            .ok_or_else(|| "invalid_request".to_owned())?;
        let result: Value = self.compute.run_direct(
            crate::runtime_worker_pool::WorkerOperation::TagVocabularyValidate,
            serde_json::json!({
                "contractVersion":"synthesis-tag-vocabulary.v1",
                "algorithmVersion":"tag-vocabulary-validation.v1",
                "protocol":tag_worker_protocol(protocol)?,
                "entries":tag_worker_entries(&candidate.entries)?,
                "aliases":tag_worker_aliases(candidate),
                "abbrev":tag_worker_abbrevs(candidate),
            }),
        )?;
        let warnings: Vec<TagValidationWarning> =
            serde_json::from_value(result["warnings"].clone())
                .map_err(|_| "worker_result_invalid")?;
        let mut validated = candidate.clone();
        validated.warnings = warnings
            .into_iter()
            .map(|warning| {
                let tag = warning.tag.unwrap_or_default();
                Ok(TagValidationWarningRecord {
                    warning_id: canonical_json_hash(&json!({
                        "code":warning.code,"tag":tag,"message":warning.message,
                    }))?,
                    code: warning.code,
                    severity: warning.severity,
                    tag,
                    message: warning.message,
                    created_at: candidate.state.updated_at.clone(),
                    updated_at: candidate.state.updated_at.clone(),
                })
            })
            .collect::<Result<_, String>>()?;
        Ok(validated)
    }

    fn build_index(
        &self,
        entries: &[TagVocabularyEntryRecord],
        _canceled: &Arc<AtomicBool>,
    ) -> Result<TagIndexOutput, String> {
        let facets = entries
            .iter()
            .map(|entry| entry.facet.clone())
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect::<Vec<_>>();
        let result = self.compute.run_direct(
            crate::runtime_worker_pool::WorkerOperation::TagVocabularyIndex,
            serde_json::json!({
                "contractVersion":"synthesis-tag-vocabulary.v1",
                "algorithmVersion":"tag-vocabulary-index.v1",
                "sourceManifestHash":canonical_json_hash(&serde_json::json!(entries))?,
                "rebuiltAt":utc_now_iso8601(),
                "protocol":{
                    "version":"1.0.0",
                    "tagPattern":"^.+:.+$",
                    "maxTagLength":512,
                    "facets":facets,
                },
                "entries":tag_worker_entries(entries)?,
                "aliases":{},
                "abbrev":{},
            }),
        )?;
        Ok(TagIndexOutput {
            index_hash: canonical_json_hash(&result)?,
            index_json: synthesis_protocol::canonical_json(&result)
                .map_err(|_| "worker_result_invalid".to_owned())?,
        })
    }
}

struct NativeConceptKbComputePort {
    compute: Arc<NativeComputePool>,
}

/// Worker rows are the cross-language domain contract, not the stored
/// repository records: the worker rejects unknown fields and reads camelCase.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ConceptWorkerRow<'a> {
    concept_id: &'a str,
    label: &'a str,
    aliases: Vec<String>,
    concept_type: &'a str,
    domain: &'a str,
    status: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    short_definition: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    definition: Option<&'a str>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SenseWorkerRow<'a> {
    sense_id: &'a str,
    concept_id: &'a str,
    label: &'a str,
    confidence: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    short_definition: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    definition: Option<&'a str>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ConceptAliasWorkerRow<'a> {
    alias_id: &'a str,
    alias: &'a str,
    normalized: &'a str,
    concept_id: &'a str,
    status: &'a str,
    confidence: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    sense_id: Option<&'a str>,
}

fn present(value: &str) -> Option<&str> {
    (!value.is_empty()).then_some(value)
}

fn concept_worker_rows(concepts: &[ConceptRecord]) -> Result<Vec<ConceptWorkerRow<'_>>, String> {
    concepts
        .iter()
        .map(|record| {
            let aliases = if record.aliases_json.trim().is_empty() {
                Vec::new()
            } else {
                serde_json::from_str::<Vec<String>>(&record.aliases_json)
                    .map_err(|_| "invalid_request".to_owned())?
            };
            Ok(ConceptWorkerRow {
                concept_id: &record.concept_id,
                label: &record.label,
                aliases,
                concept_type: &record.concept_type,
                domain: &record.domain,
                status: &record.status,
                short_definition: present(&record.short_definition),
                definition: present(&record.definition),
            })
        })
        .collect()
}

fn sense_worker_rows(senses: &[ConceptSenseRecord]) -> Vec<SenseWorkerRow<'_>> {
    senses
        .iter()
        .map(|record| SenseWorkerRow {
            sense_id: &record.sense_id,
            concept_id: &record.concept_id,
            label: &record.label,
            confidence: &record.confidence,
            short_definition: present(&record.short_definition),
            definition: present(&record.definition),
        })
        .collect()
}

fn concept_alias_worker_rows(aliases: &[ConceptAliasRecord]) -> Vec<ConceptAliasWorkerRow<'_>> {
    aliases
        .iter()
        .map(|record| ConceptAliasWorkerRow {
            alias_id: &record.alias_id,
            alias: &record.alias,
            normalized: &record.normalized,
            concept_id: &record.concept_id,
            status: &record.status,
            confidence: &record.confidence,
            sense_id: present(&record.sense_id),
        })
        .collect()
}

fn concept_kb_worker_index_request(
    snapshot: &synthesis_repository::ConceptKbReplacement,
) -> Result<Value, String> {
    Ok(json!({
        "contractVersion":"synthesis-concept-kb-index.v1",
        "algorithmVersion":"concept-kb-index.v1",
        "sourceManifestHash":snapshot.state.manifest_hash,
        "rebuiltAt":utc_now_iso8601(),
        "concepts":concept_worker_rows(&snapshot.concepts)?,
        "senses":sense_worker_rows(&snapshot.senses),
        "aliases":concept_alias_worker_rows(&snapshot.aliases),
    }))
}

fn concept_kb_worker_query_request(
    snapshot: &synthesis_repository::ConceptKbReplacement,
    labels: &Value,
) -> Result<Value, String> {
    Ok(json!({
        "contractVersion":"synthesis-concept-kb-index.v1",
        "algorithmVersion":"concept-kb-query.v1",
        "concepts":concept_worker_rows(&snapshot.concepts)?,
        "senses":sense_worker_rows(&snapshot.senses),
        "aliases":concept_alias_worker_rows(&snapshot.aliases),
        "labels":labels,
    }))
}

impl ConceptKbComputePort for NativeConceptKbComputePort {
    fn build_index(
        &self,
        snapshot: &synthesis_repository::ConceptKbReplacement,
        _canceled: &Arc<AtomicBool>,
    ) -> Result<ConceptIndexOutput, String> {
        let result = self.compute.run_direct(
            crate::runtime_worker_pool::WorkerOperation::ConceptKbIndex,
            concept_kb_worker_index_request(snapshot)?,
        )?;
        Ok(ConceptIndexOutput {
            index_hash: canonical_json_hash(&result)?,
            index_json: synthesis_protocol::canonical_json(&result)
                .map_err(|_| "worker_result_invalid".to_owned())?,
        })
    }

    fn query(
        &self,
        snapshot: &synthesis_repository::ConceptKbReplacement,
        request: &Value,
        _canceled: &Arc<AtomicBool>,
    ) -> Result<Value, String> {
        self.compute.run_direct(
            crate::runtime_worker_pool::WorkerOperation::ConceptKbQuery,
            concept_kb_worker_query_request(
                snapshot,
                request.get("labels").unwrap_or(&Value::Array(Vec::new())),
            )?,
        )
    }
}

struct NativeTopicGraphComputePort {
    compute: Arc<NativeComputePool>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct TopicGraphWorkerNode<'a> {
    topic_id: &'a str,
    is_root: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    level: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    definition_status: Option<&'a str>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct TopicGraphWorkerEdge<'a> {
    edge_id: &'a str,
    source_topic_id: &'a str,
    target_topic_id: &'a str,
    relation: &'a str,
    status: &'a str,
}

fn topic_graph_worker_index_request(snapshot: &TopicGraphReplacement) -> Value {
    json!({
        "contractVersion":"synthesis-topic-graph-index.v1",
        "algorithmVersion":"topic-graph-index.v1",
        "sourceManifestHash":snapshot.state.manifest_hash,
        "rebuiltAt":utc_now_iso8601(),
        "nodes":snapshot.nodes.iter().map(|record| TopicGraphWorkerNode {
            topic_id: &record.topic_id,
            is_root: record.is_root != 0,
            level: present(&record.level),
            definition_status: present(&record.definition_status),
        }).collect::<Vec<_>>(),
        "edges":snapshot.edges.iter().map(|record| TopicGraphWorkerEdge {
            edge_id: &record.edge_id,
            source_topic_id: &record.source_topic_id,
            target_topic_id: &record.target_topic_id,
            relation: &record.relation,
            status: &record.status,
        }).collect::<Vec<_>>(),
    })
}

impl TopicGraphComputePort for NativeTopicGraphComputePort {
    fn build_index(
        &self,
        snapshot: &TopicGraphReplacement,
        _canceled: &Arc<AtomicBool>,
    ) -> Result<TopicGraphIndexOutput, String> {
        let result = self.compute.run_direct(
            crate::runtime_worker_pool::WorkerOperation::TopicGraphIndex,
            topic_graph_worker_index_request(snapshot),
        )?;
        Ok(TopicGraphIndexOutput {
            index_hash: canonical_json_hash(&result)?,
            index_json: synthesis_protocol::canonical_json(&result)
                .map_err(|_| "worker_result_invalid".to_owned())?,
        })
    }
}

struct NativeReferenceMatcherPort {
    compute: Arc<NativeComputePool>,
}

impl ReferenceMatcherPort for NativeReferenceMatcherPort {
    fn match_pass(
        &self,
        pass: ReferenceMatchPass,
        input: &ReferenceMatcherInput,
    ) -> Result<Vec<ReferenceMatcherOutcome>, String> {
        let (operation, request) = reference_matcher_request(pass, input)?;
        let result = self.compute.run_direct(operation, request)?;
        reference_matcher_outcomes(pass, input, &result)
    }
}

type RawReferenceGroups<'a> = BTreeMap<String, Vec<&'a RawReferenceRecord>>;

struct MatcherProjection<'a> {
    canonicals: BTreeMap<String, &'a CanonicalReferenceRecord>,
    redirects: BTreeMap<String, String>,
    groups: RawReferenceGroups<'a>,
    sticky: BTreeSet<String>,
}

fn matcher_error() -> String {
    "worker_result_invalid".to_owned()
}

fn string_array(value: Option<&Value>) -> Result<Vec<String>, String> {
    value
        .and_then(Value::as_array)
        .ok_or_else(matcher_error)?
        .iter()
        .map(|value| value.as_str().map(str::to_owned).ok_or_else(matcher_error))
        .collect()
}

fn stored_string_array(source: &str) -> Result<Vec<String>, String> {
    if source.trim().is_empty() {
        return Ok(Vec::new());
    }
    let value: Value = serde_json::from_str(source).map_err(|_| matcher_error())?;
    string_array(Some(&value))
}

fn matcher_confidence(value: &str) -> Result<ReferenceMatchConfidence, String> {
    match value {
        "deterministic" => Ok(ReferenceMatchConfidence::Deterministic),
        "high" => Ok(ReferenceMatchConfidence::High),
        "low" => Ok(ReferenceMatchConfidence::Low),
        "review" => Ok(ReferenceMatchConfidence::Review),
        _ => Err(matcher_error()),
    }
}

fn diagnostic_objects(value: Option<&Value>) -> Result<Vec<Value>, String> {
    let values = value.and_then(Value::as_array).ok_or_else(matcher_error)?;
    if values.iter().any(|value| !value.is_object()) {
        return Err(matcher_error());
    }
    Ok(values.clone())
}

fn canonical_records(
    input: &ReferenceMatcherInput,
) -> Result<BTreeMap<String, &CanonicalReferenceRecord>, String> {
    let mut records = BTreeMap::new();
    for record in &input.canonicals {
        if record.canonical_reference_id.is_empty()
            || records
                .insert(record.canonical_reference_id.clone(), record)
                .is_some()
        {
            return Err(matcher_error());
        }
    }
    Ok(records)
}

fn redirect_map(input: &ReferenceMatcherInput) -> Result<BTreeMap<String, String>, String> {
    let canonicals = canonical_records(input)?;
    let mut redirects = BTreeMap::new();
    for redirect in &input.redirects {
        if redirect.from_canonical_reference_id.is_empty()
            || redirect.to_canonical_reference_id.is_empty()
            || redirect.from_canonical_reference_id == redirect.to_canonical_reference_id
        {
            return Err(matcher_error());
        }
        if let Some(previous) = redirects.insert(
            redirect.from_canonical_reference_id.clone(),
            redirect.to_canonical_reference_id.clone(),
        ) && previous != redirect.to_canonical_reference_id
        {
            return Err(matcher_error());
        }
    }
    for id in redirects.keys() {
        resolve_matcher_canonical(id, &redirects, &canonicals)?;
    }
    Ok(redirects)
}

fn resolve_matcher_canonical(
    id: &str,
    redirects: &BTreeMap<String, String>,
    canonicals: &BTreeMap<String, &CanonicalReferenceRecord>,
) -> Result<String, String> {
    if !canonicals.contains_key(id) && !redirects.contains_key(id) {
        return Err(matcher_error());
    }
    let mut current = id;
    let mut seen = HashSet::new();
    while let Some(next) = redirects.get(current) {
        if !seen.insert(current.to_owned()) {
            return Err(matcher_error());
        }
        current = next;
    }
    canonicals
        .contains_key(current)
        .then(|| current.to_owned())
        .ok_or_else(matcher_error)
}

fn matcher_groups<'a>(input: &'a ReferenceMatcherInput) -> Result<MatcherProjection<'a>, String> {
    let canonicals = canonical_records(input)?;
    let redirects = redirect_map(input)?;
    let mut excluded = BTreeSet::new();
    for binding in input
        .bindings
        .iter()
        .filter(|binding| binding.status == "accepted")
    {
        excluded.insert(resolve_matcher_canonical(
            &binding.canonical_reference_id,
            &redirects,
            &canonicals,
        )?);
    }
    for id in &input.accepted_binding_canonical_ids {
        excluded.insert(resolve_matcher_canonical(id, &redirects, &canonicals)?);
    }
    let mut sticky = BTreeSet::new();
    for source in redirects.keys() {
        sticky.insert(resolve_matcher_canonical(source, &redirects, &canonicals)?);
    }
    let mut groups = BTreeMap::<String, Vec<&RawReferenceRecord>>::new();
    for raw in input
        .raw_references
        .iter()
        .filter(|raw| raw.status == "active")
    {
        let effective =
            resolve_matcher_canonical(&raw.canonical_reference_id, &redirects, &canonicals)?;
        if !excluded.contains(&effective) {
            groups.entry(effective).or_default().push(raw);
        }
    }
    for rows in groups.values_mut() {
        rows.sort_by(|left, right| {
            left.source_ref
                .cmp(&right.source_ref)
                .then_with(|| left.reference_index.cmp(&right.reference_index))
                .then_with(|| left.raw_reference_id.cmp(&right.raw_reference_id))
        });
    }
    Ok(MatcherProjection {
        canonicals,
        redirects,
        groups,
        sticky,
    })
}

fn matcher_papers(input: &ReferenceMatcherInput) -> Result<Vec<Value>, String> {
    let mut papers = input
        .host_candidates
        .iter()
        .map(|candidate| {
            let paper_ref = format!("{}:{}", candidate.library_id, candidate.item_key);
            (
                paper_ref.clone(),
                json!({
                    "paperRef":paper_ref,
                    "itemKey":candidate.item_key,
                    "title":candidate.title,
                    "year":candidate.year,
                    "authors":candidate.authors,
                    "doi":candidate.doi,
                    "arxiv":candidate.arxiv,
                    "isbn":candidate.isbn,
                    "url":candidate.url,
                    "citekey":candidate.citekey,
                }),
            )
        })
        .collect::<Vec<_>>();
    papers.sort_by(|left, right| left.0.cmp(&right.0));
    if papers.windows(2).any(|pair| pair[0].0 == pair[1].0) {
        return Err(matcher_error());
    }
    Ok(papers.into_iter().map(|(_, value)| value).collect())
}

fn binding_request(input: &ReferenceMatcherInput) -> Result<Value, String> {
    let projection = matcher_groups(input)?;
    let references = projection
        .groups
        .iter()
        .map(|(canonical_id, rows)| {
            let representative = rows.first().ok_or_else(matcher_error)?;
            Ok(json!({
                "canonicalReferenceId":canonical_id,
                "reference":{
                    "referenceInstanceId":representative.raw_reference_id,
                    "parsedTitle":representative.parsed_title,
                    "normalizedTitle":representative.normalized_title,
                    "year":representative.year,
                    "authors":stored_string_array(&representative.authors_json)?,
                    "rawReference":representative.raw_reference,
                }
            }))
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(json!({
        "contractVersion":REFERENCE_MATCHER_CONTRACT_VERSION,
        "algorithmVersion":BINDING_ALGORITHM_VERSION,
        "policyId":"production",
        "papers":matcher_papers(input)?,
        "references":references,
    }))
}

fn stored_identifiers(source: &str) -> Result<Vec<Value>, String> {
    if source.trim().is_empty() {
        return Ok(Vec::new());
    }
    let parsed: Value = serde_json::from_str(source).map_err(|_| matcher_error())?;
    let mut values = BTreeSet::<(String, String)>::new();
    match parsed {
        Value::Object(object) => {
            for (kind, value) in object {
                let entries = match value {
                    Value::String(value) => vec![value],
                    Value::Array(values) => values
                        .into_iter()
                        .map(|value| value.as_str().map(str::to_owned).ok_or_else(matcher_error))
                        .collect::<Result<Vec<_>, _>>()?,
                    _ => return Err(matcher_error()),
                };
                for value in entries {
                    let value = value.trim();
                    if !value.is_empty() {
                        values.insert((kind.clone(), value.to_owned()));
                    }
                }
            }
        }
        Value::Array(rows) => {
            for row in rows {
                let row = row.as_object().ok_or_else(matcher_error)?;
                let kind = row.get("kind").and_then(Value::as_str).unwrap_or("").trim();
                let value = row
                    .get("value")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim();
                if kind.is_empty() || value.is_empty() {
                    return Err(matcher_error());
                }
                values.insert((kind.to_owned(), value.to_owned()));
            }
        }
        _ => return Err(matcher_error()),
    }
    Ok(values
        .into_iter()
        .map(|(kind, value)| json!({"kind":kind,"value":value}))
        .collect())
}

fn dedupe_title_candidates(
    effective_id: &str,
    rows: &[&RawReferenceRecord],
    canonicals: &BTreeMap<String, &CanonicalReferenceRecord>,
    redirects: &BTreeMap<String, String>,
) -> Result<Vec<Value>, String> {
    let mut candidates = Vec::new();
    let effective = canonicals.get(effective_id).ok_or_else(matcher_error)?;
    if !effective.title.trim().is_empty() {
        candidates.push(json!({
            "title":effective.title,
            "normalizedTitle":effective.normalized_title,
            "year":effective.year,
            "authors":stored_string_array(&effective.authors_json)?,
            "identifiers":stored_identifiers(&effective.identifiers_json)?,
            "source":"effective_canonical",
            "sourceCanonicalReferenceId":effective_id,
            "frequency":rows.len(),
        }));
    }
    let mut physical_ids = rows
        .iter()
        .map(|raw| raw.canonical_reference_id.clone())
        .collect::<BTreeSet<_>>();
    physical_ids.insert(effective_id.to_owned());
    for id in physical_ids {
        if resolve_matcher_canonical(&id, redirects, canonicals)? != effective_id {
            return Err(matcher_error());
        }
        let Some(canonical) = canonicals.get(&id) else {
            continue;
        };
        let raw_ids = rows
            .iter()
            .filter(|raw| raw.canonical_reference_id == id)
            .map(|raw| raw.raw_reference_id.clone())
            .collect::<Vec<_>>();
        if !canonical.title.trim().is_empty() {
            candidates.push(json!({
                "title":canonical.title,
                "normalizedTitle":canonical.normalized_title,
                "year":canonical.year,
                "authors":stored_string_array(&canonical.authors_json)?,
                "identifiers":stored_identifiers(&canonical.identifiers_json)?,
                "rawReferenceIds":raw_ids,
                "source":"physical_canonical",
                "sourceCanonicalReferenceId":id,
                "frequency":rows.iter().filter(|raw| raw.canonical_reference_id == id).count().max(1),
            }));
        }
    }
    let mut raw_groups = BTreeMap::<(String, String), Vec<&RawReferenceRecord>>::new();
    for raw in rows {
        if raw.parsed_title.trim().is_empty() {
            continue;
        }
        let title = if raw.normalized_title.is_empty() {
            raw.parsed_title.clone()
        } else {
            raw.normalized_title.clone()
        };
        raw_groups
            .entry((title, raw.year.clone()))
            .or_default()
            .push(*raw);
    }
    for ((normalized_title, year), grouped) in raw_groups {
        let representative = grouped.first().ok_or_else(matcher_error)?;
        let mut raw_ids = Vec::new();
        for raw in &grouped {
            raw_ids.push(raw.raw_reference_id.clone());
        }
        candidates.push(json!({
            "title":representative.parsed_title,
            "normalizedTitle":normalized_title,
            "year":year,
            "authors":stored_string_array(&representative.authors_json)?,
            "rawReferenceIds":raw_ids,
            "source":"raw_reference",
            "frequency":grouped.len(),
        }));
    }
    candidates.truncate(16);
    Ok(candidates)
}

fn dedupe_request(input: &ReferenceMatcherInput) -> Result<Value, String> {
    let projection = matcher_groups(input)?;
    let canonical_rows = projection
        .groups
        .iter()
        .map(|(effective_id, rows)| {
            let effective = projection
                .canonicals
                .get(effective_id)
                .ok_or_else(matcher_error)?;
            let mut identifiers = BTreeSet::new();
            let mut physical_ids = rows
                .iter()
                .map(|raw| raw.canonical_reference_id.clone())
                .collect::<BTreeSet<_>>();
            physical_ids.insert(effective_id.clone());
            for id in &physical_ids {
                let Some(canonical) = projection.canonicals.get(id) else {
                    continue;
                };
                for identifier in stored_identifiers(&canonical.identifiers_json)? {
                    let object = identifier.as_object().ok_or_else(matcher_error)?;
                    identifiers.insert((
                        object.get("kind").and_then(Value::as_str).unwrap_or("").to_owned(),
                        object.get("value").and_then(Value::as_str).unwrap_or("").to_owned(),
                    ));
                }
            }
            let raw_reference_ids = rows.iter().map(|raw| raw.raw_reference_id.clone()).collect::<BTreeSet<_>>();
            let raw_hashes = rows.iter().map(|raw| raw.raw_hash.clone()).collect::<BTreeSet<_>>();
            let raw_references = rows.iter().map(|raw| raw.raw_reference.clone()).collect::<BTreeSet<_>>();
            let source_refs = rows.iter().map(|raw| raw.source_ref.clone()).collect::<BTreeSet<_>>();
            let mut authors = stored_string_array(&effective.authors_json)?
                .into_iter()
                .collect::<BTreeSet<_>>();
            for raw in rows {
                authors.extend(stored_string_array(&raw.authors_json)?);
            }
            let first = rows.first().ok_or_else(matcher_error)?;
            let title = if effective.title.trim().is_empty() {
                first.parsed_title.clone()
            } else {
                effective.title.clone()
            };
            let normalized_title = if effective.normalized_title.trim().is_empty() {
                first.normalized_title.clone()
            } else {
                effective.normalized_title.clone()
            };
            let year = if effective.year.trim().is_empty() {
                first.year.clone()
            } else {
                effective.year.clone()
            };
            Ok(json!({
                "canonicalReferenceId":effective_id,
                "title":title,
                "normalizedTitle":normalized_title,
                "year":year,
                "authors":authors,
                "identifiers":identifiers.into_iter().map(|(kind,value)| json!({"kind":kind,"value":value})).collect::<Vec<_>>(),
                "rawReferenceIds":raw_reference_ids,
                "rawHashes":raw_hashes,
                "rawReferences":raw_references,
                "sourceRefs":source_refs,
                "acceptedBinding":false,
                "stickyRepresentative":projection.sticky.contains(effective_id),
                "titleCandidates":dedupe_title_candidates(
                    effective_id,
                    rows,
                    &projection.canonicals,
                    &projection.redirects,
                )?,
            }))
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(json!({
        "contractVersion":REFERENCE_MATCHER_CONTRACT_VERSION,
        "algorithmVersion":DEDUPE_ALGORITHM_VERSION,
        "canonicals":canonical_rows,
    }))
}

fn reference_matcher_request(
    pass: ReferenceMatchPass,
    input: &ReferenceMatcherInput,
) -> Result<(crate::runtime_worker_pool::WorkerOperation, Value), String> {
    match pass {
        ReferenceMatchPass::LibraryBinding => Ok((
            crate::runtime_worker_pool::WorkerOperation::ReferenceBinding,
            binding_request(input)?,
        )),
        ReferenceMatchPass::CanonicalRedirect => Ok((
            crate::runtime_worker_pool::WorkerOperation::ReferenceCanonicalDedupe,
            dedupe_request(input)?,
        )),
    }
}

fn binding_outcomes(
    input: &ReferenceMatcherInput,
    result: &Value,
) -> Result<Vec<ReferenceMatcherOutcome>, String> {
    if result.get("contractVersion").and_then(Value::as_str)
        != Some(REFERENCE_MATCHER_CONTRACT_VERSION)
        || result.get("algorithmVersion").and_then(Value::as_str) != Some(BINDING_ALGORITHM_VERSION)
        || result.get("policyId").and_then(Value::as_str) != Some("production")
    {
        return Err(matcher_error());
    }
    let projection = matcher_groups(input)?;
    let papers = input
        .host_candidates
        .iter()
        .map(|candidate| {
            (
                format!("{}:{}", candidate.library_id, candidate.item_key),
                (candidate.library_id, candidate.item_key.clone()),
            )
        })
        .collect::<BTreeMap<_, _>>();
    let matches = result
        .get("matches")
        .and_then(Value::as_array)
        .ok_or_else(matcher_error)?;
    let mut seen = BTreeSet::new();
    let mut outcomes = Vec::new();
    for entry in matches {
        let entry = entry.as_object().ok_or_else(matcher_error)?;
        let canonical_id = entry
            .get("canonicalReferenceId")
            .and_then(Value::as_str)
            .ok_or_else(matcher_error)?;
        let source_rows = projection
            .groups
            .get(canonical_id)
            .ok_or_else(matcher_error)?;
        if !seen.insert(canonical_id.to_owned()) {
            return Err(matcher_error());
        }
        let decision = entry
            .get("result")
            .and_then(Value::as_object)
            .ok_or_else(matcher_error)?;
        let status = decision.get("status").and_then(Value::as_str).unwrap_or("");
        let confidence = matcher_confidence(
            decision
                .get("confidence")
                .and_then(Value::as_str)
                .unwrap_or(""),
        )?;
        let diagnostics = diagnostic_objects(decision.get("diagnostics"))?;
        let candidates = decision
            .get("suggestedCandidates")
            .and_then(Value::as_array)
            .ok_or_else(matcher_error)?;
        let disposition = match status {
            "unmatched" if candidates.is_empty() => continue,
            "matched"
                if candidates.len() == 1
                    && matches!(
                        confidence,
                        ReferenceMatchConfidence::Deterministic | ReferenceMatchConfidence::High
                    ) =>
            {
                ReferenceMatchDisposition::Accept
            }
            "suggested" | "ambiguous" if candidates.len() <= 3 => ReferenceMatchDisposition::Review,
            _ => return Err(matcher_error()),
        };
        for candidate in candidates.iter().take(3) {
            let candidate = candidate.as_object().ok_or_else(matcher_error)?;
            let paper_ref = candidate
                .get("paperRef")
                .and_then(Value::as_str)
                .ok_or_else(matcher_error)?;
            let (library_id, item_key) = papers.get(paper_ref).ok_or_else(matcher_error)?;
            let score = candidate
                .get("score")
                .and_then(Value::as_f64)
                .ok_or_else(matcher_error)?;
            let evidence = candidate
                .get("evidence")
                .cloned()
                .ok_or_else(matcher_error)?;
            if !score.is_finite() || !(0.0..=1.0).contains(&score) || !evidence.is_object() {
                return Err(matcher_error());
            }
            outcomes.push(ReferenceMatcherOutcome {
                semantic_key: format!("binding::{canonical_id}::{library_id}::{item_key}"),
                kind: ReferenceMatchKind::Binding,
                disposition,
                confidence,
                source_canonical_reference_id: canonical_id.to_owned(),
                source_raw_reference_ids: source_rows
                    .iter()
                    .map(|raw| raw.raw_reference_id.clone())
                    .collect(),
                target_canonical_reference_id: String::new(),
                target_library_id: *library_id,
                target_item_key: item_key.clone(),
                score,
                reasons: string_array(candidate.get("reasons"))?,
                evidence,
                diagnostics: diagnostics.clone(),
            });
        }
    }
    if seen.len() != projection.groups.len() {
        return Err(matcher_error());
    }
    Ok(outcomes)
}

fn merge_evidence_field(
    evidence: &mut Map<String, Value>,
    key: &str,
    value: Value,
) -> Result<(), String> {
    if let Some(existing) = evidence.get(key)
        && existing != &value
    {
        return Err(matcher_error());
    }
    evidence.insert(key.to_owned(), value);
    Ok(())
}

fn dedupe_outcomes(
    input: &ReferenceMatcherInput,
    result: &Value,
) -> Result<Vec<ReferenceMatcherOutcome>, String> {
    if result.get("contractVersion").and_then(Value::as_str)
        != Some(REFERENCE_MATCHER_CONTRACT_VERSION)
        || result.get("algorithmVersion").and_then(Value::as_str) != Some(DEDUPE_ALGORITHM_VERSION)
    {
        return Err(matcher_error());
    }
    let projection = matcher_groups(input)?;
    let diagnostics = diagnostic_objects(result.get("diagnostics"))?;
    let actions = result
        .get("actions")
        .and_then(Value::as_array)
        .ok_or_else(matcher_error)?;
    let mut action_ids = BTreeSet::new();
    let mut outcomes = Vec::new();
    for action in actions {
        let action = action.as_object().ok_or_else(matcher_error)?;
        let action_id = action.get("actionId").and_then(Value::as_str).unwrap_or("");
        let source = action
            .get("sourceCanonicalReferenceId")
            .and_then(Value::as_str)
            .unwrap_or("");
        let target = action
            .get("targetCanonicalReferenceId")
            .and_then(Value::as_str)
            .unwrap_or("");
        if action_id.is_empty()
            || !action_ids.insert(action_id.to_owned())
            || source == target
            || !projection.groups.contains_key(source)
            || !projection.groups.contains_key(target)
        {
            return Err(matcher_error());
        }
        let action_name = action
            .get("action")
            .and_then(Value::as_str)
            .ok_or_else(matcher_error)?;
        let (disposition, expected_confidence) = match action_name {
            "redirect" => (ReferenceMatchDisposition::Accept, None),
            "review" => (
                ReferenceMatchDisposition::Review,
                Some(ReferenceMatchConfidence::Review),
            ),
            _ => return Err(matcher_error()),
        };
        let confidence = matcher_confidence(
            action
                .get("confidence")
                .and_then(Value::as_str)
                .unwrap_or(""),
        )?;
        if expected_confidence.is_some_and(|expected| confidence != expected) {
            return Err(matcher_error());
        }
        let score = action
            .get("score")
            .and_then(Value::as_f64)
            .ok_or_else(matcher_error)?;
        if !score.is_finite() || !(0.0..=1.0).contains(&score) {
            return Err(matcher_error());
        }
        let reasons = string_array(action.get("reasons"))?;
        let cluster_id = action
            .get("clusterId")
            .and_then(Value::as_str)
            .filter(|value| !value.is_empty())
            .ok_or_else(matcher_error)?;
        let edge_type = action
            .get("edgeType")
            .and_then(Value::as_str)
            .filter(|value| !value.is_empty())
            .ok_or_else(matcher_error)?;
        let retarget = reasons
            .iter()
            .any(|reason| reason == "representative_retarget_review");
        let mut evidence = action
            .get("evidence")
            .and_then(Value::as_object)
            .cloned()
            .ok_or_else(matcher_error)?;
        for key in [
            "actionId",
            "clusterId",
            "subclusterId",
            "edgeType",
            "riskSignals",
        ] {
            merge_evidence_field(
                &mut evidence,
                key,
                action.get(key).cloned().ok_or_else(matcher_error)?,
            )?;
        }
        outcomes.push(ReferenceMatcherOutcome {
            semantic_key: [
                action_name,
                source,
                target,
                cluster_id,
                edge_type,
                if retarget {
                    "representative_retarget_review"
                } else {
                    ""
                },
            ]
            .join("::"),
            kind: ReferenceMatchKind::Redirect,
            disposition,
            confidence,
            source_canonical_reference_id: source.to_owned(),
            source_raw_reference_ids: projection.groups[source]
                .iter()
                .map(|raw| raw.raw_reference_id.clone())
                .collect(),
            target_canonical_reference_id: target.to_owned(),
            target_library_id: 0,
            target_item_key: String::new(),
            score,
            reasons,
            evidence: Value::Object(evidence),
            diagnostics: diagnostics.clone(),
        });
    }
    Ok(outcomes)
}

fn reference_matcher_outcomes(
    pass: ReferenceMatchPass,
    input: &ReferenceMatcherInput,
    result: &Value,
) -> Result<Vec<ReferenceMatcherOutcome>, String> {
    match pass {
        ReferenceMatchPass::LibraryBinding => binding_outcomes(input, result),
        ReferenceMatchPass::CanonicalRedirect => dedupe_outcomes(input, result),
    }
}

pub(crate) struct ReverseHostApplicationPort {
    config: Option<Arc<NativeLaunchConfig>>,
    service_instance_id: String,
}

impl synthesis_application::retrieval::RetrievalEmbeddingPort for ReverseHostApplicationPort {
    fn describe(&self) -> Result<Value, String> {
        decode_embedding_host_result(
            "retrieval.embedding.describe",
            self.call("retrieval.embedding.describe", json!({}))?,
        )
    }

    fn encode(&self, request: Value) -> Result<Value, String> {
        decode_embedding_host_result(
            "retrieval.embedding.encode",
            self.call("retrieval.embedding.encode", request)?,
        )
    }
}

fn decode_embedding_host_result(capability: &str, value: Value) -> Result<Value, String> {
    let definition = match capability {
        "retrieval.embedding.describe" => "EmbeddingDescribeResult",
        "retrieval.embedding.encode" => "EmbeddingEncodeResult",
        _ => return Err("reverse_host_result_invalid".into()),
    };
    let schema = crate::runtime_wire_schema::retrieval_schema();
    if !crate::runtime_wire_schema::matches(schema, &schema["$defs"][definition], &value) {
        return Err("reverse_host_result_invalid".into());
    }
    Ok(value)
}

impl synthesis_application::evidence_search::EvidenceSourcePort for ReverseHostApplicationPort {
    fn list_sources(&self, request: Value) -> Result<Value, String> {
        decode_evidence_host_result(
            "library.evidence.sources",
            self.call("library.evidence.sources", request)?,
        )
    }
    fn read_source(&self, request: Value) -> Result<Value, String> {
        decode_evidence_host_result(
            "library.evidence.read",
            self.call("library.evidence.read", request)?,
        )
    }
}

fn decode_evidence_host_result(capability: &str, value: Value) -> Result<Value, String> {
    use synthesis_application::evidence_search::{EvidenceReadResultDto, EvidenceSourcesResultDto};
    match capability {
        "library.evidence.sources" => serde_json::to_value(decode_structured_host_result::<
            EvidenceSourcesResultDto,
        >(capability, value)?),
        "library.evidence.read" => serde_json::to_value(decode_structured_host_result::<
            EvidenceReadResultDto,
        >(capability, value)?),
        _ => return Err("reverse_host_result_invalid".into()),
    }
    .map_err(|_| "reverse_host_result_invalid".into())
}

#[derive(Deserialize, Serialize)]
#[serde(tag = "status", rename_all = "lowercase", deny_unknown_fields)]
enum ExportDeliveryResultDto {
    Available {
        capability: String,
        delivery: Box<ExportDeliveryProjectionDto>,
        diagnostics: Vec<String>,
    },
    Unavailable {
        capability: String,
        diagnostics: Vec<String>,
    },
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ExportDeliveryProjectionDto {
    mode: String,
    bundle: ExportDeliveryDescriptorDto,
    download_command: String,
    unpack_hint: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ExportDeliveryDescriptorDto {
    file_id: String,
    source_kind: String,
    display_name: String,
    content_type: String,
    size: u64,
    sha256: String,
    created_at: String,
    expires_at: String,
    owner: ExportDeliveryOwnerDto,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct ExportDeliveryOwnerDto {
    capability: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ExportMaterializationResultDto {
    status: String,
    capability: String,
    entry_count: u64,
}

pub(crate) fn decode_export_delivery_host_result(
    capability: &str,
    value: Value,
) -> Result<Value, String> {
    match capability {
        "delivery.export.publish_archive" => serde_json::to_value(decode_structured_host_result::<
            ExportDeliveryResultDto,
        >(capability, value)?),
        "delivery.export.materialize_run_workspace" => {
            serde_json::to_value(decode_structured_host_result::<
                ExportMaterializationResultDto,
            >(capability, value)?)
        }
        _ => return Err("reverse_host_result_invalid".into()),
    }
    .map_err(|_| "reverse_host_result_invalid".into())
}

struct NativeReferenceObservationPort;

impl ReferenceObservationPort for NativeReferenceObservationPort {
    fn emit(&self, observation: ReferenceObservation) {
        let mut event =
            NativeDiagnosticEvent::new("operation", observation.phase, observation.status);
        if let Some(code) = observation.code {
            event = event.code(code);
        }
        for (key, value) in observation.fields {
            match key.as_str() {
                "capability" => {
                    if let Some(value) = value.as_str() {
                        event = event.capability(value);
                    }
                }
                "operationId" => {
                    if let Some(value) = value.as_str() {
                        event = event.operation_id(value);
                    }
                }
                "semanticStatus" => {
                    if let Some(value) = value.as_str() {
                        event = event.mutation_status(value);
                    }
                }
                "matchingHash" => {
                    if let Some(value) = value.as_str() {
                        event = event.matching_hash(value);
                    }
                }
                "returned" => {
                    if let Some(value) = value.as_u64() {
                        event = event.returned(value as usize);
                    }
                }
                "payloadCount" => {
                    if let Some(value) = value.as_u64() {
                        event = event.payload_count(value as usize);
                    }
                }
                "total" => {
                    if let Some(value) = value.as_u64() {
                        event = event.total(value as usize);
                    }
                }
                "sourceCount" => {
                    if let Some(value) = value.as_u64() {
                        event = event.source_count(value as usize);
                    }
                }
                "page" => {
                    if let Some(value) = value.as_u64() {
                        event = event.page(value as usize);
                    }
                }
                "batchOrdinal" => {
                    if let Some(value) = value.as_u64() {
                        event = event.batch_ordinal(value as usize);
                    }
                }
                "actualBytes" => {
                    if let Some(value) = value.as_u64() {
                        event = event.actual_bytes(value as usize);
                    }
                }
                "limitBytes" => {
                    if let Some(value) = value.as_u64() {
                        event = event.limit_bytes(value as usize);
                    }
                }
                "actualJsonNodes" => {
                    if let Some(value) = value.as_u64() {
                        event = event.actual_json_nodes(value as usize);
                    }
                }
                "limitJsonNodes" => {
                    if let Some(value) = value.as_u64() {
                        event = event.limit_json_nodes(value as usize);
                    }
                }
                "proposalCount" => {
                    if let Some(value) = value.as_u64() {
                        event = event.proposal_created_count(value as usize);
                    }
                }
                "factCount" => {
                    if let Some(value) = value.as_u64() {
                        event = event.fact_count(value as usize);
                    }
                }
                "warningCount" => {
                    if let Some(value) = value.as_u64() {
                        event = event.warning_count(value as usize);
                    }
                }
                _ => {}
            }
        }
        emit_debug(|| event);
    }

    fn capture_observation_context(&self) -> Option<ReferenceObservationContext> {
        child_observation_context()
            .and_then(|context| serde_json::to_value(context).ok())
            .map(ReferenceObservationContext::from_json)
    }

    fn observation_scope(
        &self,
        context: Option<&ReferenceObservationContext>,
    ) -> Box<dyn ReferenceObservationScope> {
        let context = context
            .and_then(|context| {
                serde_json::from_value::<TraceContext>(context.as_json().clone()).ok()
            })
            .filter(|context| context.is_valid());
        Box::new(ObservationContextGuard::install(context.as_ref()))
    }
}

impl ReferenceObservationScope for ObservationContextGuard {}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ReverseHostEffectReceiptDto {
    effect_id: String,
    action: String,
    status: String,
    occurred_at: String,
    diagnostics: Vec<HostEffectDiagnostic>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReverseHostEffectBatchResultDto {
    receipts: Vec<ReverseHostEffectReceiptDto>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ReverseHostItemRefDto {
    library_id: i64,
    item_key: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ReverseHostResolvedBindingDto {
    item_id: i64,
    r#ref: ReverseHostItemRefDto,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ReverseHostBindingResolutionDto {
    resolved: Vec<ReverseHostResolvedBindingDto>,
    missing_item_ids: Vec<i64>,
    diagnostics: Vec<HostEffectDiagnostic>,
}

impl ReverseHostApplicationPort {
    fn call(&self, capability: &str, payload: Value) -> Result<Value, String> {
        let config = self
            .config
            .as_deref()
            .ok_or_else(|| "reverse_host_unavailable".to_owned())?;
        call_reverse_host(config, &self.service_instance_id, capability, payload)
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReverseHostTagAuditStatesDto {
    states: Vec<TagAuditFreshState>,
}

impl TagAuditFreshStatePort for ReverseHostApplicationPort {
    fn read(&self, targets: &[TagAuditItemRef]) -> Result<Vec<TagAuditFreshState>, String> {
        if targets.len() > 500 {
            return Err("invalid_request".into());
        }
        let result: ReverseHostTagAuditStatesDto = decode_structured_host_result(
            "library.items.get_audit_state",
            self.call(
                "library.items.get_audit_state",
                serde_json::json!({"targets": targets}),
            )?,
        )?;
        Ok(result.states)
    }
}

impl HostItemCollectionPort for ReverseHostApplicationPort {
    fn list_items_page(
        &self,
        cursor: &str,
        limit: usize,
    ) -> Result<ReferenceHostItemsPage, String> {
        let value = self.call(
            "library.items.list_page",
            serde_json::json!({"cursor":cursor,"limit":limit}),
        )?;
        validate_host_result_fields("library.items.list_page", &value)?;
        let result: ReferenceHostItemsPage =
            serde_json::from_value(value).map_err(|_| "reverse_host_result_invalid".to_owned())?;
        validate_host_item_fields(&result.items)?;
        Ok(result)
    }

    fn get_items_by_ref(&self, paper_refs: &[String]) -> Result<ReferenceHostItemsByRef, String> {
        let value = self.call(
            "library.items.get_by_ref",
            serde_json::json!({"paperRefs":paper_refs}),
        )?;
        validate_host_result_fields("library.items.get_by_ref", &value)?;
        let result: ReferenceHostItemsByRef =
            serde_json::from_value(value).map_err(|_| "reverse_host_result_invalid".to_owned())?;
        validate_host_item_fields(&result.items)?;
        Ok(result)
    }
}

fn reverse_host_schema() -> &'static Value {
    static SCHEMA: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
    SCHEMA.get_or_init(|| serde_json::from_str(include_str!(
        "../../../../../packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/reverse-host.schema.json"
    )).expect("embedded reverse Host schema"))
}

fn reverse_host_field_rule(rule: &Value) -> &Value {
    let Some(reference) = rule["$ref"].as_str() else {
        return rule;
    };
    let (document, pointer) = reference.split_once('#').expect("Host field reference");
    let schema = match document {
        "" => reverse_host_schema(),
        "common.schema.json" => {
            static COMMON: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
            COMMON.get_or_init(|| serde_json::from_str(include_str!(
                "../../../../../packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/common.schema.json"
            )).expect("embedded common schema"))
        }
        _ => panic!("unsupported Host field schema"),
    };
    reverse_host_field_rule(schema.pointer(pointer).expect("Host field schema"))
}

fn host_text_bound(rule: &Value, value: &str) -> bool {
    let length = value.chars().count() as u64;
    length >= rule["minLength"].as_u64().unwrap_or(0)
        && length <= rule["maxLength"].as_u64().unwrap_or(u64::MAX)
}

fn host_collection_field_bound(rule: &Value, value: &Value) -> bool {
    let rule = reverse_host_field_rule(rule);
    if let Some(allowed) = rule["enum"].as_array() {
        return allowed.contains(value);
    }
    if rule.get("const").is_some_and(|constant| constant != value) {
        return false;
    }
    match value {
        Value::String(value) => host_text_bound(rule, value),
        Value::Number(value) => value.as_u64().is_none_or(|value| {
            value >= rule["minimum"].as_u64().unwrap_or(0)
                && value <= rule["maximum"].as_u64().unwrap_or(u64::MAX)
        }),
        Value::Array(values) => {
            values.len() as u64 >= rule["minItems"].as_u64().unwrap_or(0)
                && values.len() as u64 <= rule["maxItems"].as_u64().unwrap_or(u64::MAX)
                && values
                    .iter()
                    .all(|value| host_collection_field_bound(&rule["items"], value))
        }
        // Nested fields are bounded here; closedness stays with the DTO.
        Value::Object(fields) => fields.iter().all(|(name, value)| {
            rule["properties"]
                .get(name)
                .is_none_or(|rule| host_collection_field_bound(rule, value))
        }),
        _ => true, // Closed DTO decoding owns scalar types.
    }
}

fn host_result_schema(capability: &str) -> &'static Value {
    static REGISTRY: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
    let registry = REGISTRY.get_or_init(|| serde_json::from_str(include_str!(
        "../../../../../packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/registry.json"
    )).expect("embedded protocol registry"));
    let reference = registry["capabilities"]
        .as_array()
        .expect("protocol capabilities")
        .iter()
        .find(|entry| entry["capability"] == capability)
        .and_then(|entry| entry["resultSchemaRef"].as_str())
        .expect("Host result contract");
    let (document, pointer) = reference.split_once('#').expect("Host result reference");
    assert_eq!(document, "schemas/reverse-host.schema.json");
    reverse_host_schema()
        .pointer(pointer)
        .expect("Host result schema")
}

fn validate_host_result_fields(capability: &str, value: &Value) -> Result<(), String> {
    let fields = host_result_schema(capability)["properties"]
        .as_object()
        .expect("Host result fields");
    if fields.iter().any(|(name, rule)| {
        value
            .get(name)
            .is_some_and(|value| !host_collection_field_bound(rule, value))
    }) {
        return Err("reverse_host_result_invalid".into());
    }
    Ok(())
}

fn decode_structured_host_result<T: DeserializeOwned>(
    capability: &str,
    value: Value,
) -> Result<T, String> {
    if !crate::runtime_wire_schema::matches(
        reverse_host_schema(),
        host_result_schema(capability),
        &value,
    ) {
        return Err("reverse_host_result_invalid".into());
    }
    serde_json::from_value(value).map_err(|_| "reverse_host_result_invalid".to_owned())
}

fn decode_host_effect_batch(
    capability: &str,
    value: Value,
) -> Result<ReverseHostEffectBatchResultDto, String> {
    validate_host_result_fields(capability, &value)?;
    serde_json::from_value(value).map_err(|_| "reverse_host_result_invalid".to_owned())
}

fn decode_representative_image_host_result(
    value: Value,
) -> Result<RepresentativeImageHostResult, RepresentativeImageReadFailure> {
    if !crate::runtime_wire_schema::matches(
        reverse_host_schema(),
        host_result_schema("library.representative_image.read"),
        &value,
    ) {
        return Err(RepresentativeImageReadFailure::Invalid);
    }
    serde_json::from_value(value).map_err(|_| RepresentativeImageReadFailure::Invalid)
}

fn validate_host_item_fields(items: &[ReferenceHostItem]) -> Result<(), String> {
    let schema = reverse_host_schema();
    let fields = &schema["$defs"]["LibraryItem"]["properties"];
    let field = |name: &str| reverse_host_field_rule(&fields[name]);
    let strings = &schema["$defs"]["StringArray"];
    let integer = field("libraryId");
    if items.iter().any(|item| {
        item.library_id < integer["minimum"].as_i64().expect("Host library minimum")
            || item.library_id > integer["maximum"].as_i64().expect("Host library maximum")
            || !item
                .item_key
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric())
            || [
                ("paperRef", item.paper_ref.as_str()),
                ("itemKey", item.item_key.as_str()),
                ("itemType", item.item_type.as_str()),
                ("title", item.title.as_str()),
                ("year", item.year.as_str()),
                ("date", item.date.as_str()),
                ("doi", item.doi.as_str()),
                ("arxiv", item.arxiv.as_str()),
                ("isbn", item.isbn.as_str()),
                ("url", item.url.as_str()),
                ("citekey", item.citekey.as_str()),
                ("dateAdded", item.date_added.as_str()),
                ("updatedAt", item.updated_at.as_str()),
                ("metadataHash", item.metadata_hash.as_str()),
            ]
            .iter()
            .any(|(name, value)| !host_text_bound(field(name), value))
            || [&item.creators, &item.tags, &item.collections]
                .iter()
                .any(|values| {
                    values.len() as u64 > strings["maxItems"].as_u64().expect("Host list bound")
                        || values
                            .iter()
                            .any(|value| !host_text_bound(&strings["items"], value))
                })
    }) {
        return Err("reverse_host_result_invalid".into());
    }
    Ok(())
}

impl ReferenceHostPort for ReverseHostApplicationPort {
    fn list_items_page(
        &self,
        cursor: &str,
        limit: usize,
    ) -> Result<ReferenceHostItemsPage, String> {
        HostItemCollectionPort::list_items_page(self, cursor, limit)
    }

    fn get_items_by_ref(&self, paper_refs: &[String]) -> Result<ReferenceHostItemsByRef, String> {
        HostItemCollectionPort::get_items_by_ref(self, paper_refs)
    }

    fn scan_artifacts_page(
        &self,
        cursor: &str,
        limit: usize,
        paper_refs: &[String],
        artifact_types: &[&str],
    ) -> Result<ReferenceHostArtifactsPage, String> {
        decode_structured_host_result(
            "library.artifacts.scan_page",
            self.call(
                "library.artifacts.scan_page",
                serde_json::json!({
                    "cursor":cursor,
                    "limit":limit,
                    "paperRefs":paper_refs,
                    "artifactTypes":artifact_types,
                }),
            )?,
        )
    }

    fn artifact_readiness(
        &self,
        paper_refs: &[String],
        artifact_types: &[&str],
    ) -> Result<ReferenceHostArtifactReadiness, String> {
        decode_structured_host_result(
            "library.artifacts.readiness",
            self.call(
                "library.artifacts.readiness",
                serde_json::json!({
                    "paperRefs":paper_refs,
                    "artifactTypes":artifact_types,
                }),
            )?,
        )
    }

    fn read_artifact(
        &self,
        locator: &str,
        expected_hash: &str,
    ) -> Result<ReferenceHostArtifactRead, String> {
        decode_structured_host_result(
            "library.artifacts.read",
            self.call(
                "library.artifacts.read",
                serde_json::json!({"locator":locator,"expectedHash":expected_hash}),
            )?,
        )
    }
}

impl TopicDigestArtifactReadPort for ReverseHostApplicationPort {
    fn read(
        &self,
        locator: &str,
        expected_hash: &str,
    ) -> Result<TopicDigestArtifactReadResult, String> {
        decode_structured_host_result(
            "library.artifacts.read",
            self.call(
                "library.artifacts.read",
                serde_json::json!({"locator":locator,"expectedHash":expected_hash}),
            )?,
        )
    }
}

impl RepresentativeImageReadPort for ReverseHostApplicationPort {
    fn read(
        &self,
        library_id: i64,
        note_key: &str,
    ) -> Result<RepresentativeImageHostResult, RepresentativeImageReadFailure> {
        let result = self
            .call(
                "library.representative_image.read",
                serde_json::json!({"libraryId":library_id,"noteKey":note_key}),
            )
            .map_err(|_| RepresentativeImageReadFailure::Transport)?;
        decode_representative_image_host_result(result)
    }
}

impl TagHostEffectPort for ReverseHostApplicationPort {
    fn apply_batch(
        &self,
        effects: &[TagEffectRecord],
    ) -> Result<Vec<TagHostEffectReceipt>, String> {
        if effects.is_empty() || effects.len() > 100 {
            return Err("invalid_request".into());
        }
        let value = self.call(
            "effects.tags.apply_batch",
            serde_json::json!({
                "effects":effects.iter().map(|effect| serde_json::json!({
                    "effectId":effect.effect_id,
                    "action":"ensure_present",
                    "target":{"libraryId":effect.library_id,"itemKey":effect.item_key},
                    "tag":effect.tag,
                    "provenance":{"kind":"staged_tag_promotion"},
                    "precondition":{"target":"exists"},
                    "permission":{"scope":"synthesis.tags","reason":"promote_staged_tag"},
                })).collect::<Vec<_>>(),
            }),
        )?;
        let result = decode_host_effect_batch("effects.tags.apply_batch", value)?;
        if result.receipts.len() != effects.len() {
            return Err("reverse_host_result_invalid".into());
        }
        let expected = effects
            .iter()
            .map(|effect| effect.effect_id.as_str())
            .collect::<HashSet<_>>();
        let mut seen = HashSet::new();
        result
            .receipts
            .into_iter()
            .map(|receipt| {
                if !expected.contains(receipt.effect_id.as_str())
                    || !seen.insert(receipt.effect_id.clone())
                    || receipt.action != "ensure_present"
                {
                    return Err("reverse_host_result_invalid".into());
                }
                if !matches!(
                    receipt.status.as_str(),
                    "applied" | "already_satisfied" | "not_found" | "failed"
                ) || synthesis_protocol::unix_millis_from_utc_iso8601(&receipt.occurred_at)
                    .is_none()
                    || receipt.diagnostics.len() > 20
                {
                    return Err("reverse_host_result_invalid".into());
                }
                Ok(TagHostEffectReceipt {
                    effect_id: receipt.effect_id,
                    status: receipt.status,
                    occurred_at: receipt.occurred_at,
                    diagnostics: receipt.diagnostics,
                })
            })
            .collect()
    }
}

impl RelatedItemsHostEffectPort for ReverseHostApplicationPort {
    fn apply_batch(
        &self,
        effects: &[RelatedItemsHostEffect],
    ) -> Result<Vec<RelatedItemsHostReceipt>, String> {
        if effects.is_empty() || effects.len() > 25 {
            return Err("invalid_request".into());
        }
        let value = self.call(
            "effects.related_items.apply_batch",
            serde_json::json!({"effects":effects}),
        )?;
        let result = decode_host_effect_batch("effects.related_items.apply_batch", value)?;
        if result.receipts.len() != effects.len() {
            return Err("reverse_host_result_invalid".into());
        }
        let expected = effects
            .iter()
            .map(|effect| (effect.effect_id.as_str(), effect.action.as_str()))
            .collect::<BTreeMap<_, _>>();
        let mut seen = HashSet::new();
        result
            .receipts
            .into_iter()
            .map(|receipt| {
                if expected.get(receipt.effect_id.as_str()) != Some(&receipt.action.as_str())
                    || !seen.insert(receipt.effect_id.clone())
                    || !matches!(
                        receipt.status.as_str(),
                        "applied" | "already_satisfied" | "not_found" | "failed"
                    )
                    || synthesis_protocol::unix_millis_from_utc_iso8601(&receipt.occurred_at)
                        .is_none()
                    || receipt.diagnostics.len() > 20
                {
                    return Err("reverse_host_result_invalid".into());
                }
                Ok(RelatedItemsHostReceipt {
                    effect_id: receipt.effect_id,
                    action: receipt.action,
                    status: receipt.status,
                    occurred_at: receipt.occurred_at,
                    diagnostics: receipt.diagnostics,
                })
            })
            .collect()
    }
}

impl TagLegacyBindingResolverPort for ReverseHostApplicationPort {
    fn resolve(
        &self,
        library_id: i64,
        item_ids: &[i64],
    ) -> Result<TagLegacyBindingResolution, String> {
        if library_id <= 0
            || item_ids.is_empty()
            || item_ids.len() > 100
            || item_ids.iter().any(|item_id| *item_id <= 0)
            || item_ids.iter().copied().collect::<HashSet<_>>().len() != item_ids.len()
        {
            return Err("invalid_request".into());
        }
        let result: ReverseHostBindingResolutionDto = decode_structured_host_result(
            "effects.staged_tag_binding.resolve",
            self.call(
                "effects.staged_tag_binding.resolve",
                serde_json::json!({"libraryId":library_id,"itemIds":item_ids}),
            )?,
        )?;
        if result.diagnostics.len() > 20 {
            return Err("reverse_host_result_invalid".into());
        }
        let requested = item_ids.iter().copied().collect::<HashSet<_>>();
        let mut partition = HashSet::new();
        let resolved = result
            .resolved
            .into_iter()
            .map(|entry| {
                if !requested.contains(&entry.item_id)
                    || !partition.insert(entry.item_id)
                    || entry.r#ref.library_id != library_id
                    || entry.r#ref.item_key.is_empty()
                    || entry.r#ref.item_key.len() > 128
                    || !entry
                        .r#ref
                        .item_key
                        .bytes()
                        .all(|byte| byte.is_ascii_alphanumeric())
                {
                    return Err("reverse_host_result_invalid".into());
                }
                Ok((
                    entry.item_id,
                    TagParentBinding {
                        library_id: entry.r#ref.library_id,
                        item_key: entry.r#ref.item_key,
                    },
                ))
            })
            .collect::<Result<Vec<_>, String>>()?;
        let missing_item_ids = result
            .missing_item_ids
            .into_iter()
            .map(|item_id| {
                if requested.contains(&item_id) && partition.insert(item_id) {
                    Ok(item_id)
                } else {
                    Err("reverse_host_result_invalid".to_owned())
                }
            })
            .collect::<Result<Vec<_>, _>>()?;
        if partition != requested {
            return Err("reverse_host_result_invalid".into());
        }
        Ok(TagLegacyBindingResolution {
            resolved,
            missing_item_ids,
            diagnostics: result.diagnostics,
        })
    }
}

impl WebDavHostPort for ReverseHostApplicationPort {
    fn describe(&self) -> Result<WebDavHostDescription, String> {
        decode_structured_host_result(
            "webdav.describe",
            self.call("webdav.describe", serde_json::json!({}))?,
        )
    }

    fn read_text(&self, path: &str) -> Result<WebDavReadResult, String> {
        decode_structured_host_result(
            "webdav.read_text",
            self.call("webdav.read_text", serde_json::json!({"path":path}))?,
        )
    }

    fn ensure_collection(&self, path: &str) -> Result<WebDavWriteResult, String> {
        decode_structured_host_result(
            "webdav.ensure_collection",
            self.call("webdav.ensure_collection", serde_json::json!({"path":path}))?,
        )
    }

    fn write_text(
        &self,
        path: &str,
        text: &str,
        if_match: Option<&str>,
    ) -> Result<WebDavWriteResult, String> {
        let mut request = serde_json::json!({"path":path,"text":text});
        if let Some(if_match) = if_match {
            request["ifMatch"] = Value::String(if_match.to_owned());
        }
        decode_structured_host_result(
            "webdav.write_text",
            self.call("webdav.write_text", request)?,
        )
    }
}

struct NativeStructuredArtifactPort {
    compute: Arc<NativeComputePool>,
}

impl synthesis_application::StructuredArtifactPort for NativeStructuredArtifactPort {
    fn validate_manifest(&self, manifest: &Value) -> Result<(), String> {
        self.compute
            .run_direct(
                crate::runtime_worker_pool::WorkerOperation::TopicManifestValidate,
                serde_json::json!({
                    "contractVersion":synthesis_topic_structured_artifact::CONTRACT_VERSION,
                    "algorithmVersion":synthesis_topic_structured_artifact::MANIFEST_VALIDATION_VERSION,
                    "manifest":manifest,
                }),
            )
            .and_then(|result: Value| {
                if result.get("ok").and_then(Value::as_bool) == Some(true) {
                    Ok(())
                } else {
                    Err("invalid_request".into())
                }
            })
    }

    fn assemble_artifact(
        &self,
        manifest: &Value,
        sections: &std::collections::BTreeMap<String, Value>,
    ) -> Result<Value, String> {
        self.compute
            .run_direct::<_, Value>(
                crate::runtime_worker_pool::WorkerOperation::TopicArtifactAssemble,
                serde_json::json!({
                    "contractVersion":synthesis_topic_structured_artifact::CONTRACT_VERSION,
                    "algorithmVersion":synthesis_topic_structured_artifact::ARTIFACT_ASSEMBLY_VERSION,
                    "manifest":manifest,
                    "sections":sections,
                }),
            )?
            .get("artifact")
            .cloned()
            .ok_or_else(|| "worker_result_invalid".into())
    }

    fn validate_artifact(&self, artifact: &Value, language: &str) -> Result<(), String> {
        static TOPIC_SCHEMA: std::sync::OnceLock<Value> = std::sync::OnceLock::new();
        let schema = TOPIC_SCHEMA.get_or_init(|| serde_json::from_str(include_str!(
            "../../../../../packages/synthesis-contracts/contract-set/synthesis-sidecar-protocol-v1/schemas/topic-domain.schema.json"
        )).expect("embedded Topic domain contract"));
        // Validate shared consumer structures before the application promotes them.
        for field in ["summary", "coverage", "source_papers"] {
            if let Some(value) = artifact.get(field)
                && !crate::runtime_wire_schema::matches(
                    schema,
                    &schema["$defs"]["TopicArtifact"]["properties"][field],
                    value,
                )
            {
                return Err("invalid_request".into());
            }
        }
        self.compute
            .run_direct(
                crate::runtime_worker_pool::WorkerOperation::TopicArtifactValidate,
                serde_json::json!({
                    "contractVersion":synthesis_topic_structured_artifact::CONTRACT_VERSION,
                    "algorithmVersion":synthesis_topic_structured_artifact::ARTIFACT_VALIDATION_VERSION,
                    "expectedLanguage":language,
                    "artifact":artifact,
                }),
            )
            .and_then(|result: Value| {
                if result.get("ok").and_then(Value::as_bool) == Some(true) {
                    Ok(())
                } else {
                    Err("invalid_request".into())
                }
            })
    }

    fn apply_section_patch(
        &self,
        current: &synthesis_canonical_store::CanonicalTopicView,
        patch_manifest: &Value,
        changed_sections: &std::collections::BTreeMap<String, Value>,
    ) -> Result<synthesis_application::PatchOutput, String> {
        let result: Value = self.compute.run_direct(
            crate::runtime_worker_pool::WorkerOperation::TopicSectionPatch,
            serde_json::json!({
                "contractVersion":synthesis_topic_structured_artifact::CONTRACT_VERSION,
                "algorithmVersion":synthesis_topic_structured_artifact::SECTION_PATCH_VERSION,
                "currentManifest":current.manifest,
                "currentSections":current.sections,
                "patchManifest":patch_manifest,
                "changedSections":changed_sections,
            }),
        )?;
        let object = result
            .as_object()
            .ok_or_else(|| "worker_result_invalid".to_owned())?;
        let sections = serde_json::from_value(
            object
                .get("sections")
                .cloned()
                .ok_or_else(|| "worker_result_invalid".to_owned())?,
        )
        .map_err(|_| "worker_result_invalid".to_owned())?;
        let mismatches = serde_json::from_value(
            object
                .get("mismatches")
                .cloned()
                .unwrap_or_else(|| Value::Array(Vec::new())),
        )
        .map_err(|_| "worker_result_invalid".to_owned())?;
        Ok(synthesis_application::PatchOutput {
            sections,
            mismatches,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runtime_contract::ProductionReverseHost;
    use synthesis_application::reference_matching::ReferenceHostCandidate;
    use synthesis_repository::{
        CanonicalReferenceRecord, RawReferenceRecord, ReferenceRedirectFactRecord,
        TopicGraphEdgeRecord, TopicGraphNodeRecord,
    };

    fn concept_snapshot() -> synthesis_repository::ConceptKbReplacement {
        synthesis_repository::ConceptKbReplacement {
            state: synthesis_repository::ConceptApplicationStateRecord {
                manifest_hash: format!("sha256:{}", "a".repeat(64)),
                ..synthesis_repository::ConceptApplicationStateRecord::default()
            },
            concepts: vec![ConceptRecord {
                concept_id: "concept:graph".into(),
                label: "Knowledge Graph".into(),
                aliases_json: "[\"KG\"]".into(),
                concept_type: "method".into(),
                domain: "test".into(),
                status: "active".into(),
                short_definition: "Graph structured knowledge".into(),
                sense_ids_json: "[\"sense:graph\"]".into(),
                created_at: "fixed".into(),
                updated_at: "fixed".into(),
                ..ConceptRecord::default()
            }],
            senses: vec![ConceptSenseRecord {
                sense_id: "sense:graph".into(),
                concept_id: "concept:graph".into(),
                label: "Graph sense".into(),
                confidence: "high".into(),
                evidence_json: "[]".into(),
                created_at: "fixed".into(),
                updated_at: "fixed".into(),
                ..ConceptSenseRecord::default()
            }],
            aliases: vec![ConceptAliasRecord {
                alias_id: "alias:kg".into(),
                alias: "KG".into(),
                normalized: "kg".into(),
                concept_id: "concept:graph".into(),
                sense_id: "sense:graph".into(),
                status: "active".into(),
                confidence: "high".into(),
                created_at: "fixed".into(),
                updated_at: "fixed".into(),
            }],
            ..synthesis_repository::ConceptKbReplacement::default()
        }
    }

    fn topic_graph_snapshot() -> TopicGraphReplacement {
        TopicGraphReplacement {
            state: synthesis_repository::TopicGraphApplicationStateRecord {
                manifest_hash: format!("sha256:{}", "b".repeat(64)),
                ..synthesis_repository::TopicGraphApplicationStateRecord::default()
            },
            nodes: vec![
                TopicGraphNodeRecord {
                    topic_id: "topic:root".into(),
                    title: "Root".into(),
                    definition_status: "has_synthesis".into(),
                    is_root: 1,
                    ..TopicGraphNodeRecord::default()
                },
                TopicGraphNodeRecord {
                    topic_id: "topic:child".into(),
                    title: "Child".into(),
                    definition_status: "placeholder".into(),
                    ..TopicGraphNodeRecord::default()
                },
                TopicGraphNodeRecord {
                    topic_id: "topic:placed".into(),
                    title: "Placed".into(),
                    definition_status: "placeholder".into(),
                    level: "normal".into(),
                    ..TopicGraphNodeRecord::default()
                },
            ],
            edges: vec![TopicGraphEdgeRecord {
                edge_id: "edge:root-child".into(),
                source_topic_id: "topic:root".into(),
                target_topic_id: "topic:child".into(),
                relation: "broader_than".into(),
                status: "confirmed".into(),
                ..TopicGraphEdgeRecord::default()
            }],
            reviews: Vec::new(),
        }
    }

    #[test]
    fn concept_index_and_query_requests_reach_the_worker_contract() {
        let snapshot = concept_snapshot();
        let canceled = AtomicBool::new(false);
        let index = synthesis_concept_kb::compute(
            synthesis_protocol::CONCEPT_KB_INDEX_OPERATION,
            concept_kb_worker_index_request(&snapshot).expect("index request"),
            &canceled,
        )
        .expect("concept index worker");
        assert_eq!(index["schemaVersion"], "1.0.0");
        assert_eq!(index["search"][0]["conceptId"], "concept:graph");
        assert_eq!(index["overlayEntries"][0]["alias"], "KG");

        let query = synthesis_concept_kb::compute(
            synthesis_protocol::CONCEPT_KB_QUERY_OPERATION,
            concept_kb_worker_query_request(&snapshot, &json!(["KG", "Knowledge Graph"]))
                .expect("query request"),
            &canceled,
        )
        .expect("concept query worker");
        let matches = query["matches"].as_array().expect("query matches");
        assert_eq!(matches[0]["aliasMatches"][0]["aliasId"], "alias:kg");
        assert_eq!(matches[0]["aliasMatches"][0]["conceptId"], "concept:graph");
        assert_eq!(matches[0]["senseIds"], json!(["sense:graph"]));
        assert_eq!(matches[0]["ambiguous"], false);
        assert_eq!(matches[1]["exactConceptIds"], json!(["concept:graph"]));
        assert_eq!(matches[1]["senseIds"], json!(["sense:graph"]));
    }

    #[test]
    fn topic_graph_index_request_reports_roots_and_unplaced_nodes() {
        let canceled = AtomicBool::new(false);
        let result = synthesis_topic_graph::compute(
            topic_graph_worker_index_request(&topic_graph_snapshot()),
            &canceled,
        )
        .expect("topic graph worker");
        assert_eq!(result["roots"], json!(["topic:root"]));
        assert_eq!(result["unplaced"], json!(["topic:placed"]));
    }

    #[test]
    fn reverse_host_dtos_reject_unknown_nested_fields() {
        let valid = json!({
            "receipts": [{
                "effectId": "effect:1",
                "action": "ensure_present",
                "status": "applied",
                "occurredAt": "2026-08-12T00:00:00.000Z",
                "diagnostics": [{"code":"ok","severity":"info"}],
            }],
        });
        assert!(serde_json::from_value::<ReverseHostEffectBatchResultDto>(valid).is_ok());
        let invalid = json!({
            "receipts": [{
                "effectId": "effect:1",
                "action": "ensure_present",
                "status": "applied",
                "occurredAt": "2026-08-12T00:00:00.000Z",
                "diagnostics": [{"code":"ok","severity":"info","ignored":true}],
            }],
        });
        assert!(serde_json::from_value::<ReverseHostEffectBatchResultDto>(invalid).is_err());

        let (Ok(cases_path), Ok(results_path)) = (
            std::env::var("SYNTHESIS_HOST_ITEMS_CODEC_CASES"),
            std::env::var("SYNTHESIS_HOST_ITEMS_CODEC_RESULTS"),
        ) else {
            return;
        };
        let cases: Vec<Value> = serde_json::from_slice(
            &std::fs::read(cases_path).expect("read Host items codec cases"),
        )
        .expect("Host items codec cases must be a JSON array");
        assert!(!cases.is_empty(), "Host items codec cases must be nonempty");
        assert!(cases.iter().any(|case| case["valid"] == true));
        assert!(cases.iter().any(|case| case["valid"] == false));

        let mut results = Vec::with_capacity(cases.len());
        for case in &cases {
            let id = case["id"].clone();
            let capability = case["capability"]
                .as_str()
                .expect("case capability must be a string");
            assert!(matches!(
                capability,
                "library.items.list_page" | "library.items.get_by_ref"
            ));
            let value = case["value"].clone();
            let (listener, port) = host_items_test_peer(value);
            let mut config = host_items_test_config();
            config.reverse_host.port = port;
            let host = ReverseHostApplicationPort {
                config: Some(Arc::new(config)),
                service_instance_id: "host-items-codec-test".into(),
            };
            let outcome = match capability {
                "library.items.list_page" => {
                    HostItemCollectionPort::list_items_page(&host, "", 25).map(|_| ())
                }
                "library.items.get_by_ref" => {
                    HostItemCollectionPort::get_items_by_ref(&host, &[]).map(|_| ())
                }
                _ => unreachable!(),
            };
            let accepted = outcome.is_ok();
            let reason = outcome.err();
            listener.join().expect("Host test peer should finish");
            results.push(if let Some(reason) = reason {
                json!({"id":id,"accepted":accepted,"reason":reason})
            } else {
                json!({"id":id,"accepted":accepted})
            });
        }
        std::fs::write(
            results_path,
            serde_json::to_vec(&results).expect("serialize Host items codec results"),
        )
        .expect("write Host items codec results");
        for (case, result) in cases.iter().zip(&results) {
            assert_eq!(result["accepted"], case["valid"], "case {}", case["id"]);
            if case["valid"] == false {
                assert_eq!(
                    result["reason"], "reverse_host_result_invalid",
                    "case {}",
                    case["id"]
                );
            }
        }
    }

    fn host_effect_codec_outcomes(cases: &[Value]) -> Vec<Value> {
        cases
            .iter()
            .map(|case| {
                let capability = case["capability"]
                    .as_str()
                    .expect("case capability must be a string");
                assert!(
                    matches!(
                        capability,
                        "effects.tags.apply_batch" | "effects.related_items.apply_batch"
                    ),
                    "unexpected Host effect capability {capability}"
                );
                match decode_host_effect_batch(capability, case["value"].clone()) {
                    Ok(_) => json!({"id":case["id"],"accepted":true}),
                    Err(reason) => json!({"id":case["id"],"accepted":false,"reason":reason}),
                }
            })
            .collect()
    }

    fn assert_host_effect_codec_cases(cases: &[Value], results: &[Value]) {
        let mut mismatches = Vec::new();
        for (case, result) in cases.iter().zip(results) {
            if result["id"] != case["id"]
                || result["accepted"] != case["valid"]
                || (case["valid"] == false && result["reason"] != "reverse_host_result_invalid")
            {
                mismatches.push(case["id"].clone());
            }
        }
        assert!(
            mismatches.is_empty(),
            "Host effect codec mismatches: {mismatches:?}"
        );
    }

    #[test]
    fn reverse_host_effect_batch_codec_follows_shared_schema() {
        let long_message = "m".repeat(4097);
        let mut cases = vec![
            json!({"id":"tags-applied","capability":"effects.tags.apply_batch","valid":true,
            "value":{"receipts":[{
                "effectId":"effect:1","action":"ensure_present","status":"already_satisfied",
                "occurredAt":"2026-08-12T00:00:00.000Z",
                "diagnostics":[{"code":"staged_tag_promoted","severity":"info","message":"done"}],
            }]}}),
            json!({"id":"related-applied","capability":"effects.related_items.apply_batch","valid":true,
            "value":{"receipts":[{
                "effectId":"effect:2","action":"ensure_absent","status":"applied",
                "occurredAt":"2026-08-12T00:00:00.000Z","diagnostics":[],
            }]}}),
            json!({"id":"tags-status-enum","capability":"effects.tags.apply_batch","valid":false,
            "value":{"receipts":[{
                "effectId":"effect:1","action":"ensure_present","status":"skipped",
                "occurredAt":"2026-08-12T00:00:00.000Z","diagnostics":[],
            }]}}),
            json!({"id":"related-action-enum","capability":"effects.related_items.apply_batch","valid":false,
            "value":{"receipts":[{
                "effectId":"effect:2","action":"toggle","status":"applied",
                "occurredAt":"2026-08-12T00:00:00.000Z","diagnostics":[],
            }]}}),
            json!({"id":"tags-effect-id-length","capability":"effects.tags.apply_batch","valid":false,
            "value":{"receipts":[{
                "effectId":"","action":"ensure_present","status":"applied",
                "occurredAt":"2026-08-12T00:00:00.000Z","diagnostics":[],
            }]}}),
            json!({"id":"tags-diagnostic-severity-enum","capability":"effects.tags.apply_batch","valid":false,
            "value":{"receipts":[{
                "effectId":"effect:1","action":"ensure_present","status":"applied",
                "occurredAt":"2026-08-12T00:00:00.000Z",
                "diagnostics":[{"code":"staged_tag_promoted","severity":"verbose"}],
            }]}}),
            json!({"id":"tags-diagnostic-message-length","capability":"effects.tags.apply_batch","valid":false,
            "value":{"receipts":[{
                "effectId":"effect:1","action":"ensure_present","status":"applied",
                "occurredAt":"2026-08-12T00:00:00.000Z",
                "diagnostics":[{
                    "code":"staged_tag_promoted","severity":"info",
                    "message":long_message,
                }],
            }]}}),
            json!({"id":"tags-diagnostic-field-text","capability":"effects.tags.apply_batch","valid":false,
            "value":{"receipts":[{
                "effectId":"effect:1","action":"ensure_present","status":"applied",
                "occurredAt":"2026-08-12T00:00:00.000Z",
                "diagnostics":[{"code":"staged_tag_promoted","severity":"info","field":""}],
            }]}}),
            json!({"id":"tags-null-diagnostics","capability":"effects.tags.apply_batch","valid":false,
            "value":{"receipts":[{
                "effectId":"effect:1","action":"ensure_present","status":"applied",
                "occurredAt":"2026-08-12T00:00:00.000Z","diagnostics":null,
            }]}}),
            json!({"id":"tags-unknown-diagnostic-field","capability":"effects.tags.apply_batch","valid":false,
            "value":{"receipts":[{
                "effectId":"effect:1","action":"ensure_present","status":"applied",
                "occurredAt":"2026-08-12T00:00:00.000Z",
                "diagnostics":[{"code":"staged_tag_promoted","severity":"info","attempt":1}],
            }]}}),
        ];
        let receipt = json!({
            "effectId":"effect:1","action":"ensure_present","status":"applied",
            "occurredAt":"2026-08-12T00:00:00.000Z","diagnostics":[],
        });
        for (id, capability, count) in [
            ("tags-receipts-over-limit", "effects.tags.apply_batch", 101),
            (
                "related-receipts-over-limit",
                "effects.related_items.apply_batch",
                51,
            ),
        ] {
            cases.push(json!({"id":id,"capability":capability,"valid":false,
                "value":{"receipts":vec![receipt.clone();count]}}));
        }

        let results = host_effect_codec_outcomes(&cases);
        assert_host_effect_codec_cases(&cases, &results);

        let (Ok(cases_path), Ok(results_path)) = (
            std::env::var("SYNTHESIS_HOST_EFFECT_CODEC_CASES"),
            std::env::var("SYNTHESIS_HOST_EFFECT_CODEC_RESULTS"),
        ) else {
            return;
        };
        let cases: Vec<Value> = serde_json::from_slice(
            &std::fs::read(cases_path).expect("read Host effect codec cases"),
        )
        .expect("Host effect codec cases must be a JSON array");
        assert!(
            !cases.is_empty(),
            "Host effect codec cases must be nonempty"
        );
        assert!(cases.iter().any(|case| case["valid"] == true));
        assert!(cases.iter().any(|case| case["valid"] == false));
        let results = host_effect_codec_outcomes(&cases);
        std::fs::write(
            results_path,
            serde_json::to_vec(&results).expect("serialize Host effect codec results"),
        )
        .expect("write Host effect codec results");
        assert_host_effect_codec_cases(&cases, &results);
    }

    fn webdav_codec_verdict(case: &Value) -> Value {
        let capability = case["capability"]
            .as_str()
            .expect("case capability must be a string");
        assert!(
            matches!(
                capability,
                "webdav.describe"
                    | "webdav.read_text"
                    | "webdav.write_text"
                    | "webdav.ensure_collection"
            ),
            "unexpected Host WebDAV capability {capability}"
        );
        let (listener, port) = host_items_test_peer(case["value"].clone());
        let mut config = host_items_test_config();
        config.reverse_host.port = port;
        let host = ReverseHostApplicationPort {
            config: Some(Arc::new(config)),
            service_instance_id: "host-webdav-codec-test".into(),
        };
        let outcome = match capability {
            "webdav.describe" => WebDavHostPort::describe(&host).map(|_| ()),
            "webdav.read_text" => {
                WebDavHostPort::read_text(&host, "synthesis/bundle.json").map(|_| ())
            }
            "webdav.write_text" => {
                WebDavHostPort::write_text(&host, "synthesis/bundle.json", "{}", None).map(|_| ())
            }
            "webdav.ensure_collection" => {
                WebDavHostPort::ensure_collection(&host, "synthesis/bundle").map(|_| ())
            }
            _ => unreachable!(),
        };
        let accepted = outcome.is_ok();
        let reason = outcome.err();
        listener.join().expect("Host test peer should finish");
        if let Some(reason) = reason {
            json!({"id":case["id"],"accepted":accepted,"reason":reason})
        } else {
            json!({"id":case["id"],"accepted":accepted})
        }
    }

    #[test]
    fn representative_image_result_enforces_the_closed_wire_contract() {
        let available = json!({"status":"available","attachmentKey":"IMAGE001","mimeType":"image/png","contentBase64":"aGVsbG8=","alt":"","caption":"","compressedBytes":5,"diagnostics":[]});
        let mut cases = vec![
            (available.clone(), true),
            (json!({"status":"absent","diagnostics":[]}), true),
        ];
        for (field, value) in [
            ("sourceKind", Value::Null),
            ("attachmentKey", json!("invalid-key")),
            ("alt", json!("x".repeat(4097))),
            ("width", json!(0)),
            ("compressedBytes", json!(9_007_199_254_740_992u64)),
            ("diagnostics", json!(vec!["invalid"; 21])),
        ] {
            let mut invalid = available.clone();
            invalid[field] = value;
            cases.push((invalid, false));
        }
        for (value, accepted) in cases {
            let (peer, port) = host_items_test_peer(value);
            let mut config = host_items_test_config();
            config.reverse_host.port = port;
            let host = ReverseHostApplicationPort {
                config: Some(Arc::new(config)),
                service_instance_id: "image-codec".into(),
            };
            let outcome = RepresentativeImageReadPort::read(&host, 1, "NOTE001");
            peer.join().unwrap();
            assert_eq!(outcome.is_ok(), accepted);
        }
        let (Ok(cases_path), Ok(results_path)) = (
            std::env::var("SYNTHESIS_IMAGE_CODEC_CASES"),
            std::env::var("SYNTHESIS_IMAGE_CODEC_RESULTS"),
        ) else {
            return;
        };
        let cases: Vec<Value> =
            serde_json::from_slice(&std::fs::read(cases_path).unwrap()).unwrap();
        assert!(!cases.is_empty());
        let outcomes = cases.iter().map(|case| {
            let result = decode_representative_image_host_result(case["value"].clone());
            json!({"id":case["id"],"accepted":result.is_ok(),"reason":result.err().map(|_| "representative_image_host_result_invalid")})
        }).collect::<Vec<_>>();
        std::fs::write(results_path, serde_json::to_vec(&outcomes).unwrap()).unwrap();
        for (case, outcome) in cases.iter().zip(&outcomes) {
            assert_eq!(outcome["accepted"], case["valid"], "{}", case["id"]);
        }
    }

    #[test]
    fn artifact_host_results_follow_shared_schema() {
        let read = json!({"status":"available","referencesBasis":format!("sha256:{}", "a".repeat(64)),"content":{"kind":"json","value":null},"diagnostics":[]});
        assert!(
            decode_structured_host_result::<ReferenceHostArtifactRead>(
                "library.artifacts.read",
                read.clone()
            )
            .is_ok()
        );
        assert!(
            decode_structured_host_result::<TopicDigestArtifactReadResult>(
                "library.artifacts.read",
                read
            )
            .is_ok()
        );
        let descriptor = json!({"paperRef":"1:ITEM1","artifactType":"references","payloadType":"references-json","status":"available","locator":"fixture","payloadHash":"hash","diagnostics":[]});
        let scan = json!({"cursor":"","nextCursor":"","hasMore":false,"returned":1,"limit":100,"artifacts":[descriptor.clone()]});
        let mut cases = vec![("library.artifacts.scan_page", scan.clone(), true)];
        for (field, value) in [
            ("artifactType", json!("unsupported_kind")),
            ("estimatedSize", json!(9_007_199_254_740_992u64)),
            ("payloadHash", json!("x".repeat(129))),
            (
                "literatureQuality",
                json!({"status":"missing","quality_prior":0,"diagnostics":[]}),
            ),
        ] {
            let mut value_scan = scan.clone();
            value_scan["artifacts"][0][field] = value;
            cases.push(("library.artifacts.scan_page", value_scan, false));
        }
        let mut score = descriptor.clone();
        score["artifactType"] = json!("literature_score");
        cases.push((
            "library.artifacts.readiness",
            json!({"artifacts":[score]}),
            false,
        ));
        cases.push((
            "library.artifacts.read",
            json!({"status":"available","content":{"kind":"json"},"diagnostics":[]}),
            false,
        ));
        for (capability, value, accepted) in cases {
            let (peer, port) = host_items_test_peer(value);
            let mut config = host_items_test_config();
            config.reverse_host.port = port;
            let host = ReverseHostApplicationPort {
                config: Some(Arc::new(config)),
                service_instance_id: "artifact-codec".into(),
            };
            let outcome = match capability {
                "library.artifacts.scan_page" => {
                    ReferenceHostPort::scan_artifacts_page(&host, "", 100, &[], &[]).map(|_| ())
                }
                "library.artifacts.readiness" => {
                    ReferenceHostPort::artifact_readiness(&host, &[], &[]).map(|_| ())
                }
                "library.artifacts.read" => {
                    ReferenceHostPort::read_artifact(&host, "fixture", "hash").map(|_| ())
                }
                _ => unreachable!(),
            };
            peer.join().unwrap();
            assert_eq!(outcome.is_ok(), accepted, "{capability}");
        }
        let (Ok(cases_path), Ok(results_path)) = (
            std::env::var("SYNTHESIS_ARTIFACT_CODEC_CASES"),
            std::env::var("SYNTHESIS_ARTIFACT_CODEC_RESULTS"),
        ) else {
            return;
        };
        let cases: Vec<Value> =
            serde_json::from_slice(&std::fs::read(cases_path).expect("artifact cases"))
                .expect("artifact cases array");
        assert!(!cases.is_empty());
        let results: Vec<Value> = cases
            .iter()
            .map(|case| {
                let capability = case["capability"].as_str().expect("artifact capability");
                let value = case["value"].clone();
                let (outcome, predicate) = crate::runtime_wire_schema::with_schema_probe(case, || match capability {
                    "library.artifacts.scan_page" => decode_structured_host_result::<
                        ReferenceHostArtifactsPage,
                    >(capability, value)
                    .map(|_| ()),
                    "library.artifacts.readiness" => decode_structured_host_result::<
                        ReferenceHostArtifactReadiness,
                    >(capability, value)
                    .map(|_| ()),
                    "library.artifacts.read" => {
                        let reference = decode_structured_host_result::<ReferenceHostArtifactRead>(
                            capability,
                            value.clone(),
                        )
                        .map(|_| ());
                        let topic = decode_structured_host_result::<TopicDigestArtifactReadResult>(
                            capability, value,
                        )
                        .map(|_| ());
                        if reference != topic {
                            Err("artifact_decoder_disagreement".into())
                        } else {
                            reference
                        }
                    }
                    _ => panic!("unexpected artifact capability"),
                });
                json!({"id":case["id"],"accepted":outcome.is_ok(),"reason":outcome.err(),"predicateAccepted":predicate})
            })
            .collect();
        std::fs::write(results_path, serde_json::to_vec(&results).unwrap()).unwrap();
        for (case, result) in cases.iter().zip(results) {
            assert_eq!(
                result["accepted"], case["valid"],
                "artifact case {}: {}",
                case["id"], result["reason"]
            );
            if case["valid"] == false {
                assert_eq!(
                    result["reason"], "reverse_host_result_invalid",
                    "artifact case {}",
                    case["id"]
                );
            }
        }
    }

    #[test]
    fn tag_host_results_use_the_closed_wire_contract() {
        let state = json!({"target":{"libraryId":1,"itemKey":"ITEM1"},"revision":"fixture","tagDigest":"a".repeat(64)});
        for (value, accepted) in [
            (json!({"states":[state.clone()]}), true),
            (json!({"states":vec![state.clone();501]}), false),
            (
                json!({"states":[{"target":{"libraryId":1,"itemKey":"ITEM1"},"revision":"fixture","tagDigest":"invalid"}]}),
                false,
            ),
        ] {
            let (peer, port) = host_items_test_peer(value);
            let mut config = host_items_test_config();
            config.reverse_host.port = port;
            let host = ReverseHostApplicationPort {
                config: Some(Arc::new(config)),
                service_instance_id: "tag-state-codec".into(),
            };
            let outcome = TagAuditFreshStatePort::read(&host, &[]);
            peer.join().unwrap();
            assert_eq!(outcome.is_ok(), accepted);
        }
        let (Ok(cases_path), Ok(results_path)) = (
            std::env::var("SYNTHESIS_TAG_HOST_CODEC_CASES"),
            std::env::var("SYNTHESIS_TAG_HOST_CODEC_RESULTS"),
        ) else {
            return;
        };
        let cases: Vec<Value> =
            serde_json::from_slice(&std::fs::read(cases_path).unwrap()).unwrap();
        let results: Vec<Value> = cases
            .iter()
            .map(|case| {
                let capability = case["capability"].as_str().unwrap();
                let outcome = match capability {
                    "library.items.get_audit_state" => decode_structured_host_result::<
                        ReverseHostTagAuditStatesDto,
                    >(
                        capability, case["value"].clone()
                    )
                    .map(|_| ()),
                    "effects.staged_tag_binding.resolve" => decode_structured_host_result::<
                        ReverseHostBindingResolutionDto,
                    >(
                        capability, case["value"].clone()
                    )
                    .map(|_| ()),
                    _ => panic!("unexpected Tag Host capability"),
                };
                json!({"id":case["id"],"accepted":outcome.is_ok(),"reason":outcome.err()})
            })
            .collect();
        std::fs::write(results_path, serde_json::to_vec(&results).unwrap()).unwrap();
        for (case, result) in cases.iter().zip(results) {
            assert_eq!(
                result["accepted"], case["valid"],
                "Tag Host case {}",
                case["id"]
            );
        }
    }

    #[test]
    fn evidence_host_results_enforce_the_closed_wire_contract() {
        let page = json!({"scope":{"libraryIds":[1]},"descriptors":[],"nextCursor":null,"hasMore":false,"issues":[]});
        let mut invalid = page.clone();
        invalid["unexpected"] = json!(true);
        for (value, accepted) in [(page, true), (invalid, false)] {
            let (peer, port) = host_items_test_peer(value);
            let mut config = host_items_test_config();
            config.reverse_host.port = port;
            let host = ReverseHostApplicationPort {
                config: Some(Arc::new(config)),
                service_instance_id: "evidence-codec".into(),
            };
            let result = synthesis_application::evidence_search::EvidenceSourcePort::list_sources(
                &host,
                json!({"scope":{"libraryIds":[1]},"limit":100}),
            );
            peer.join().unwrap();
            assert_eq!(result.is_ok(), accepted);
        }
        let (Ok(cases_path), Ok(results_path)) = (
            std::env::var("SYNTHESIS_EVIDENCE_HOST_CODEC_CASES"),
            std::env::var("SYNTHESIS_EVIDENCE_HOST_CODEC_RESULTS"),
        ) else {
            return;
        };
        let cases: Vec<Value> =
            serde_json::from_slice(&std::fs::read(cases_path).unwrap()).unwrap();
        assert!(!cases.is_empty());
        let results: Vec<Value> = cases
            .iter()
            .map(|case| {
                let (outcome, predicate) = crate::runtime_wire_schema::with_schema_probe(case, || decode_evidence_host_result(
                    case["capability"].as_str().unwrap(),
                    case["value"].clone(),
                ));
                json!({"id":case["id"],"accepted":outcome.is_ok(),"reason":outcome.err(),"predicateAccepted":predicate})
            })
            .collect();
        std::fs::write(results_path, serde_json::to_vec(&results).unwrap()).unwrap();
        for (case, result) in cases.iter().zip(results) {
            assert_eq!(
                result["accepted"], case["valid"],
                "Evidence Host case {}",
                case["id"]
            );
        }
    }

    #[test]
    fn embedding_host_results_enforce_the_closed_wire_contract() {
        use synthesis_application::retrieval::RetrievalEmbeddingPort;
        let identity =
            json!({"modelId":"fixture","dimensions":2,"queryPrefix":"","documentPrefix":""});
        for (capability, valid) in [
            (
                "retrieval.embedding.describe",
                json!({"enabled":true,"identity":identity}),
            ),
            (
                "retrieval.embedding.encode",
                json!({"identity":identity,"vectors":[[1,0]]}),
            ),
        ] {
            let mut invalid = valid.clone();
            invalid["unexpected"] = json!(true);
            for (value, accepted) in [(valid, true), (invalid, false)] {
                let (peer, port) = host_items_test_peer(value);
                let mut config = host_items_test_config();
                config.reverse_host.port = port;
                let host = ReverseHostApplicationPort {
                    config: Some(Arc::new(config)),
                    service_instance_id: "embedding-codec".into(),
                };
                let result = if capability == "retrieval.embedding.describe" {
                    RetrievalEmbeddingPort::describe(&host)
                } else {
                    host.encode(json!({"identity":identity,"purpose":"query","inputs":["text"],"deadlineAtMs":crate::runtime_contract::current_time_ms().unwrap() + 10_000}))
                };
                peer.join().unwrap();
                assert_eq!(result.is_ok(), accepted);
                if !accepted {
                    assert_eq!(result.unwrap_err(), "reverse_host_result_invalid");
                }
            }
        }
        let (Ok(cases_path), Ok(results_path)) = (
            std::env::var("SYNTHESIS_EMBEDDING_HOST_CODEC_CASES"),
            std::env::var("SYNTHESIS_EMBEDDING_HOST_CODEC_RESULTS"),
        ) else {
            return;
        };
        let cases: Vec<Value> =
            serde_json::from_slice(&std::fs::read(cases_path).unwrap()).unwrap();
        assert!(!cases.is_empty());
        let results: Vec<Value> = cases.iter().map(|case| {
            let (outcome, predicate) = crate::runtime_wire_schema::with_schema_probe(case, || {
                decode_embedding_host_result(case["capability"].as_str().unwrap(), case["value"].clone())
            });
            json!({"id":case["id"],"accepted":outcome.is_ok(),"reason":outcome.err(),"predicateAccepted":predicate})
        }).collect();
        std::fs::write(results_path, serde_json::to_vec(&results).unwrap()).unwrap();
        for (case, result) in cases.iter().zip(results) {
            assert_eq!(
                result["accepted"], case["valid"],
                "Embedding Host case {}",
                case["id"]
            );
        }
    }

    #[test]
    fn export_delivery_host_results_use_the_closed_wire_contract() {
        let capability = "delivery.export.materialize_run_workspace";
        let valid = json!({"status":"materialized","capability":"paper_artifacts.export_filtered","entryCount":1});
        assert!(decode_export_delivery_host_result(capability, valid.clone()).is_ok());
        let mut invalid = valid;
        invalid["unexpected"] = json!(true);
        assert_eq!(
            decode_export_delivery_host_result(capability, invalid).unwrap_err(),
            "reverse_host_result_invalid"
        );
        let (Ok(cases_path), Ok(results_path)) = (
            std::env::var("SYNTHESIS_DELIVERY_HOST_CODEC_CASES"),
            std::env::var("SYNTHESIS_DELIVERY_HOST_CODEC_RESULTS"),
        ) else {
            return;
        };
        let cases: Vec<Value> =
            serde_json::from_slice(&std::fs::read(cases_path).unwrap()).unwrap();
        assert!(!cases.is_empty());
        let results: Vec<Value> = cases
            .iter()
            .map(|case| {
                let outcome = decode_export_delivery_host_result(
                    case["capability"].as_str().unwrap(),
                    case["value"].clone(),
                );
                json!({"id":case["id"],"accepted":outcome.is_ok(),"reason":outcome.err()})
            })
            .collect();
        std::fs::write(results_path, serde_json::to_vec(&results).unwrap()).unwrap();
        for (case, result) in cases.iter().zip(results) {
            assert_eq!(
                result["accepted"], case["valid"],
                "Delivery Host case {}",
                case["id"]
            );
        }
    }

    fn webdav_codec_outcomes(cases: &[Value]) -> Vec<Value> {
        cases.iter().map(webdav_codec_verdict).collect()
    }

    fn assert_webdav_codec_cases(cases: &[Value], results: &[Value]) {
        let mut mismatches = Vec::new();
        for (case, result) in cases.iter().zip(results) {
            if result["id"] != case["id"]
                || result["accepted"] != case["valid"]
                || (case["valid"] == false && result["reason"] != "reverse_host_result_invalid")
            {
                mismatches.push(case["id"].clone());
            }
        }
        assert!(
            mismatches.is_empty(),
            "Host WebDAV codec mismatches: {mismatches:?}"
        );
    }
    const WEBDAV_RESULT_CAPABILITIES: [&str; 4] = [
        "webdav.describe",
        "webdav.read_text",
        "webdav.write_text",
        "webdav.ensure_collection",
    ];

    fn webdav_result_schema_keywords() -> BTreeSet<String> {
        fn walk(rule: &Value, seen: &mut BTreeSet<String>, keywords: &mut BTreeSet<String>) {
            let rule = reverse_host_field_rule(rule);
            let Some(fields) = rule.as_object() else {
                return;
            };
            for (name, value) in fields {
                keywords.insert(name.clone());
                match name.as_str() {
                    "properties" | "$defs" => {
                        for rule in value.as_object().into_iter().flat_map(|v| v.values()) {
                            walk(rule, seen, keywords);
                        }
                    }
                    "items" | "additionalProperties" => walk(value, seen, keywords),
                    "oneOf" => {
                        for branch in value.as_array().into_iter().flatten() {
                            walk(branch, seen, keywords);
                        }
                    }
                    "$ref" => {
                        let reference = value.as_str().expect("Host schema reference");
                        if seen.insert(reference.to_owned()) {
                            walk(&json!({"$ref": reference}), seen, keywords);
                        }
                    }
                    _ => {}
                }
            }
        }
        let mut seen = BTreeSet::new();
        let mut keywords = BTreeSet::new();
        for capability in WEBDAV_RESULT_CAPABILITIES {
            walk(host_result_schema(capability), &mut seen, &mut keywords);
        }
        keywords
    }

    #[test]
    fn webdav_result_schemas_use_only_the_keywords_the_decoder_enforces() {
        let supported = [
            "$ref",
            "additionalProperties",
            "const",
            "enum",
            "items",
            "maxItems",
            "maxLength",
            "maximum",
            "minItems",
            "minLength",
            "minimum",
            "oneOf",
            "properties",
            "required",
            "type",
        ]
        .into_iter()
        .map(str::to_owned)
        .collect::<BTreeSet<_>>();
        let unsupported = webdav_result_schema_keywords()
            .difference(&supported)
            .cloned()
            .collect::<Vec<_>>();
        assert!(
            unsupported.is_empty(),
            "unsupported Host WebDAV result keywords: {unsupported:?}"
        );
    }

    fn describe_codec_value() -> Value {
        json!({"status":"available","configStatus":"configured","autoSyncEnabled":true,
        "autoRetryEnabled":false,"baseUrl":"https://dav.example.com/remote.php/dav",
        "remotePath":"synthesis","username":"reader","diagnostics":[]})
    }

    fn connection_test_codec_value() -> Value {
        json!({"ok":false,"tested_at":"2026-08-12T00:00:00.000Z","config_status":"invalid",
        "diagnostics":[{"code":"webdav_probe_failed","severity":"warning",
        "message":"probe failed"}]})
    }

    fn webdav_codec_cases() -> Vec<Value> {
        let boundary_etag = "e".repeat(1024);
        let over_length_etag = "e".repeat(1025);
        let over_length_base_url = "u".repeat(4097);
        let over_length_credential = "c".repeat(65);
        let over_length_diagnostic = "d".repeat(513);
        let boundary_unicode_diagnostic = "🦀".repeat(256);
        let mut cases = vec![
            json!({"id":"describe-available","capability":"webdav.describe","valid":true,
            "value":describe_codec_value()}),
            json!({"id":"describe-connection-test","capability":"webdav.describe","valid":true,
            "value":{"status":"disabled","configStatus":"incomplete","autoSyncEnabled":false,
            "autoRetryEnabled":false,"baseUrl":"","remotePath":"","username":"",
            "credentialUpdatedAt":"2026-08-12T00:00:00.000Z",
            "connectionTest":{"ok":false,"tested_at":"2026-08-12T00:00:00.000Z",
            "config_status":"invalid","diagnostics":[{"code":"webdav_probe_failed",
            "severity":"warning","message":"probe failed",
            "details":{"status":503,"body":"service unavailable"}}]},
            "diagnostics":["webdav_sync_not_configured"]}}),
            json!({"id":"describe-unicode-boundary","capability":"webdav.describe","valid":true,
            "value":{"status":"available","configStatus":"configured","autoSyncEnabled":true,
            "autoRetryEnabled":true,"baseUrl":"https://例子.example.com/路径",
            "remotePath":"合成/工作区","username":"用户🦀",
            "credentialUpdatedAt":"2026-08-12T00:00:00.000Z",
            "diagnostics":["同步已配置", boundary_unicode_diagnostic]}}),
            json!({"id":"read-available","capability":"webdav.read_text","valid":true,
            "value":{"status":"available","text":"# Bundle\n内容","etag":boundary_etag,
            "diagnostics":[]}}),
            json!({"id":"read-missing","capability":"webdav.read_text","valid":true,
            "value":{"status":"missing","diagnostics":[]}}),
            json!({"id":"read-unavailable","capability":"webdav.read_text","valid":true,
            "value":{"status":"unavailable","diagnostics":["webdav_sync_host_read_failed"]}}),
            json!({"id":"write-written","capability":"webdav.write_text","valid":true,
            "value":{"status":"written","etag":boundary_etag,"diagnostics":[]}}),
            json!({"id":"write-conflict","capability":"webdav.write_text","valid":true,
            "value":{"status":"conflict",
            "diagnostics":["webdav_sync_remote_changed_during_sync"]}}),
            json!({"id":"write-unavailable","capability":"webdav.write_text","valid":true,
            "value":{"status":"unavailable","diagnostics":["webdav_sync_host_write_failed"]}}),
            json!({"id":"ensure-ready","capability":"webdav.ensure_collection","valid":true,
            "value":{"status":"ready","diagnostics":[]}}),
            json!({"id":"ensure-unavailable","capability":"webdav.ensure_collection","valid":true,
            "value":{"status":"unavailable","diagnostics":["webdav_sync_host_collection_failed"]}}),
        ];
        let mut describe = describe_codec_value();
        describe["unexpected"] = json!(true);
        cases.push(
            json!({"id":"describe-unknown-field","capability":"webdav.describe",
        "valid":false,"value":describe}),
        );
        let mut describe = describe_codec_value();
        describe["status"] = json!("online");
        cases.push(
            json!({"id":"describe-status-enum","capability":"webdav.describe",
        "valid":false,"value":describe}),
        );
        let mut describe = describe_codec_value();
        describe["configStatus"] = json!("ready");
        cases.push(
            json!({"id":"describe-config-status-enum","capability":"webdav.describe",
        "valid":false,"value":describe}),
        );
        let mut describe = describe_codec_value();
        describe["configStatus"] = Value::Null;
        cases.push(
            json!({"id":"describe-config-status-null","capability":"webdav.describe",
        "valid":false,"value":describe}),
        );
        let mut describe = describe_codec_value();
        describe["baseUrl"] = json!(4096);
        cases.push(
            json!({"id":"describe-base-url-type","capability":"webdav.describe",
        "valid":false,"value":describe}),
        );
        let mut describe = describe_codec_value();
        describe
            .as_object_mut()
            .expect("describe object")
            .remove("baseUrl");
        cases.push(
            json!({"id":"describe-missing-base-url","capability":"webdav.describe",
        "valid":false,"value":describe}),
        );
        let mut describe = describe_codec_value();
        describe
            .as_object_mut()
            .expect("describe object")
            .remove("username");
        cases.push(
            json!({"id":"describe-missing-username","capability":"webdav.describe",
        "valid":false,"value":describe}),
        );
        let mut describe = describe_codec_value();
        describe["baseUrl"] = json!(over_length_base_url);
        cases.push(
            json!({"id":"describe-base-url-length","capability":"webdav.describe",
        "valid":false,"value":describe}),
        );
        let mut describe = describe_codec_value();
        describe["credentialUpdatedAt"] = json!(over_length_credential);
        cases.push(json!({"id":"describe-credential-updated-at-length",
        "capability":"webdav.describe","valid":false,"value":describe}));
        let mut describe = describe_codec_value();
        describe["diagnostics"] = json!(vec!["webdav_sync_not_configured"; 21]);
        cases.push(
            json!({"id":"describe-diagnostics-count","capability":"webdav.describe",
        "valid":false,"value":describe}),
        );
        let mut describe = describe_codec_value();
        describe["diagnostics"] = json!([""]);
        cases.push(json!({"id":"describe-diagnostics-empty-text",
        "capability":"webdav.describe","valid":false,"value":describe}));
        let mut describe = describe_codec_value();
        describe["diagnostics"] = json!([over_length_diagnostic]);
        cases.push(json!({"id":"describe-diagnostics-text-length",
        "capability":"webdav.describe","valid":false,"value":describe}));
        let mut describe = describe_codec_value();
        let mut connection_test = connection_test_codec_value();
        connection_test["diagnostics"][0]["attempt"] = json!(1);
        describe["connectionTest"] = connection_test;
        cases.push(json!({"id":"describe-connection-test-unknown-field",
        "capability":"webdav.describe","valid":false,"value":describe}));
        let mut describe = describe_codec_value();
        let mut connection_test = connection_test_codec_value();
        connection_test["diagnostics"][0]["severity"] = json!("verbose");
        describe["connectionTest"] = connection_test;
        cases.push(json!({"id":"describe-connection-test-severity-enum",
        "capability":"webdav.describe","valid":false,"value":describe}));
        let mut describe = describe_codec_value();
        let mut connection_test = connection_test_codec_value();
        connection_test["config_status"] = json!("broken");
        describe["connectionTest"] = connection_test;
        cases.push(json!({"id":"describe-connection-test-config-status-enum",
        "capability":"webdav.describe","valid":false,"value":describe}));
        let mut describe = describe_codec_value();
        let mut connection_test = connection_test_codec_value();
        connection_test["diagnostics"][0]["details"] = json!({"status":-1});
        describe["connectionTest"] = connection_test;
        cases.push(
            json!({"id":"describe-connection-test-details-status-negative",
        "capability":"webdav.describe","valid":false,"value":describe}),
        );
        let mut describe = describe_codec_value();
        let mut connection_test = connection_test_codec_value();
        connection_test
            .as_object_mut()
            .expect("connection test")
            .remove("tested_at");
        describe["connectionTest"] = connection_test;
        cases.push(json!({"id":"describe-connection-test-missing-tested-at",
        "capability":"webdav.describe","valid":false,"value":describe}));
        cases.push(
            json!({"id":"read-null","capability":"webdav.read_text","valid":false,
        "value":Value::Null}),
        );
        cases.push(
            json!({"id":"read-status-enum","capability":"webdav.read_text",
        "valid":false,"value":{"status":"ok","text":"{}","diagnostics":[]}}),
        );
        cases.push(
            json!({"id":"read-available-missing-text","capability":"webdav.read_text",
        "valid":false,"value":{"status":"available","diagnostics":[]}}),
        );
        cases.push(
            json!({"id":"read-missing-with-text","capability":"webdav.read_text",
        "valid":false,"value":{"status":"missing","text":"{}","diagnostics":[]}}),
        );
        cases.push(
            json!({"id":"read-unknown-field","capability":"webdav.read_text",
        "valid":false,"value":{"status":"missing","diagnostics":[],"unexpected":true}}),
        );
        cases.push(
            json!({"id":"read-etag-length","capability":"webdav.read_text",
        "valid":false,"value":{"status":"available","text":"{}","etag":over_length_etag,
        "diagnostics":[]}}),
        );
        cases.push(
            json!({"id":"read-diagnostics-null","capability":"webdav.read_text",
        "valid":false,"value":{"status":"missing","diagnostics":null}}),
        );
        cases.push(
            json!({"id":"write-status-enum","capability":"webdav.write_text",
        "valid":false,"value":{"status":"ok","diagnostics":[]}}),
        );
        cases.push(json!({"id":"write-written-missing-diagnostics",
        "capability":"webdav.write_text","valid":false,
        "value":{"status":"written","etag":"abc"}}));
        cases.push(
            json!({"id":"write-conflict-with-etag","capability":"webdav.write_text",
        "valid":false,"value":{"status":"conflict","etag":"abc",
        "diagnostics":["webdav_sync_remote_changed_during_sync"]}}),
        );
        cases.push(json!({"id":"write-diagnostics-text-length",
        "capability":"webdav.write_text","valid":false,
        "value":{"status":"unavailable","diagnostics":[over_length_diagnostic]}}));
        cases.push(
            json!({"id":"write-unknown-field","capability":"webdav.write_text",
        "valid":false,"value":{"status":"written","diagnostics":[],"unexpected":true}}),
        );
        cases.push(
            json!({"id":"ensure-status-enum","capability":"webdav.ensure_collection",
        "valid":false,"value":{"status":"available","diagnostics":[]}}),
        );
        cases.push(json!({"id":"ensure-ready-with-diagnostics",
        "capability":"webdav.ensure_collection","valid":false,
        "value":{"status":"ready","diagnostics":["webdav_sync_host_collection_failed"]}}));
        cases.push(json!({"id":"ensure-unavailable-missing-diagnostics",
        "capability":"webdav.ensure_collection","valid":false,
        "value":{"status":"unavailable"}}));
        cases.push(json!({"id":"ensure-unknown-field",
        "capability":"webdav.ensure_collection","valid":false,
        "value":{"status":"ready","diagnostics":[],"unexpected":true}}));
        cases
    }

    #[test]
    fn reverse_host_webdav_result_codec_follows_shared_schema() {
        let cases = webdav_codec_cases();
        let results = webdav_codec_outcomes(&cases);
        assert_webdav_codec_cases(&cases, &results);

        let (Ok(cases_path), Ok(results_path)) = (
            std::env::var("SYNTHESIS_WEBDAV_CODEC_CASES"),
            std::env::var("SYNTHESIS_WEBDAV_CODEC_RESULTS"),
        ) else {
            return;
        };
        let cases: Vec<Value> = serde_json::from_slice(
            &std::fs::read(cases_path).expect("read Host WebDAV codec cases"),
        )
        .expect("Host WebDAV codec cases must be a JSON array");
        assert!(
            !cases.is_empty(),
            "Host WebDAV codec cases must be nonempty"
        );
        assert!(cases.iter().any(|case| case["valid"] == true));
        assert!(cases.iter().any(|case| case["valid"] == false));
        // Decode field limits below transport admission, whose body limit is smaller.
        let results = cases
            .iter()
            .map(|case| {
                let capability = case["capability"].as_str().expect("WebDAV capability");
                let value = case["value"].clone();
                let outcome = match capability {
                    "webdav.describe" => {
                        decode_structured_host_result::<WebDavHostDescription>(capability, value)
                            .map(|_| ())
                    }
                    "webdav.read_text" => {
                        decode_structured_host_result::<WebDavReadResult>(capability, value)
                            .map(|_| ())
                    }
                    "webdav.write_text" | "webdav.ensure_collection" => {
                        decode_structured_host_result::<WebDavWriteResult>(capability, value)
                            .map(|_| ())
                    }
                    _ => panic!("unexpected WebDAV capability"),
                };
                json!({"id":case["id"],"accepted":outcome.is_ok(),"reason":outcome.err()})
            })
            .collect::<Vec<_>>();
        std::fs::write(
            results_path,
            serde_json::to_vec(&results).expect("serialize Host WebDAV codec results"),
        )
        .expect("write Host WebDAV codec results");
        assert_webdav_codec_cases(&cases, &results);
    }

    fn host_items_test_peer(value: Value) -> (std::thread::JoinHandle<()>, u16) {
        use std::io::{Read, Write};
        use std::net::TcpListener;
        use std::time::{Duration, Instant};

        let listener = TcpListener::bind(("127.0.0.1", 0)).expect("bind Host test peer");
        listener.set_nonblocking(true).expect("nonblocking accept");
        let port = listener.local_addr().expect("peer address").port();
        let thread = std::thread::spawn(move || {
            let deadline = Instant::now() + Duration::from_secs(10);
            let (mut stream, _) = loop {
                match listener.accept() {
                    Ok(connection) => break connection,
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                        assert!(Instant::now() < deadline, "Host test peer accept timed out");
                        std::thread::sleep(Duration::from_millis(10));
                    }
                    Err(error) => panic!("Host test peer accept failed: {error}"),
                }
            };
            stream
                .set_nonblocking(false)
                .expect("blocking Host test peer stream");
            stream
                .set_read_timeout(Some(Duration::from_secs(5)))
                .expect("set Host test peer read timeout");
            let mut header = Vec::new();
            let mut byte = [0; 1];
            while !header.ends_with(b"\r\n\r\n") {
                stream.read_exact(&mut byte).expect("read request headers");
                header.push(byte[0]);
                assert!(header.len() <= 16 * 1024, "request headers too large");
            }
            let header = String::from_utf8(header).expect("request headers are UTF-8");
            let length = header
                .lines()
                .find_map(|line| {
                    let (name, value) = line.split_once(':')?;
                    name.eq_ignore_ascii_case("content-length")
                        .then(|| value.trim().parse::<usize>().expect("content length"))
                })
                .expect("request Content-Length");
            let mut body = vec![0; length];
            stream.read_exact(&mut body).expect("read request body");
            let _: Value = serde_json::from_slice(&body).expect("reverse Host request JSON");
            let response = serde_json::to_vec(&json!({"ok":true,"result":value}))
                .expect("encode Host test response");
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                response.len()
            )
            .expect("write Host test response headers");
            stream
                .write_all(&response)
                .expect("write Host test response body");
        });
        (thread, port)
    }

    fn host_items_test_config() -> NativeLaunchConfig {
        NativeLaunchConfig {
            schema: "synthesis-sidecar-launch-config.v4".into(),
            profile_id: "1".repeat(64),
            library_id: 1,
            profile_runtime_root: PathBuf::new(),
            test_checkpoint_root: None,
            runtime_root_id: "2".repeat(64),
            data_root_id: "3".repeat(64),
            bundle_id: "4".repeat(64),
            implementation: "rust-native".into(),
            target: "test".into(),
            target_triple: "test".into(),
            build_fingerprint: "5".repeat(64),
            platform_signature: json!({"scheme":"not-applicable","status":"not-applicable","signer":null}),
            service_version: env!("CARGO_PKG_VERSION").into(),
            protocol_version: "synthesis-sidecar.v1".into(),
            schema_version: "test-schema".into(),
            supervisor_instance_id: "supervisor-1".into(),
            diagnostics_enabled: false,
            startup_trace: None,
            repository_db_path: PathBuf::new(),
            canonical_root: PathBuf::new(),
            reverse_host: ProductionReverseHost {
                host: "127.0.0.1".into(),
                port: 0,
                authorization_token: "6".repeat(64),
            },
            client_token: "7".repeat(64),
            lifecycle_token: "8".repeat(64),
            port: 0,
        }
    }

    #[test]
    fn citation_compute_nodes_omit_blank_optional_text_and_bound_nonblank_text() {
        let projected = citation_compute_node(&CitationNodeRecord {
            literature_item_id: "external:shared".into(),
            title: "  Shared reference  ".into(),
            year: " \n\t ".into(),
            ..CitationNodeRecord::default()
        });
        assert_eq!(projected["title"], "Shared reference");
        assert!(!projected.contains_key("year"));

        let projected = citation_compute_node(&CitationNodeRecord {
            literature_item_id: "external:long".into(),
            title: format!(
                "  {}  ",
                "🦀".repeat(CITATION_GRAPH_COMPUTE_TITLE_MAX_CHARS + 20)
            ),
            year: format!(
                "  {}  ",
                "2".repeat(CITATION_GRAPH_COMPUTE_TEXT_MAX_UTF16 + 20)
            ),
            ..CitationNodeRecord::default()
        });
        assert_eq!(
            projected["title"].as_str().expect("title").chars().count(),
            CITATION_GRAPH_COMPUTE_TITLE_MAX_CHARS
        );
        assert_eq!(
            projected["year"]
                .as_str()
                .expect("year")
                .encode_utf16()
                .count(),
            CITATION_GRAPH_COMPUTE_TEXT_MAX_UTF16
        );
    }

    #[test]
    fn reference_matcher_adapter_drives_real_two_pass_contract_and_excludes_binding_accepts() {
        let input = ReferenceMatcherInput {
            reference_hash: "sha256:reference".into(),
            canonicals: vec![
                CanonicalReferenceRecord {
                    canonical_reference_id: "canonical:1".into(),
                    title: "Exact Target Work".into(),
                    normalized_title: "exact target work".into(),
                    year: "2024".into(),
                    authors_json: r#"["Alpha"]"#.into(),
                    identifiers_json: r#"{"doi":"10.1000/exact"}"#.into(),
                    status: "active".into(),
                    ..CanonicalReferenceRecord::default()
                },
                CanonicalReferenceRecord {
                    canonical_reference_id: "canonical:2".into(),
                    title: "Different Reference Work".into(),
                    normalized_title: "different reference work".into(),
                    year: "2020".into(),
                    authors_json: r#"["Beta"]"#.into(),
                    identifiers_json: "{}".into(),
                    status: "active".into(),
                    ..CanonicalReferenceRecord::default()
                },
            ],
            raw_references: vec![
                RawReferenceRecord {
                    raw_reference_id: "raw:1".into(),
                    source_ref: "1:SOURCE".into(),
                    reference_index: 0,
                    raw_hash: "sha256:raw-1".into(),
                    parsed_title: "Exact Target Work".into(),
                    normalized_title: "exact target work".into(),
                    year: "2024".into(),
                    authors_json: r#"["Alpha"]"#.into(),
                    raw_reference: "doi:10.1000/exact".into(),
                    canonical_reference_id: "canonical:1".into(),
                    status: "active".into(),
                    ..RawReferenceRecord::default()
                },
                RawReferenceRecord {
                    raw_reference_id: "raw:2".into(),
                    source_ref: "1:SOURCE".into(),
                    reference_index: 1,
                    raw_hash: "sha256:raw-2".into(),
                    parsed_title: "Different Reference Work".into(),
                    normalized_title: "different reference work".into(),
                    year: "2020".into(),
                    authors_json: r#"["Beta"]"#.into(),
                    raw_reference: "Different Reference Work".into(),
                    canonical_reference_id: "canonical:old".into(),
                    status: "active".into(),
                    ..RawReferenceRecord::default()
                },
            ],
            host_candidates: vec![ReferenceHostCandidate {
                library_id: 1,
                item_key: "TARGET".into(),
                title: "Exact Target Work".into(),
                year: "2024".into(),
                authors: vec!["Alpha".into()],
                doi: "10.1000/exact".into(),
                arxiv: String::new(),
                isbn: String::new(),
                url: String::new(),
                citekey: "alpha2024".into(),
            }],
            bindings: Vec::new(),
            redirects: vec![ReferenceRedirectFactRecord {
                from_canonical_reference_id: "canonical:old".into(),
                to_canonical_reference_id: "canonical:2".into(),
                reason: "fixture".into(),
                ..ReferenceRedirectFactRecord::default()
            }],
            accepted_binding_canonical_ids: Vec::new(),
        };

        let binding_request = binding_request(&input).expect("binding request");
        assert_eq!(
            binding_request["contractVersion"],
            REFERENCE_MATCHER_CONTRACT_VERSION
        );
        assert_eq!(binding_request["papers"][0]["paperRef"], "1:TARGET");
        assert_eq!(binding_request["papers"][0]["doi"], "10.1000/exact");
        assert!(binding_request["references"][0].get("reference").is_some());
        let binding_result = synthesis_reference_matcher::compute(
            "reference_binding.v1",
            binding_request,
            &AtomicBool::new(false),
        )
        .expect("real binding result");
        let binding_outcomes = binding_outcomes(&input, &binding_result).expect("binding outcomes");
        assert_eq!(binding_outcomes.len(), 1);
        assert_eq!(
            binding_outcomes[0].disposition,
            ReferenceMatchDisposition::Accept
        );
        assert_eq!(
            binding_outcomes[0].confidence,
            ReferenceMatchConfidence::Deterministic
        );

        let mut duplicate_input = input.clone();
        duplicate_input.canonicals[1].title = "Exact Target Work".into();
        duplicate_input.canonicals[1].normalized_title = "exact target work".into();
        duplicate_input.canonicals[1].year = "2024".into();
        duplicate_input.canonicals[1].authors_json = r#"["Alpha"]"#.into();
        duplicate_input.canonicals[1].identifiers_json = r#"{"doi":["10.1000/exact"]}"#.into();
        duplicate_input.raw_references[1].parsed_title = "Exact Target Work".into();
        duplicate_input.raw_references[1].normalized_title = "exact target work".into();
        duplicate_input.raw_references[1].year = "2024".into();
        duplicate_input.raw_references[1].authors_json = r#"["Alpha"]"#.into();
        let duplicate_request = dedupe_request(&duplicate_input).expect("duplicate request");
        let duplicate_result = synthesis_reference_matcher::compute(
            "reference_canonical_dedupe.v1",
            duplicate_request,
            &AtomicBool::new(false),
        )
        .expect("real duplicate result");
        let duplicate_outcomes =
            dedupe_outcomes(&duplicate_input, &duplicate_result).expect("duplicate outcomes");
        assert_eq!(duplicate_outcomes.len(), 1);
        assert_eq!(
            duplicate_outcomes[0].disposition,
            ReferenceMatchDisposition::Accept
        );
        assert_eq!(duplicate_outcomes[0].kind, ReferenceMatchKind::Redirect);
        assert!(duplicate_outcomes[0].evidence.get("actionId").is_some());

        let mut dedupe_input = input.clone();
        dedupe_input.accepted_binding_canonical_ids = binding_outcomes
            .iter()
            .map(|outcome| outcome.source_canonical_reference_id.clone())
            .collect();
        let dedupe_request = dedupe_request(&dedupe_input).expect("dedupe request");
        assert_eq!(dedupe_request["canonicals"].as_array().unwrap().len(), 1);
        assert_eq!(
            dedupe_request["canonicals"][0]["canonicalReferenceId"],
            "canonical:2"
        );
        let dedupe_result = synthesis_reference_matcher::compute(
            "reference_canonical_dedupe.v1",
            dedupe_request,
            &AtomicBool::new(false),
        )
        .expect("real dedupe result");
        assert!(
            dedupe_outcomes(&dedupe_input, &dedupe_result)
                .expect("dedupe outcomes")
                .is_empty()
        );
    }
}
