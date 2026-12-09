use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};
use synthesis_canonical_store::{
    CanonicalIdentity, CanonicalStore, CanonicalTopicDraft, PreparedCanonicalPromotion,
    prepare_topic,
};
#[cfg(feature = "test-support")]
use synthesis_canonical_store::{CanonicalTopicState, canonical_topic_path_id};
use synthesis_protocol::{canonical_json, canonical_sha256};
use synthesis_repository::{
    DurableImportApply, DurableTopicBasis, Repository, RepositoryIdentity, SCHEMA_VERSION,
};
#[cfg(feature = "test-support")]
use synthesis_repository::{
    create_legacy_test_database, insert_legacy_test_topic_graph_rows, read_test_topic_graph_rows,
};
use synthesis_sidecar::{ServePhase, serve};
use synthesis_test_support::TestRoot;

fn test_root(label: &str) -> TestRoot {
    TestRoot::new(&format!("synthesis-sidecar-lifecycle-{label}"))
}

struct ReverseHost {
    port: u16,
    stopping: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl ReverseHost {
    fn start() -> Self {
        let listener = TcpListener::bind(("127.0.0.1", 0)).expect("reverse host listener");
        listener
            .set_nonblocking(true)
            .expect("nonblocking reverse host");
        let port = listener.local_addr().expect("reverse host address").port();
        let stopping = Arc::new(AtomicBool::new(false));
        let thread_stopping = Arc::clone(&stopping);
        let thread = thread::spawn(move || {
            while !thread_stopping.load(Ordering::Acquire) {
                match listener.accept() {
                    Ok((mut stream, _)) => {
                        stream
                            .set_nonblocking(false)
                            .expect("blocking reverse host stream");
                        read_http_request(&mut stream);
                        let body = br#"{"ok":true,"result":{}}"#;
                        write!(
                            stream,
                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                            body.len()
                        )
                        .and_then(|_| stream.write_all(body))
                        .and_then(|_| stream.flush())
                        .expect("reverse host response");
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(5));
                    }
                    Err(error) => panic!("reverse host accept failed: {error}"),
                }
            }
        });
        Self {
            port,
            stopping,
            thread: Some(thread),
        }
    }
}

impl Drop for ReverseHost {
    fn drop(&mut self) {
        self.stopping.store(true, Ordering::Release);
        if let Some(thread) = self.thread.take()
            && let Err(failure) = thread.join()
            && !thread::panicking()
        {
            std::panic::resume_unwind(failure);
        }
    }
}

fn read_http_request(stream: &mut TcpStream) {
    stream
        .set_read_timeout(Some(Duration::from_secs(2)))
        .expect("reverse host timeout");
    read_http_body(stream, "reverse host request");
}

fn read_http_body(stream: &mut TcpStream, context: &str) -> Vec<u8> {
    let mut reader = BufReader::new(stream);
    let mut header = String::new();
    while !header.ends_with("\r\n\r\n") {
        let count = reader
            .read_line(&mut header)
            .unwrap_or_else(|error| panic!("{context} header: {error}"));
        assert!(count > 0, "{context} header ended early");
    }
    let content_length = header
        .lines()
        .filter_map(|line| line.split_once(':'))
        .find(|(name, _)| name.eq_ignore_ascii_case("content-length"))
        .and_then(|(_, value)| value.trim().parse::<usize>().ok())
        .unwrap_or_else(|| panic!("{context} has no valid Content-Length"));
    let mut body = vec![0_u8; content_length];
    reader
        .read_exact(&mut body)
        .unwrap_or_else(|error| panic!("{context} body: {error}"));
    body
}

fn target_identity() -> (&'static str, &'static str, Value) {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("linux", "x86") => (
            "linux-x86",
            "i686-unknown-linux-gnu",
            json!({"scheme":"not-applicable","status":"not-applicable","signer":null}),
        ),
        ("linux", "x86_64") => (
            "linux-x64",
            "x86_64-unknown-linux-gnu",
            json!({"scheme":"not-applicable","status":"not-applicable","signer":null}),
        ),
        ("linux", "arm") => (
            "linux-arm",
            "armv7-unknown-linux-gnueabihf",
            json!({"scheme":"not-applicable","status":"not-applicable","signer":null}),
        ),
        ("linux", "aarch64") => (
            "linux-arm64",
            "aarch64-unknown-linux-gnu",
            json!({"scheme":"not-applicable","status":"not-applicable","signer":null}),
        ),
        ("macos", "x86_64") => (
            "darwin-x64",
            "x86_64-apple-darwin",
            json!({"scheme":"apple-code-signing","status":"unsigned-candidate","signer":null}),
        ),
        ("macos", "aarch64") => (
            "darwin-arm64",
            "aarch64-apple-darwin",
            json!({"scheme":"apple-code-signing","status":"unsigned-candidate","signer":null}),
        ),
        ("windows", "x86_64") => (
            "win32-x64",
            "x86_64-pc-windows-msvc",
            json!({"scheme":"authenticode","status":"unsigned-candidate","signer":null}),
        ),
        target => panic!("unsupported test target: {target:?}"),
    }
}

fn write_launch_config(root: &Path, reverse_host_port: u16) -> (PathBuf, PathBuf, String) {
    let runtime_root = root
        .join("runtime/profiles")
        .join("1".repeat(64))
        .join("sessions/supervisor-1");
    let discovery_path = runtime_root.join("discovery.json");
    let config_path = root.join("launch-config.json");
    let lifecycle_token = "8".repeat(64);
    let (target, target_triple, platform_signature) = target_identity();
    fs::create_dir_all(&runtime_root).expect("runtime root");
    let config = json!({
        "schema":"synthesis-sidecar-launch-config.v4",
        "profileId":"1".repeat(64),
        "libraryId":1,
        "profileRuntimeRoot":runtime_root,
        "runtimeRootId":"2".repeat(64),
        "dataRootId":"3".repeat(64),
        "bundleId":"4".repeat(64),
        "implementation":"rust-native",
        "target":target,
        "targetTriple":target_triple,
        "buildFingerprint":"5".repeat(64),
        "platformSignature":platform_signature,
        "serviceVersion":env!("CARGO_PKG_VERSION"),
        "protocolVersion":"synthesis-sidecar.v1",
        "schemaVersion":SCHEMA_VERSION,
        "supervisorInstanceId":"supervisor-1",
        "diagnosticsEnabled":false,
        "repositoryDbPath":root.join("state/synthesis.db"),
        "canonicalRoot":root.join("data/synthesis"),
        "reverseHost":{
            "host":"127.0.0.1",
            "port":reverse_host_port,
            "authorizationToken":"6".repeat(64)
        },
        "clientToken":"7".repeat(64),
        "lifecycleToken":lifecycle_token,
        "port":0
    });
    fs::write(
        &config_path,
        serde_json::to_vec(&config).expect("serialize launch config"),
    )
    .expect("write launch config");
    (config_path, discovery_path, lifecycle_token)
}

fn repository_identity() -> RepositoryIdentity {
    RepositoryIdentity {
        profile_id: "1".repeat(64),
        data_root_id: "3".repeat(64),
    }
}

fn canonical_identity() -> CanonicalIdentity {
    CanonicalIdentity {
        profile_id: "1".repeat(64),
        data_root_id: "3".repeat(64),
    }
}

fn pending_import_topic() -> (PreparedCanonicalPromotion, DurableTopicBasis) {
    let sections = BTreeMap::from([("summary".into(), json!({"text":"recovered"}))]);
    let artifact = json!({"schema":"topic.artifact.v1","title":"Recovered"});
    let metadata = json!({"updatedAt":"2026-08-15T00:00:00.000Z"});
    let prepared = prepare_topic(CanonicalTopicDraft {
        topic_id: "topic:startup-recovery".into(),
        manifest: json!({
            "schema":"topic.manifest.v1",
            "sections":{"summary":{"path":"summary.json"}},
        }),
        artifact,
        metadata,
        sections,
        markdown: BTreeMap::from([("synthesis.md".into(), "# Recovered\n".into())]),
    })
    .expect("prepare canonical topic");
    let topic = prepared.view();
    let target = DurableTopicBasis {
        topic_id: topic.topic_id,
        path_id: topic.path_id,
        manifest_hash: topic.basis.manifest_hash,
        artifact_hash: topic.basis.artifact_hash,
        metadata_hash: topic.metadata_hash,
        bundle_hash: prepared
            .representation_hash()
            .expect("canonical representation hash"),
    };
    (prepared.for_promotion(None), target)
}

fn prepare_import_crash_window(
    root: &Path,
    repository_receipt_id: Option<&str>,
    canonical_receipt_id: &str,
    promote_canonical: bool,
) {
    let database_path = root.join("state/synthesis.db");
    let canonical_root = root.join("data/synthesis");
    let (promotion, target) = pending_import_topic();
    let manifest_hash = "a".repeat(64);
    let mut repository = Repository::initialize_production(&database_path, repository_identity())
        .expect("initialize repository");
    let capture = repository
        .capture_durable_import_state()
        .expect("capture import state");
    if let Some(receipt_id) = repository_receipt_id {
        assert!(
            repository
                .apply_durable_import_state(&DurableImportApply {
                    expected_aggregate_basis: capture.bundle.aggregate_basis,
                    expected_index_revision: capture.index_revision,
                    receipt_id: receipt_id.into(),
                    manifest_hash: format!("sha256:{manifest_hash}"),
                    topic_targets: vec![target],
                    now: "2026-08-15T00:00:00.000Z".into(),
                    ..DurableImportApply::default()
                })
                .expect("commit repository import")
        );
    }
    repository.close().expect("close repository");

    let mut canonical =
        CanonicalStore::initialize_production(&canonical_root, canonical_identity())
            .expect("initialize canonical store");
    canonical
        .stage_prepared_import_batch(
            canonical_receipt_id.into(),
            manifest_hash.clone(),
            vec![promotion],
        )
        .expect("stage canonical import");
    if promote_canonical {
        canonical
            .commit_import_batch(canonical_receipt_id, &manifest_hash)
            .expect("promote canonical import");
    }
    canonical.close().expect("close canonical store");
}

#[cfg(feature = "test-support")]
fn prepare_legacy_startup_fixture(root: &Path, materialized_definition_status: &str) {
    prepare_legacy_startup_fixture_for_topic(
        root,
        materialized_definition_status,
        "topic:materialized",
    );
}

#[cfg(feature = "test-support")]
fn prepare_legacy_startup_fixture_for_topic(
    root: &Path,
    materialized_definition_status: &str,
    materialized_topic_id: &str,
) -> String {
    let database_path = root.join("state/synthesis.db");
    fs::create_dir_all(database_path.parent().expect("state parent")).expect("state root");
    create_legacy_test_database(&database_path).expect("legacy database");
    insert_legacy_test_topic_graph_rows(
        &database_path,
        &[
            (
                materialized_topic_id,
                "materialized",
                materialized_definition_status,
            ),
            ("topic:planned", "placeholder", "placeholder"),
            ("topic:stale", "placeholder", "stale"),
            ("topic:deleted-materialized", "materialized", "deleted"),
            ("topic:deleted-placeholder", "placeholder", "deleted"),
        ],
    )
    .expect("legacy graph rows");

    let prepared = prepare_topic(CanonicalTopicDraft {
        topic_id: materialized_topic_id.into(),
        manifest: json!({
            "schema":"topic.manifest.v1",
            "sections":{"summary":{"path":"summary.json"},"topic":{"path":"topic.json"}},
            "topic_id":materialized_topic_id,
        }),
        artifact: json!({"schema":"topic.artifact.v1","title":materialized_topic_id}),
        metadata: json!({
            "data":{
                "topic_id":materialized_topic_id,
                "updated_at":"2026-08-15T00:00:00.000Z",
                "bundle_hash":"legacy-bundle",
            }
        }),
        sections: BTreeMap::from([
            ("summary".into(), json!({"text":"ready"})),
            ("topic".into(), json!({"id":materialized_topic_id,"title":materialized_topic_id,"definition":"definition"})),
        ]),
        markdown: BTreeMap::from([("synthesis.md".into(), "# Materialized\n".into())]),
    })
    .expect("prepare canonical topic");
    let canonical_path_id = prepared.view().path_id;
    let canonical_root = root.join("data/synthesis");
    let mut canonical =
        CanonicalStore::initialize_production(&canonical_root, canonical_identity())
            .expect("initialize canonical");
    let receipt_id = "receipt:legacy-fixture";
    let source_hash = "a".repeat(64);
    canonical
        .stage_prepared_import_batch(
            receipt_id.into(),
            source_hash.clone(),
            vec![prepared.for_promotion(None)],
        )
        .expect("stage canonical topic");
    canonical
        .commit_import_batch(receipt_id, &source_hash)
        .expect("commit canonical topic");
    canonical.close().expect("close canonical");
    let current = canonical_root
        .join("topics")
        .join(&canonical_path_id)
        .join("current");
    let metadata_path = current.join("metadata.json");
    let mut metadata: Value =
        serde_json::from_slice(&fs::read(&metadata_path).expect("read metadata"))
            .expect("parse metadata");
    let data = metadata["data"].as_object_mut().expect("metadata data");
    let legacy_metadata_hash =
        canonical_sha256(&Value::Object(data.clone())).expect("metadata hash");
    data.insert("metadata_hash".into(), json!(legacy_metadata_hash));
    fs::write(
        &metadata_path,
        format!(
            "{}\n",
            serde_json::to_string_pretty(&metadata).expect("encode metadata")
        ),
    )
    .expect("write metadata");
    let manifest_path = current.join("manifest.json");
    let mut manifest: Value =
        serde_json::from_slice(&fs::read(&manifest_path).expect("read manifest"))
            .expect("parse manifest");
    manifest["metadata_hash"] = json!(legacy_metadata_hash);
    fs::write(
        &manifest_path,
        format!("{}\n", canonical_json(&manifest).expect("encode manifest")),
    )
    .expect("write manifest");
    fs::remove_file(canonical_root.join("identity.json")).expect("remove canonical identity");

    let sidecar_root = canonical_root.join("sidecar");
    fs::create_dir_all(&sidecar_root).expect("legacy sidecar root");
    let write_source = |name: &str, field: &str, value: Value| {
        let mut topics = serde_json::Map::new();
        topics.insert(materialized_topic_id.into(), value);
        let mut data = serde_json::Map::new();
        data.insert(field.into(), Value::Object(topics));
        fs::write(
            sidecar_root.join(name),
            serde_json::to_vec_pretty(&json!({"data":data})).expect("legacy source json"),
        )
        .expect("write legacy source");
    };
    write_source(
        "topic-definitions.json",
        "topics",
        json!({"id":materialized_topic_id,"title":materialized_topic_id,"definition":"definition"}),
    );
    write_source(
        "resolvers.json",
        "resolvers",
        json!({"tag":materialized_topic_id}),
    );
    write_source(
        "resolved-paper-sets.json",
        "paper_sets",
        json!({"papers":[]}),
    );
    canonical_path_id
}

fn run_until_ready_then_shutdown(config_path: &Path, discovery_path: &Path, lifecycle_token: &str) {
    let (mut child, port) = start_until_ready(config_path, discovery_path);
    assert_eq!(shutdown(port, lifecycle_token)["ok"], true);
    assert!(wait_for_exit(&mut child).success());
}

fn start_until_ready(config_path: &Path, discovery_path: &Path) -> (Child, u16) {
    let mut child = Command::new(env!("CARGO_BIN_EXE_synthesis-sidecar"))
        .arg("serve")
        .arg("--config")
        .arg(config_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::inherit())
        .spawn()
        .expect("spawn sidecar");
    let discovery = wait_for_discovery(&mut child, discovery_path);
    let port = discovery["port"].as_u64().expect("discovery port") as u16;
    (child, port)
}

fn wait_for_discovery(child: &mut Child, path: &Path) -> Value {
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        if let Ok(bytes) = fs::read(path)
            && let Ok(discovery) = serde_json::from_slice(&bytes)
        {
            return discovery;
        }
        if let Some(status) = child.try_wait().expect("sidecar status") {
            panic!("sidecar exited before ready: {status}");
        }
        assert!(Instant::now() < deadline, "sidecar ready deadline");
        thread::sleep(Duration::from_millis(10));
    }
}

fn wait_for_exit(child: &mut Child) -> ExitStatus {
    let deadline = Instant::now() + Duration::from_secs(5);
    loop {
        if let Some(status) = child.try_wait().expect("sidecar status") {
            return status;
        }
        if Instant::now() >= deadline {
            child.kill().expect("kill timed-out sidecar");
            panic!("sidecar exit deadline");
        }
        thread::sleep(Duration::from_millis(10));
    }
}

fn call(
    port: u16,
    lifecycle_token: &str,
    request_id: &str,
    capability: &str,
    payload: Value,
) -> Value {
    let body = serde_json::to_vec(&json!({
        "protocol":"synthesis-sidecar.v1",
        "requestId":request_id,
        "profileId":"1".repeat(64),
        "capability":capability,
        "payload":payload
    }))
    .expect("call request");
    let mut stream = TcpStream::connect(("127.0.0.1", port)).expect("sidecar connection");
    stream
        .set_read_timeout(Some(Duration::from_secs(10)))
        .expect("call read timeout");
    stream
        .set_write_timeout(Some(Duration::from_secs(10)))
        .expect("call write timeout");
    let mut request = format!(
        "POST /synthesis/v1/call HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {lifecycle_token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    )
    .into_bytes();
    request.extend_from_slice(&body);
    stream
        .write_all(&request)
        .and_then(|_| stream.flush())
        .expect("send call");
    let response = read_http_body(&mut stream, request_id);
    serde_json::from_slice(&response)
        .unwrap_or_else(|error| panic!("{request_id} response JSON: {error}"))
}

fn shutdown(port: u16, lifecycle_token: &str) -> Value {
    call(
        port,
        lifecycle_token,
        "shutdown-1",
        "system.shutdown",
        json!({}),
    )
}

#[test]
fn startup_failure_is_typed_and_never_publishes_discovery() {
    let root = test_root("missing-config");
    let config_path = root.join("config.json");

    let failure = serve(&config_path).expect_err("missing config must fail");

    assert_eq!(failure.phase(), ServePhase::Startup);
    assert!(!failure.code().is_empty());
    assert!(failure.cleanup_issues().is_empty());
    assert!(!root.join("discovery.json").exists());
}

#[test]
fn partial_startup_failure_releases_ownership_without_publishing_ready() {
    let root = test_root("partial-startup");
    let reverse_host = ReverseHost::start();
    let (config_path, discovery_path, _) = write_launch_config(&root, reverse_host.port);
    fs::create_dir_all(root.join("state")).expect("state root");
    fs::write(root.join("state/synthesis.db"), []).expect("partial repository source");

    let first = serve(&config_path).expect_err("partial source must fail");
    let second = serve(&config_path).expect_err("released ownership must permit retry");

    assert_eq!(first.phase(), ServePhase::Startup);
    assert_eq!(first.code(), "synthesis_source_state_incomplete");
    assert_eq!(second.code(), first.code());
    assert!(!discovery_path.exists());

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove partial startup root");
}

#[test]
#[cfg(feature = "test-support")]
fn legacy_graph_only_topics_do_not_block_native_startup() {
    let root = test_root("legacy-graph-only-startup");
    let reverse_host = ReverseHost::start();
    prepare_legacy_startup_fixture(&root, "has_synthesis");
    CanonicalStore::preflight_legacy_production(
        &root.join("data/synthesis"),
        &std::collections::BTreeSet::from(["topic:materialized".to_owned()]),
        &std::collections::BTreeSet::from([
            "topic:deleted-materialized".to_owned(),
            "topic:deleted-placeholder".to_owned(),
            "topic:planned".to_owned(),
            "topic:stale".to_owned(),
        ]),
    )
    .expect("valid legacy canonical fixture");
    let source_path = root.join("data/synthesis/sidecar/topic-definitions.json");
    let source_before = fs::read(&source_path).expect("legacy source before");
    let (config_path, discovery_path, lifecycle_token) =
        write_launch_config(&root, reverse_host.port);

    run_until_ready_then_shutdown(&config_path, &discovery_path, &lifecycle_token);

    let repository = Repository::open_production(
        &root.join("state/synthesis.db"),
        repository_identity(),
        "2026-08-15T00:01:00.000Z",
    )
    .expect("reopen migrated repository");
    repository.close().expect("close migrated repository");
    let topic_ids = read_test_topic_graph_rows(&root.join("state/synthesis.db"))
        .expect("read migrated graph rows")
        .into_iter()
        .map(|(topic_id, _, _)| topic_id)
        .collect::<Vec<_>>();
    assert_eq!(
        topic_ids,
        vec![
            "topic:deleted-materialized",
            "topic:deleted-placeholder",
            "topic:materialized",
            "topic:planned",
            "topic:stale",
        ]
    );
    assert_eq!(
        fs::read_dir(root.join("state/synthesis-migration-backups"))
            .expect("migration backup root")
            .count(),
        1
    );
    assert_eq!(
        fs::read(source_path).expect("legacy source after"),
        source_before
    );

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove legacy startup root");
}

#[test]
#[cfg(feature = "test-support")]
fn historical_unicode_topic_path_does_not_block_native_startup() {
    let root = test_root("legacy-unicode-topic-path-startup");
    let reverse_host = ReverseHost::start();
    let canonical_path_id =
        prepare_legacy_startup_fixture_for_topic(&root, "has_synthesis", "中文主题");
    assert_eq!(
        canonical_path_id,
        canonical_topic_path_id("中文主题").expect("canonical path id")
    );
    let canonical_root = root.join("data/synthesis");
    let canonical_topic_root = canonical_root.join("topics").join(&canonical_path_id);
    let legacy_topic_root = canonical_root.join("topics/63974b299");
    fs::rename(&canonical_topic_root, &legacy_topic_root).expect("install historical path");
    let legacy_assets = legacy_topic_root.join("current/assets");
    fs::create_dir(&legacy_assets).expect("legacy HTML cache directory");
    let cached_html = legacy_assets.join("topic-detail.html");
    let cached_metadata = legacy_assets.join("topic-detail.html.metadata.json");
    fs::write(&cached_html, "<html>Old Topic export</html>").expect("cached export");
    fs::write(&cached_metadata, "{}").expect("cached export metadata");
    let artifact_path = legacy_topic_root.join("current/artifact.json");
    let artifact_before = fs::read(&artifact_path).expect("legacy artifact before");
    let metadata_path = legacy_topic_root.join("current/metadata.json");
    let metadata_before = fs::read(&metadata_path).expect("legacy metadata before");
    let (config_path, discovery_path, lifecycle_token) =
        write_launch_config(&root, reverse_host.port);

    run_until_ready_then_shutdown(&config_path, &discovery_path, &lifecycle_token);

    let mut canonical =
        CanonicalStore::open_production(&canonical_root, canonical_identity()).expect("reopen");
    let state = canonical
        .read_topic("中文主题")
        .expect("read migrated topic");
    let CanonicalTopicState::Ready(view) = state else {
        panic!("expected historical Unicode topic to remain readable");
    };
    assert_eq!(view.path_id, canonical_path_id);
    assert!(view.markdown.contains_key("synthesis.md"));
    assert!(!canonical_topic_root.join("current/assets").exists());
    assert_eq!(
        fs::read_to_string(&cached_html).expect("retain historical export"),
        "<html>Old Topic export</html>"
    );
    assert_eq!(
        fs::read_to_string(&cached_metadata).expect("retain historical export metadata"),
        "{}"
    );
    let updated = prepare_topic(CanonicalTopicDraft {
        topic_id: "中文主题".into(),
        manifest: json!({
            "schema":"topic.manifest.v1",
            "topic_id":"中文主题",
            "sections":{"summary":{"path":"summary.json"}}
        }),
        artifact: json!({"schema":"topic.artifact.v1","title":"中文主题","version":2}),
        metadata: json!({"data":{"topic_id":"中文主题","version":2}}),
        sections: BTreeMap::from([("summary".into(), json!({"text":"updated"}))]),
        markdown: BTreeMap::from([("synthesis.md".into(), "# 中文主题\n\nupdated\n".into())]),
    })
    .expect("prepare update");
    canonical
        .promote_prepared(updated.for_promotion(Some(view.basis.clone())))
        .expect("promote updated topic");
    assert!(
        canonical_root
            .join("topics")
            .join(&canonical_path_id)
            .join("current/artifact.json")
            .is_file()
    );
    assert!(
        canonical
            .archive_current("中文主题", "legacy-unicode-deleted")
            .expect("archive updated topic")
    );
    canonical.close().expect("close canonical");
    assert_eq!(
        fs::read(artifact_path).expect("legacy artifact after"),
        artifact_before
    );
    assert_eq!(
        fs::read(metadata_path).expect("legacy metadata after"),
        metadata_before
    );
    assert!(
        canonical_root
            .join("deleted/legacy-unicode-deleted/current/artifact.json")
            .is_file()
    );

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove historical unicode startup root");
}

#[test]
#[cfg(feature = "test-support")]
fn legacy_topic_startup_preserves_healthy_topics_and_retries_the_failed_topic() {
    let root = test_root("legacy-partial-topics");
    let reverse_host = ReverseHost::start();
    let database_path = root.join("state/synthesis.db");
    let canonical_root = root.join("data/synthesis");
    let ids = ["alpha", "broken", "omega"];
    for id in ids {
        let source = test_root(id);
        let path_id = prepare_legacy_startup_fixture_for_topic(&source, "has_synthesis", id);
        let source_root = source.join("data/synthesis");
        fs::create_dir_all(canonical_root.join("topics")).expect("create topics root");
        fs::rename(
            source_root.join("topics").join(path_id),
            canonical_root.join("topics").join(id),
        )
        .expect("install historical topic");
        for (name, field) in [
            ("topic-definitions.json", "topics"),
            ("resolvers.json", "resolvers"),
            ("resolved-paper-sets.json", "paper_sets"),
        ] {
            let dir = canonical_root.join("sidecar");
            fs::create_dir_all(&dir).expect("create legacy sidecar root");
            let mut merged: Value = fs::read(dir.join(name))
                .map(|bytes| serde_json::from_slice(&bytes).expect("parse merged legacy source"))
                .unwrap_or_else(|_| json!({"data":{(field):{}}}));
            let entry: Value =
                serde_json::from_slice(&fs::read(source_root.join("sidecar").join(name)).unwrap())
                    .expect("parse legacy source");
            merged["data"][field][id] = entry["data"][field][id].clone();
            fs::write(dir.join(name), serde_json::to_vec(&merged).unwrap()).unwrap();
        }
    }
    fs::create_dir_all(database_path.parent().unwrap()).expect("create state root");
    create_legacy_test_database(&database_path).expect("legacy database");
    let rows = ids.map(|id| (id, "materialized", "has_synthesis"));
    insert_legacy_test_topic_graph_rows(&database_path, &rows).expect("legacy graph rows");
    for id in ids {
        let artifact = json!({"schema":"topic.artifact.v1","title":id});
        synthesis_repository::insert_legacy_test_topic_interest(
            &database_path,
            id,
            &canonical_sha256(&artifact).unwrap(),
        )
        .unwrap();
    }

    let broken_source = canonical_root.join("topics/broken/current/sections/summary.json");
    let missing_section = fs::read(&broken_source).expect("legacy section bytes");
    fs::remove_file(&broken_source).expect("simulate interrupted legacy write");
    let repaired_path = canonical_root
        .join("topics")
        .join(canonical_topic_path_id("broken").unwrap())
        .join("current");

    for (round, expected) in [&["alpha", "omega"][..], &ids[..], &ids[..], &ids[..]]
        .into_iter()
        .enumerate()
    {
        let (config_path, discovery_path, lifecycle_token) =
            write_launch_config(&root, reverse_host.port);
        let (mut child, port) = start_until_ready(&config_path, &discovery_path);
        let result = call(
            port,
            &"7".repeat(64),
            "list-topic-migrations",
            "client.listTopics",
            json!({"args":[{"cursor":"","limit":10}]}),
        );
        assert_eq!(result["ok"], true, "{result}");
        let mut migrated: Vec<_> = result["data"]["topics"]
            .as_array()
            .expect("list Topic records")
            .iter()
            .map(|topic| topic["topic_id"].as_str().unwrap())
            .collect();
        migrated.sort_unstable();
        assert_eq!(migrated, expected);
        if expected.len() < ids.len() {
            let detail = call(
                port,
                &"7".repeat(64),
                "unavailable-topic",
                "client.readTopicDetail",
                json!({"args":[{"topicId":"broken"}]}),
            );
            assert_eq!(detail["data"]["status"], "unavailable", "{detail}");
            assert_eq!(
                detail["data"]["diagnostics"][0],
                "canonical_snapshot_incomplete",
            );
        }
        assert_eq!(shutdown(port, &lifecycle_token)["ok"], true);
        assert!(wait_for_exit(&mut child).success());
        let repository = Repository::open_production(
            &database_path,
            repository_identity(),
            "2026-08-15T00:01:00.000Z",
        )
        .expect("open migrated repository");
        assert_eq!(
            repository.list_topic_graph_nodes().unwrap().len(),
            ids.len()
        );
        for id in expected {
            let projection = repository
                .get_topic_application_projection(id)
                .unwrap()
                .unwrap();
            let interest: Value = serde_json::from_str(&projection.interest_metadata_json).unwrap();
            if (*id == "omega" && round > 0)
                || (*id == "alpha" && round >= 2)
                || (*id == "broken" && round == 3)
            {
                assert_eq!(interest, json!({}), "{id}, round {round}");
            } else {
                assert_eq!(
                    interest["include_terms"],
                    json!(["Evidence"]),
                    "{id}, round {round}"
                );
                assert_eq!(interest["methods"], json!(["Dense search"]));
            }
        }
        if round == 0 {
            for id in ["alpha", "omega"] {
                let mut projection = repository
                    .get_topic_application_projection(id)
                    .unwrap()
                    .unwrap();
                projection.interest_metadata_json = "{}".into();
                if id == "omega" {
                    projection.discovery_json =
                        json!({"source_paper_refs":[],"candidate_count":0}).to_string();
                }
                repository
                    .upsert_topic_application_projection(&projection)
                    .unwrap();
            }
        } else if round == 1 {
            // The retained fact no longer agrees with the backup.
            repository.execute("UPDATE synt_topic_application_projection SET interest_metadata_json='{}' WHERE topic_id='alpha'", &[]).unwrap();
            repository.execute("UPDATE synt_topic_interest_metadata SET payload_json=json_set(payload_json,'$.methods',json_array('Other')) WHERE topic_id='alpha'", &[]).unwrap();
        } else if round == 2 {
            repository.execute("UPDATE synt_topic_application_projection SET interest_metadata_json='{}' WHERE topic_id='broken'", &[]).unwrap();
            fs::rename(
                root.join("state/synthesis-migration-backups"),
                root.join("retained-backup"),
            )
            .unwrap();
        }
        repository.close().expect("close migrated repository");

        if expected.len() < ids.len() {
            assert!(!repaired_path.exists());
            assert!(!broken_source.exists());
            fs::write(&broken_source, &missing_section).expect("restore legacy section");
        } else {
            assert!(repaired_path.is_dir());
            assert_eq!(fs::read(&broken_source).unwrap(), missing_section);
        }
    }
}

#[test]
#[cfg(feature = "test-support")]
fn invalid_legacy_topic_state_fails_before_migration_and_releases_ownership() {
    let root = test_root("invalid-legacy-topic-state");
    let reverse_host = ReverseHost::start();
    prepare_legacy_startup_fixture(&root, "stale");
    let database_path = root.join("state/synthesis.db");
    let database_before = fs::read(&database_path).expect("database before");
    let source_path = root.join("data/synthesis/sidecar/topic-definitions.json");
    let source_before = fs::read(&source_path).expect("canonical source before");
    let (config_path, discovery_path, _) = write_launch_config(&root, reverse_host.port);

    let first = serve(&config_path).expect_err("invalid graph state must fail");
    let second = serve(&config_path).expect_err("released ownership must permit retry");

    assert_eq!(first.phase(), ServePhase::Startup);
    assert_eq!(first.code(), "repository_legacy_topic_graph_state_invalid");
    assert_eq!(second.code(), first.code());
    assert!(!discovery_path.exists());
    assert_eq!(
        fs::read(database_path).expect("database after"),
        database_before
    );
    assert_eq!(
        fs::read(source_path).expect("canonical source after"),
        source_before
    );

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove invalid legacy root");
}

#[test]
fn ready_startup_rolls_forward_a_committed_durable_import() {
    let root = test_root("durable-import-roll-forward");
    let reverse_host = ReverseHost::start();
    let (config_path, discovery_path, lifecycle_token) =
        write_launch_config(&root, reverse_host.port);
    prepare_import_crash_window(
        &root,
        Some("receipt:startup-recovery"),
        "receipt:startup-recovery",
        false,
    );
    run_until_ready_then_shutdown(&config_path, &discovery_path, &lifecycle_token);

    let mut repository = Repository::open_production(
        &root.join("state/synthesis.db"),
        repository_identity(),
        "2026-08-15T00:01:00.000Z",
    )
    .expect("reopen repository");
    assert!(
        repository
            .capture_durable_import_state()
            .expect("capture recovered import")
            .commit_receipt
            .is_none()
    );
    repository.close().expect("close repository");
    let canonical =
        CanonicalStore::open_production(&root.join("data/synthesis"), canonical_identity())
            .expect("reopen canonical store");
    assert_eq!(
        canonical
            .inspect("topic:startup-recovery")
            .expect("inspect recovered topic")["status"],
        "ready"
    );
    canonical.close().expect("close canonical store");

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove recovery root");
}

#[test]
fn ready_startup_discards_an_uncommitted_durable_import_batch() {
    let root = test_root("durable-import-discard");
    let reverse_host = ReverseHost::start();
    let (config_path, discovery_path, lifecycle_token) =
        write_launch_config(&root, reverse_host.port);
    prepare_import_crash_window(&root, None, "receipt:startup-recovery", false);

    run_until_ready_then_shutdown(&config_path, &discovery_path, &lifecycle_token);

    assert!(!root.join("data/synthesis/import-batch.json").exists());
    let canonical =
        CanonicalStore::open_production(&root.join("data/synthesis"), canonical_identity())
            .expect("reopen canonical store");
    assert_eq!(
        canonical
            .inspect("topic:startup-recovery")
            .expect("inspect discarded topic")["status"],
        "absent"
    );
    canonical.close().expect("close canonical store");

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove discard root");
}

#[test]
fn ready_startup_clears_a_receipt_after_completed_canonical_promotion() {
    let root = test_root("durable-import-verify");
    let reverse_host = ReverseHost::start();
    let (config_path, discovery_path, lifecycle_token) =
        write_launch_config(&root, reverse_host.port);
    prepare_import_crash_window(
        &root,
        Some("receipt:startup-recovery"),
        "receipt:startup-recovery",
        true,
    );

    run_until_ready_then_shutdown(&config_path, &discovery_path, &lifecycle_token);

    let mut repository = Repository::open_production(
        &root.join("state/synthesis.db"),
        repository_identity(),
        "2026-08-15T00:01:00.000Z",
    )
    .expect("reopen repository");
    assert!(
        repository
            .capture_durable_import_state()
            .expect("capture verified import")
            .commit_receipt
            .is_none()
    );
    repository.close().expect("close repository");

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove verified root");
}

#[test]
fn inconsistent_durable_import_evidence_fails_before_ready() {
    let root = test_root("durable-import-mismatch");
    let reverse_host = ReverseHost::start();
    let (config_path, discovery_path, _) = write_launch_config(&root, reverse_host.port);
    prepare_import_crash_window(
        &root,
        Some("receipt:startup-recovery"),
        "receipt:different",
        false,
    );

    let failure = serve(&config_path).expect_err("mismatched import must fail startup");

    assert_eq!(failure.phase(), ServePhase::Startup);
    assert_eq!(failure.code(), "canonical_import_receipt_mismatch");
    assert!(!discovery_path.exists());
    assert!(root.join("data/synthesis/import-batch.json").exists());

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove mismatch root");
}

#[test]
fn discovery_is_the_ready_commit_and_shutdown_receipt_precedes_terminal_cleanup() {
    let root = test_root("ready-shutdown");
    let reverse_host = ReverseHost::start();
    let (config_path, discovery_path, lifecycle_token) =
        write_launch_config(&root, reverse_host.port);
    let mut child = Command::new(env!("CARGO_BIN_EXE_synthesis-sidecar"))
        .arg("serve")
        .arg("--config")
        .arg(&config_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::inherit())
        .spawn()
        .expect("spawn sidecar");

    let discovery = wait_for_discovery(&mut child, &discovery_path);
    assert_eq!(discovery["schema"], "synthesis-sidecar-discovery.v5");
    assert_eq!(discovery["lifecycleState"], "ready");
    let port = discovery["port"].as_u64().expect("discovery port") as u16;

    let receipt = shutdown(port, &lifecycle_token);
    assert_eq!(receipt["ok"], true);
    assert_eq!(receipt["data"]["accepted"], true);
    assert_eq!(receipt["data"]["lifecycleState"], "stopping");
    assert!(wait_for_exit(&mut child).success());
    assert!(!discovery_path.exists());

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove lifecycle root");
}

#[test]
fn parent_input_close_exits_successfully_and_removes_discovery() {
    let root = test_root("parent-eof-shutdown");
    let reverse_host = ReverseHost::start();
    let (config_path, discovery_path, _) = write_launch_config(&root, reverse_host.port);
    fs::create_dir_all(discovery_path.parent().expect("discovery parent"))
        .expect("runtime directory");
    fs::write(&discovery_path, b"stale").expect("stale discovery");
    let previous_session = discovery_path
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .join("previous");
    fs::create_dir_all(&previous_session).expect("previous session");
    fs::write(previous_session.join("discovery.json"), b"stale-ready").expect("previous discovery");
    let mut child = Command::new(env!("CARGO_BIN_EXE_synthesis-sidecar"))
        .arg("serve")
        .arg("--config")
        .arg(&config_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::inherit())
        .spawn()
        .expect("spawn sidecar");

    let discovery = wait_for_discovery(&mut child, &discovery_path);
    assert_eq!(discovery["lifecycleState"], "ready");
    assert!(!previous_session.exists());
    drop(child.stdin.take());
    assert!(wait_for_exit(&mut child).success());
    assert!(!discovery_path.exists());

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove lifecycle root");
}

#[test]
fn canonical_inspect_serves_the_raw_topic_descriptor_shape() {
    let root = test_root("canonical-inspect");
    let reverse_host = ReverseHost::start();
    let (config_path, discovery_path, lifecycle_token) =
        write_launch_config(&root, reverse_host.port);
    let mut child = Command::new(env!("CARGO_BIN_EXE_synthesis-sidecar"))
        .arg("serve")
        .arg("--config")
        .arg(&config_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::inherit())
        .spawn()
        .expect("spawn sidecar");

    let discovery = wait_for_discovery(&mut child, &discovery_path);
    let port = discovery["port"].as_u64().expect("discovery port") as u16;

    let inspected = call(
        port,
        &"7".repeat(64),
        "inspect-1",
        "topics.canonical.inspect",
        json!({"topicId":"r7-canary"}),
    );
    assert_eq!(inspected["ok"], true);
    assert_eq!(inspected["data"]["status"], "absent");
    assert_eq!(inspected["data"]["topicId"], "r7-canary");
    assert_eq!(
        inspected["data"]["pathId"],
        "r7-canary-b5f39102b26023fab9f7c5f06811df5eabd879f920eee05434b7a62b07e44c56"
    );
    assert_eq!(inspected["data"]["manifestHash"], Value::Null);
    assert_eq!(inspected["data"]["sections"], json!([]));
    assert_eq!(inspected["data"]["diagnostics"], json!([]));

    assert_eq!(shutdown(port, &lifecycle_token)["ok"], true);
    assert!(wait_for_exit(&mut child).success());

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove canonical inspect root");
}

#[test]
fn transfer_execution_completes_through_the_real_http_lifecycle() {
    let root = test_root("transfer-execution");
    let reverse_host = ReverseHost::start();
    let (config_path, discovery_path, lifecycle_token) =
        write_launch_config(&root, reverse_host.port);
    let mut child = Command::new(env!("CARGO_BIN_EXE_synthesis-sidecar"))
        .arg("serve")
        .arg("--config")
        .arg(&config_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::inherit())
        .spawn()
        .expect("spawn sidecar");

    let discovery = wait_for_discovery(&mut child, &discovery_path);
    let port = discovery["port"].as_u64().expect("discovery port") as u16;
    let client_token = "7".repeat(64);
    let empty_rows = json!([]);
    let empty_rows_bytes = canonical_json(&empty_rows)
        .expect("canonical empty rows")
        .len();
    let empty_rows_hash = canonical_sha256(&empty_rows).expect("empty rows hash");
    let pages = ["library_nodes", "references"].map(|kind| {
        json!({
            "descriptor":{
                "kind":kind,
                "pageIndex":0,
                "rowCount":0,
                "byteLength":empty_rows_bytes,
                "sha256":empty_rows_hash,
            },
            "rows":empty_rows,
        })
    });
    let manifest_body = json!({
        "transferVersion":"synthesis-citation-graph-build-transfer.v1",
        "encoding":"canonical_json_rows.v1",
        "direction":"input",
        "header":{
            "contractVersion":"synthesis-citation-graph-build.v1",
            "scope":{"kind":"full","sourceIds":[]},
            "rolePriority":[],
        },
        "pages":pages.iter().map(|page| page["descriptor"].clone()).collect::<Vec<_>>(),
    });
    let mut manifest = manifest_body.clone();
    manifest["rootSha256"] =
        Value::String(canonical_sha256(&manifest_body).expect("canonical manifest hash"));
    let begun = call(
        port,
        &client_token,
        "transfer-begin",
        "compute.citation_graph_build_transfer",
        json!({
            "action":"begin",
            "idempotencyKey":"native-process-lifecycle",
            "manifest":manifest,
        }),
    );
    assert_eq!(begun["ok"], true, "begin response: {begun}");
    let session_id = begun["data"]["sessionId"]
        .as_str()
        .expect("transfer session id");
    for (page_index, page) in pages.into_iter().enumerate() {
        let staged = call(
            port,
            &client_token,
            &format!("transfer-page-{page_index}"),
            "compute.citation_graph_build_transfer",
            json!({"action":"put_input_page","sessionId":session_id,"page":page}),
        );
        assert_eq!(staged["ok"], true, "stage response: {staged}");
    }
    let sealed = call(
        port,
        &client_token,
        "transfer-seal",
        "compute.citation_graph_build_transfer",
        json!({"action":"seal_input","sessionId":session_id}),
    );
    assert_eq!(sealed["data"]["state"], "input_sealed");
    let accepted = call(
        port,
        &client_token,
        "transfer-execute",
        "compute.citation_graph_build_transfer",
        json!({"action":"execute","sessionId":session_id}),
    );
    assert_eq!(accepted["ok"], true);
    assert!(matches!(
        accepted["data"]["state"].as_str(),
        Some("queued" | "executing" | "publishing" | "completed")
    ));

    let deadline = Instant::now() + Duration::from_secs(5);
    loop {
        let status = call(
            port,
            &client_token,
            "transfer-status",
            "compute.citation_graph_build_transfer",
            json!({"action":"status","sessionId":session_id}),
        );
        if status["data"]["state"] == "completed" {
            assert_eq!(status["data"]["execution"]["lastFailure"], Value::Null);
            break;
        }
        assert!(
            Instant::now() < deadline,
            "transfer completion deadline; last status: {status}"
        );
        thread::sleep(Duration::from_millis(10));
    }

    assert_eq!(shutdown(port, &lifecycle_token)["ok"], true);
    assert!(wait_for_exit(&mut child).success());

    drop(reverse_host);
    fs::remove_dir_all(root).expect("remove transfer lifecycle root");
}
