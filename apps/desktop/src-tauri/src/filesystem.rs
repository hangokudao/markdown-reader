use crate::path_guard::{ensure_within_root, normalize_relative_path};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

#[cfg(windows)]
use std::os::windows::fs::MetadataExt;

#[cfg(windows)]
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;

static TEMP_FILE_COUNTER: AtomicU64 = AtomicU64::new(0);
static ROOT_ID_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Clone)]
struct SelectedRoot {
    id: u64,
    path: PathBuf,
}

#[derive(Default)]
pub struct AppState {
    root: Mutex<Option<SelectedRoot>>,
    save_lock: Mutex<()>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PathRequest {
    root_id: u64,
    relative_path: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveMarkdownRequest {
    root_id: u64,
    relative_path: String,
    text: String,
    expected_revision: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RootInfo {
    display_path: String,
    name: String,
    root_id: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileSystemEntry {
    kind: EntryKind,
    name: String,
    relative_path: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum EntryKind {
    Directory,
    File,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownDocument {
    text: String,
    revision: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveMarkdownResult {
    revision: String,
}

fn lock_root(state: &AppState, root_id: u64) -> Result<PathBuf, String> {
    let selected = state
        .root
        .lock()
        .map_err(|_| "root 상태 잠금이 손상되었습니다.".to_string())?
        .clone()
        .ok_or_else(|| "먼저 root 폴더를 선택하세요.".to_string())?;

    if selected.id != root_id {
        return Err("폴더가 변경되어 이전 요청을 처리하지 않았습니다.".to_string());
    }

    Ok(selected.path)
}

fn is_markdown_path(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            extension.eq_ignore_ascii_case("md") || extension.eq_ignore_ascii_case("markdown")
        })
}

fn non_reparse_file_type(path: &Path) -> Option<fs::FileType> {
    let metadata = fs::symlink_metadata(path).ok()?;

    if metadata.file_type().is_symlink() {
        return None;
    }

    #[cfg(windows)]
    if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return None;
    }

    Some(metadata.file_type())
}

fn resolve_existing(
    root: &Path,
    relative_path: &str,
    allow_empty: bool,
) -> Result<PathBuf, String> {
    let relative =
        normalize_relative_path(relative_path, allow_empty).map_err(|error| error.to_string())?;
    let mut lexical = root.to_path_buf();
    for component in relative.components() {
        lexical.push(component.as_os_str());
        if non_reparse_file_type(&lexical).is_none() {
            return Err("심볼릭 링크 또는 재파싱 지점은 열 수 없습니다.".to_string());
        }
    }

    let canonical =
        fs::canonicalize(&lexical).map_err(|error| format!("경로를 열 수 없습니다: {error}"))?;
    ensure_within_root(root, &canonical).map_err(|error| error.to_string())?;
    Ok(canonical)
}

fn relative_child(parent: &str, child: &str) -> String {
    if parent.is_empty() {
        child.to_string()
    } else {
        format!("{parent}/{child}")
    }
}

fn display_path(path: &Path) -> String {
    let value = path.display().to_string();

    #[cfg(windows)]
    {
        if let Some(network_path) = value.strip_prefix(r"\\?\UNC\") {
            return format!(r"\\{network_path}");
        }
        if let Some(local_path) = value.strip_prefix(r"\\?\") {
            return local_path.to_string();
        }
    }

    value
}

fn revision(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn resolve_markdown(root: &Path, relative_path: &str) -> Result<PathBuf, String> {
    let lexical_relative =
        normalize_relative_path(relative_path, false).map_err(|error| error.to_string())?;

    if !is_markdown_path(&lexical_relative) {
        return Err(".md 또는 .markdown 파일만 열 수 있습니다.".to_string());
    }

    let canonical = resolve_existing(root, relative_path, false)?;
    if !canonical.is_file()
        || !is_markdown_path(&canonical)
        || non_reparse_file_type(&canonical).is_none_or(|kind| !kind.is_file())
    {
        return Err("요청한 경로가 Markdown 파일이 아닙니다.".to_string());
    }

    Ok(canonical)
}

fn read_document(root: &Path, relative_path: &str) -> Result<MarkdownDocument, String> {
    let canonical = resolve_markdown(root, relative_path)?;
    let bytes = fs::read(&canonical)
        .map_err(|error| format!("Markdown 파일을 읽을 수 없습니다: {error}"))?;
    let text = String::from_utf8(bytes.clone())
        .map_err(|error| format!("UTF-8 Markdown 파일이 아닙니다: {error}"))?;

    Ok(MarkdownDocument {
        text,
        revision: revision(&bytes),
    })
}

struct PendingTempFile {
    path: PathBuf,
    keep: bool,
}

impl PendingTempFile {
    fn create(target: &Path) -> Result<(Self, fs::File), String> {
        let directory = target
            .parent()
            .ok_or_else(|| "저장할 폴더를 찾을 수 없습니다.".to_string())?;
        let name = target
            .file_name()
            .and_then(|name| name.to_str())
            .ok_or_else(|| "파일 이름을 처리할 수 없습니다.".to_string())?;

        for _ in 0..32 {
            let id = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = directory.join(format!(
                ".{name}.markdown-reader-{}-{id}.tmp",
                std::process::id()
            ));
            match OpenOptions::new().write(true).create_new(true).open(&path) {
                Ok(file) => return Ok((Self { path, keep: false }, file)),
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
                Err(error) => {
                    return Err(format!("임시 파일을 만들 수 없습니다: {error}"));
                }
            }
        }

        Err("충돌하지 않는 임시 파일 이름을 만들 수 없습니다.".to_string())
    }

    fn disarm(&mut self) {
        self.keep = true;
    }

    fn vacant(target: &Path, role: &str) -> Result<Self, String> {
        let directory = target
            .parent()
            .ok_or_else(|| "저장할 폴더를 찾을 수 없습니다.".to_string())?;
        let name = target
            .file_name()
            .and_then(|name| name.to_str())
            .ok_or_else(|| "파일 이름을 처리할 수 없습니다.".to_string())?;

        for _ in 0..32 {
            let id = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = directory.join(format!(
                ".{name}.markdown-reader-{role}-{}-{id}",
                std::process::id()
            ));
            match fs::symlink_metadata(&path) {
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                    return Ok(Self { path, keep: false });
                }
                Ok(_) => continue,
                Err(error) => return Err(format!("보존 경로를 확인할 수 없습니다: {error}")),
            }
        }

        Err("충돌하지 않는 보존 파일 이름을 만들 수 없습니다.".to_string())
    }
}

impl Drop for PendingTempFile {
    fn drop(&mut self) {
        if !self.keep {
            let _ = fs::remove_file(&self.path);
        }
    }
}

#[cfg(windows)]
fn replace_existing_file(source: &Path, target: &Path, backup: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::ReplaceFileW;

    let mut source_wide: Vec<u16> = source.as_os_str().encode_wide().collect();
    source_wide.push(0);
    let mut target_wide: Vec<u16> = target.as_os_str().encode_wide().collect();
    target_wide.push(0);
    let mut backup_wide: Vec<u16> = backup.as_os_str().encode_wide().collect();
    backup_wide.push(0);

    let result = unsafe {
        ReplaceFileW(
            target_wide.as_ptr(),
            source_wide.as_ptr(),
            backup_wide.as_ptr(),
            0,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };

    if result == 0 {
        return Err(std::io::Error::last_os_error());
    }

    Ok(())
}

#[cfg(not(windows))]
fn replace_existing_file(source: &Path, target: &Path, backup: &Path) -> std::io::Result<()> {
    fs::copy(target, backup)?;
    fs::rename(source, target)
}

fn preserve_target(target: &Path, role: &str) -> Result<PathBuf, String> {
    let mut preserved = PendingTempFile::vacant(target, role)?;
    fs::rename(target, &preserved.path)
        .map_err(|error| format!("교체된 파일을 보존할 수 없습니다: {error}"))?;
    preserved.disarm();
    Ok(preserved.path.clone())
}

fn preserve_bytes(target: &Path, role: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    let directory = target
        .parent()
        .ok_or_else(|| "보존할 폴더를 찾을 수 없습니다.".to_string())?;
    let name = target
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "파일 이름을 처리할 수 없습니다.".to_string())?;

    for _ in 0..32 {
        let id = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
        let path = directory.join(format!(
            ".{name}.markdown-reader-{role}-{}-{id}",
            std::process::id()
        ));
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                let mut preserved = PendingTempFile { path, keep: false };
                file.write_all(bytes)
                    .map_err(|error| format!("보존 파일에 쓸 수 없습니다: {error}"))?;
                file.sync_all()
                    .map_err(|error| format!("보존 파일을 디스크에 기록할 수 없습니다: {error}"))?;
                drop(file);
                preserved.disarm();
                return Ok(preserved.path.clone());
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("보존 파일을 만들 수 없습니다: {error}")),
        }
    }

    Err("충돌하지 않는 보존 파일 이름을 만들 수 없습니다.".to_string())
}

fn rollback_conflicting_replacement(
    target: &Path,
    backup: &mut PendingTempFile,
    draft_bytes: &[u8],
    reason: &str,
) -> Result<(), String> {
    let preserved_draft = match preserve_bytes(target, "conflict-draft", draft_bytes) {
        Ok(path) => path,
        Err(error) => {
            backup.disarm();
            return Err(format!(
                "{reason} 앱 초안을 별도 파일에 보존하지 못해 현재 파일은 건드리지 않았습니다. 외부 버전 백업: {}, 현재 파일: {}. 오류: {error}",
                display_path(&backup.path),
                display_path(target)
            ));
        }
    };
    let draft_revision = revision(draft_bytes);
    let target_bytes = match fs::read(target) {
        Ok(bytes) => bytes,
        Err(error) => {
            backup.disarm();
            return Err(format!(
                "{reason} 현재 파일은 건드리지 않았습니다. 외부 버전 백업: {}, 앱 초안: {}. 현재 파일 확인 오류: {error}",
                display_path(&backup.path),
                display_path(&preserved_draft)
            ));
        }
    };

    if revision(&target_bytes) != draft_revision {
        backup.disarm();
        return Err(format!(
            "{reason} rollback 직전에 파일이 다시 변경되어 현재 파일은 유지했습니다. 외부 버전 백업: {}, 앱 초안: {}.",
            display_path(&backup.path),
            display_path(&preserved_draft)
        ));
    }

    let moved_target = match preserve_target(target, "rollback-target") {
        Ok(path) => path,
        Err(error) => {
            backup.disarm();
            return Err(format!(
                "{reason} 현재 파일을 rollback용 경로로 옮기지 못했습니다. 외부 버전 백업: {}, 앱 초안: {}. 오류: {error}",
                display_path(&backup.path),
                display_path(&preserved_draft)
            ));
        }
    };

    let moved_is_draft = fs::read(&moved_target)
        .ok()
        .is_some_and(|bytes| revision(&bytes) == draft_revision);
    if !moved_is_draft {
        backup.disarm();
        return match fs::rename(&moved_target, target) {
            Ok(()) => Err(format!(
                "{reason} rollback 중 파일이 다시 변경되어 최신 파일을 복구했습니다. 외부 버전 백업: {}, 앱 초안: {}.",
                display_path(&backup.path),
                display_path(&preserved_draft)
            )),
            Err(error) => Err(format!(
                "{reason} rollback 중 바뀐 파일을 원래 위치로 복구하지 못했습니다. 외부 버전 백업: {}, rollback 중 파일: {}, 앱 초안: {}. 오류: {error}",
                display_path(&backup.path),
                display_path(&moved_target),
                display_path(&preserved_draft)
            )),
        };
    }

    backup.disarm();
    match fs::rename(&backup.path, target) {
        Ok(()) => {
            let _ = fs::remove_file(&moved_target);
            Err(format!(
                "{reason} 외부 버전을 복구했고 앱 초안은 {} 에 보존했습니다.",
                display_path(&preserved_draft)
            ))
        }
        Err(error) => Err(format!(
            "{reason} 외부 버전을 복구하지 못했습니다. 외부 버전 백업: {}, rollback 대상: {}, 앱 초안: {}. 오류: {error}",
            display_path(&backup.path),
            display_path(&moved_target),
            display_path(&preserved_draft)
        )),
    }
}

fn finalize_replacement(
    target: &Path,
    backup: &mut PendingTempFile,
    expected_revision: &str,
    draft_bytes: &[u8],
) -> Result<(), String> {
    let backup_bytes = fs::read(&backup.path).map_err(|error| error.to_string());
    let Ok(backup_bytes) = backup_bytes else {
        return rollback_conflicting_replacement(
            target,
            backup,
            draft_bytes,
            "교체 전 원본 백업을 검증하지 못했습니다.",
        );
    };
    if revision(&backup_bytes) != expected_revision {
        return rollback_conflicting_replacement(
            target,
            backup,
            draft_bytes,
            "저장 직전에 파일이 외부에서 변경되었습니다.",
        );
    }

    let draft_revision = revision(draft_bytes);
    if fs::read(target)
        .ok()
        .is_some_and(|bytes| revision(&bytes) == draft_revision)
    {
        return Ok(());
    }

    rollback_conflicting_replacement(
        target,
        backup,
        draft_bytes,
        "파일 교체 후 대상이 다시 변경되어 저장 성공을 확인할 수 없습니다.",
    )
}

fn recover_failed_replacement(
    target: &Path,
    pending: &mut PendingTempFile,
    backup: &mut PendingTempFile,
    expected_revision: &str,
    replace_error: &std::io::Error,
) -> String {
    let target_revision = fs::read(target).ok().map(|bytes| revision(&bytes));
    let backup_revision = fs::read(&backup.path).ok().map(|bytes| revision(&bytes));

    if target_revision.as_deref() == Some(expected_revision) {
        if backup_revision
            .as_deref()
            .is_some_and(|value| value != expected_revision)
        {
            backup.disarm();
            return format!(
                "파일 교체에 실패했습니다. 원본은 유지했고 별도 버전은 {} 에 보존했습니다. 오류: {replace_error}",
                display_path(&backup.path)
            );
        }
        return format!("파일 교체에 실패했지만 원본은 유지했습니다: {replace_error}");
    }

    if backup_revision.is_some() {
        backup.disarm();
        if target.exists() {
            match preserve_target(target, "failed-replacement") {
                Ok(preserved) => {
                    pending.disarm();
                    return match fs::rename(&backup.path, target) {
                        Ok(()) => format!(
                            "파일 교체에 실패해 원본을 복구했습니다. 교체 중 생성된 버전은 {} 에 보존했습니다. 오류: {replace_error}",
                            display_path(&preserved)
                        ),
                        Err(error) => format!(
                            "파일 교체와 원본 복구에 실패했습니다. 원본 백업: {}, 다른 버전: {}. 오류: {replace_error}; {error}",
                            display_path(&backup.path),
                            display_path(&preserved)
                        ),
                    };
                }
                Err(error) => {
                    pending.disarm();
                    return format!(
                        "파일 교체에 실패했고 현재 파일을 보존 경로로 옮기지 못했습니다. 원본 백업: {}. 오류: {replace_error}; {error}",
                        display_path(&backup.path)
                    );
                }
            }
        }

        return match fs::rename(&backup.path, target) {
            Ok(()) => format!("파일 교체에 실패해 원본을 복구했습니다: {replace_error}"),
            Err(error) => {
                pending.disarm();
                format!(
                    "파일 교체와 원본 복구에 실패했습니다. 원본 백업: {}, 앱 초안: {}. 오류: {replace_error}; {error}",
                    display_path(&backup.path),
                    display_path(&pending.path)
                )
            }
        };
    }

    pending.disarm();
    format!(
        "파일 교체에 실패했고 원본 상태를 확인할 수 없습니다. 앱 초안은 {} 에 보존했습니다. 오류: {replace_error}",
        display_path(&pending.path)
    )
}

fn save_document(
    root: &Path,
    relative_path: &str,
    text: &str,
    expected_revision: &str,
) -> Result<SaveMarkdownResult, String> {
    let canonical = resolve_markdown(root, relative_path)?;
    let current = fs::read(&canonical)
        .map_err(|error| format!("저장 전 파일을 읽을 수 없습니다: {error}"))?;
    if revision(&current) != expected_revision {
        return Err(
            "파일이 외부에서 변경되어 저장하지 않았습니다. 다시 열어 변경 내용을 확인하세요."
                .to_string(),
        );
    }

    let (mut pending, mut file) = PendingTempFile::create(&canonical)?;
    file.write_all(text.as_bytes())
        .map_err(|error| format!("임시 파일에 쓸 수 없습니다: {error}"))?;
    file.sync_all()
        .map_err(|error| format!("임시 파일을 디스크에 기록할 수 없습니다: {error}"))?;
    drop(file);

    let latest = fs::read(&canonical)
        .map_err(|error| format!("파일 교체 전 원본을 확인할 수 없습니다: {error}"))?;
    if revision(&latest) != expected_revision {
        return Err("저장하는 동안 파일이 외부에서 변경되어 저장하지 않았습니다.".to_string());
    }

    let mut backup = PendingTempFile::vacant(&canonical, "backup")?;
    if let Err(error) = replace_existing_file(&pending.path, &canonical, &backup.path) {
        return Err(recover_failed_replacement(
            &canonical,
            &mut pending,
            &mut backup,
            expected_revision,
            &error,
        ));
    }
    finalize_replacement(
        &canonical,
        &mut backup,
        expected_revision,
        text.as_bytes(),
    )?;

    Ok(SaveMarkdownResult {
        revision: revision(text.as_bytes()),
    })
}

fn apply_root(state: &AppState, selected: &Path) -> Result<RootInfo, String> {
    let canonical = fs::canonicalize(selected)
        .map_err(|error| format!("선택한 폴더를 열 수 없습니다: {error}"))?;

    if !canonical.is_dir() {
        return Err("선택한 경로가 폴더가 아닙니다.".to_string());
    }

    let name = canonical
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| canonical.display().to_string());

    let root_id = ROOT_ID_COUNTER.fetch_add(1, Ordering::Relaxed);
    let mut root = state
        .root
        .lock()
        .map_err(|_| "root 상태 잠금이 손상되었습니다.".to_string())?;
    *root = Some(SelectedRoot {
        id: root_id,
        path: canonical.clone(),
    });

    Ok(RootInfo {
        display_path: display_path(&canonical),
        name,
        root_id,
    })
}

#[tauri::command]
pub async fn choose_root(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<RootInfo>, String> {
    let selected = app
        .dialog()
        .file()
        .set_title("Markdown 폴더 선택")
        .blocking_pick_folder();
    let Some(selected) = selected else {
        return Ok(None);
    };
    let path = selected
        .into_path()
        .map_err(|error| format!("선택한 폴더 경로를 처리할 수 없습니다: {error}"))?;
    apply_root(&state, &path).map(Some)
}

#[tauri::command]
pub fn list_directory(
    state: State<'_, AppState>,
    request: PathRequest,
) -> Result<Vec<FileSystemEntry>, String> {
    let root = lock_root(&state, request.root_id)?;
    let directory = resolve_existing(&root, &request.relative_path, true)?;

    if !directory.is_dir() {
        return Err("요청한 경로가 폴더가 아닙니다.".to_string());
    }

    let read_dir =
        fs::read_dir(&directory).map_err(|error| format!("폴더를 읽을 수 없습니다: {error}"))?;
    let mut entries = Vec::new();

    for entry_result in read_dir {
        let Ok(entry) = entry_result else {
            continue;
        };
        let Some(name) = entry.file_name().to_str().map(ToOwned::to_owned) else {
            continue;
        };
        let lexical_path = entry.path();
        let Some(file_type) = non_reparse_file_type(&lexical_path) else {
            continue;
        };
        let Ok(canonical_path) = fs::canonicalize(&lexical_path) else {
            continue;
        };
        if ensure_within_root(&root, &canonical_path).is_err() {
            continue;
        }

        let kind = if file_type.is_dir() && canonical_path.is_dir() {
            if directory.starts_with(&canonical_path) {
                continue;
            }
            EntryKind::Directory
        } else if file_type.is_file()
            && canonical_path.is_file()
            && is_markdown_path(&lexical_path)
            && is_markdown_path(&canonical_path)
        {
            EntryKind::File
        } else {
            continue;
        };

        entries.push(FileSystemEntry {
            kind,
            relative_path: relative_child(&request.relative_path, &name),
            name,
        });
    }

    entries.sort_by(|left, right| {
        let left_group = matches!(left.kind, EntryKind::File);
        let right_group = matches!(right.kind, EntryKind::File);
        left_group
            .cmp(&right_group)
            .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
            .then_with(|| left.name.cmp(&right.name))
    });

    Ok(entries)
}

#[tauri::command]
pub fn read_markdown(
    state: State<'_, AppState>,
    request: PathRequest,
) -> Result<MarkdownDocument, String> {
    let root = lock_root(&state, request.root_id)?;
    read_document(&root, &request.relative_path)
}

#[tauri::command]
pub fn save_markdown(
    state: State<'_, AppState>,
    request: SaveMarkdownRequest,
) -> Result<SaveMarkdownResult, String> {
    save_from_state(&state, &request)
}

fn save_from_state(
    state: &AppState,
    request: &SaveMarkdownRequest,
) -> Result<SaveMarkdownResult, String> {
    let _save_guard = state
        .save_lock
        .lock()
        .map_err(|_| "저장 잠금이 손상되었습니다.".to_string())?;
    let root = lock_root(&state, request.root_id)?;
    save_document(
        &root,
        &request.relative_path,
        &request.text,
        &request.expected_revision,
    )
}

#[cfg(test)]
mod tests {
    use super::{
        apply_root, display_path, finalize_replacement, lock_root, non_reparse_file_type,
        read_document, recover_failed_replacement, resolve_existing, revision, save_document,
        save_from_state, AppState, PendingTempFile, SaveMarkdownRequest,
    };
    use std::fs;
    use std::io::Write;
    use std::path::PathBuf;
    use std::sync::{Arc, Barrier};
    use std::time::{SystemTime, UNIX_EPOCH};

    struct TempTree {
        base: PathBuf,
    }

    impl TempTree {
        fn new() -> Self {
            let unique = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .expect("clock moved backwards")
                .as_nanos();
            let base = std::env::temp_dir().join(format!(
                "markdown-reader-filesystem-{}-{unique}",
                std::process::id()
            ));
            fs::create_dir_all(&base).expect("failed to create temp directory");
            Self { base }
        }
    }

    impl Drop for TempTree {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.base);
        }
    }

    #[test]
    fn accepts_regular_files_and_directories() {
        let tree = TempTree::new();
        let directory = tree.base.join("docs");
        let file = tree.base.join("README.md");
        fs::create_dir(&directory).expect("failed to create directory");
        fs::write(&file, "# Test").expect("failed to create file");

        assert!(non_reparse_file_type(&directory).is_some_and(|kind| kind.is_dir()));
        assert!(non_reparse_file_type(&file).is_some_and(|kind| kind.is_file()));
    }

    #[test]
    fn saves_markdown_and_returns_the_new_revision() {
        let tree = TempTree::new();
        let file = tree.base.join("README.md");
        fs::write(&file, "# Before").expect("failed to create file");
        let root = fs::canonicalize(&tree.base).expect("failed to canonicalize root");
        let before = read_document(&root, "README.md").expect("failed to read document");

        let saved = save_document(&root, "README.md", "# After\n", &before.revision)
            .expect("failed to save document");

        let after = read_document(&root, "README.md").expect("failed to reread document");
        assert_eq!(after.text, "# After\n");
        assert_eq!(after.revision, saved.revision);
        assert!(fs::read_dir(&tree.base).unwrap().all(|entry| !entry
            .unwrap()
            .file_name()
            .to_string_lossy()
            .contains("markdown-reader")));
    }

    #[test]
    fn rejects_requests_from_an_old_root_epoch() {
        let first = TempTree::new();
        let second = TempTree::new();
        let state = AppState::default();
        let first_info = apply_root(&state, &first.base).expect("failed to select first root");
        let second_info = apply_root(&state, &second.base).expect("failed to select second root");

        assert!(lock_root(&state, first_info.root_id).is_err());
        assert_eq!(
            lock_root(&state, second_info.root_id).unwrap(),
            fs::canonicalize(&second.base).unwrap()
        );
    }

    #[test]
    fn serializes_two_saves_with_the_same_revision() {
        let tree = TempTree::new();
        let file = tree.base.join("README.md");
        fs::write(&file, "original").expect("failed to create file");
        let state = Arc::new(AppState::default());
        let root = apply_root(&state, &tree.base).expect("failed to select root");
        let canonical_root = lock_root(&state, root.root_id).expect("failed to lock root");
        let opened = read_document(&canonical_root, "README.md").expect("failed to read document");
        let barrier = Arc::new(Barrier::new(3));

        let handles: Vec<_> = ["first", "second"]
            .into_iter()
            .map(|text| {
                let state = Arc::clone(&state);
                let barrier = Arc::clone(&barrier);
                let request = SaveMarkdownRequest {
                    root_id: root.root_id,
                    relative_path: "README.md".to_string(),
                    text: text.to_string(),
                    expected_revision: opened.revision.clone(),
                };
                std::thread::spawn(move || {
                    barrier.wait();
                    save_from_state(&state, &request)
                })
            })
            .collect();

        barrier.wait();
        let results: Vec<_> = handles
            .into_iter()
            .map(|handle| handle.join().unwrap())
            .collect();
        assert_eq!(results.iter().filter(|result| result.is_ok()).count(), 1);
        assert_eq!(results.iter().filter(|result| result.is_err()).count(), 1);
    }

    #[test]
    fn restores_a_racing_external_version_and_preserves_the_draft() {
        let tree = TempTree::new();
        let target = tree.base.join("README.md");
        let backup_path = tree.base.join("backup.md");
        fs::write(&target, "draft").expect("failed to create replacement");
        fs::write(&backup_path, "external").expect("failed to create backup");
        let mut backup = PendingTempFile {
            path: backup_path,
            keep: false,
        };

        let error = finalize_replacement(
            &target,
            &mut backup,
            &revision(b"original"),
            b"draft",
        )
        .expect_err("mismatched backup should be treated as a conflict");

        assert!(error.contains("외부에서 변경"));
        assert_eq!(fs::read_to_string(&target).unwrap(), "external");
        assert!(fs::read_dir(&tree.base).unwrap().any(|entry| {
            let path = entry.unwrap().path();
            path != target && fs::read_to_string(path).ok().as_deref() == Some("draft")
        }));
    }

    #[test]
    fn rejects_a_changed_target_even_when_the_backup_matches() {
        let tree = TempTree::new();
        let target = tree.base.join("README.md");
        let backup_path = tree.base.join("backup.md");
        fs::write(&target, "external-after-replacement")
            .expect("failed to create changed target");
        fs::write(&backup_path, "original").expect("failed to create backup");
        let mut backup = PendingTempFile {
            path: backup_path.clone(),
            keep: false,
        };

        let error = finalize_replacement(
            &target,
            &mut backup,
            &revision(b"original"),
            b"app-draft",
        )
        .expect_err("a changed replacement target must not be reported as saved");

        assert!(error.contains("저장 성공을 확인할 수 없습니다"));
        assert_eq!(
            fs::read_to_string(&target).unwrap(),
            "external-after-replacement"
        );
        assert_eq!(fs::read_to_string(&backup_path).unwrap(), "original");
        assert!(fs::read_dir(&tree.base).unwrap().any(|entry| {
            let path = entry.unwrap().path();
            path != target
                && path != backup_path
                && fs::read_to_string(path).ok().as_deref() == Some("app-draft")
        }));
    }

    #[test]
    fn keeps_a_newer_target_and_preserves_the_known_draft_during_rollback() {
        let tree = TempTree::new();
        let target = tree.base.join("README.md");
        let backup_path = tree.base.join("backup.md");
        fs::write(&target, "newest-external").expect("failed to create latest target");
        fs::write(&backup_path, "earlier-external").expect("failed to create backup");
        let mut backup = PendingTempFile {
            path: backup_path.clone(),
            keep: false,
        };

        let error = finalize_replacement(
            &target,
            &mut backup,
            &revision(b"original"),
            b"app-draft",
        )
        .expect_err("a second external edit should stop rollback");

        assert!(error.contains("rollback 직전에 파일이 다시 변경"));
        assert_eq!(fs::read_to_string(&target).unwrap(), "newest-external");
        assert_eq!(fs::read_to_string(&backup_path).unwrap(), "earlier-external");
        assert!(fs::read_dir(&tree.base).unwrap().any(|entry| {
            let path = entry.unwrap().path();
            path != target
                && path != backup_path
                && fs::read_to_string(path).ok().as_deref() == Some("app-draft")
        }));
    }

    #[test]
    fn restores_a_backup_before_cleaning_a_partial_replacement_temp() {
        let tree = TempTree::new();
        let target = tree.base.join("README.md");
        let pending_path;

        {
            let (mut pending, mut pending_file) =
                PendingTempFile::create(&target).expect("failed to create pending file");
            pending_file
                .write_all(b"draft")
                .expect("failed to write draft");
            drop(pending_file);
            pending_path = pending.path.clone();
            let mut backup =
                PendingTempFile::vacant(&target, "backup").expect("failed to reserve backup");
            fs::write(&backup.path, "original").expect("failed to create backup");

            let message = recover_failed_replacement(
                &target,
                &mut pending,
                &mut backup,
                &revision(b"original"),
                &std::io::Error::from_raw_os_error(1177),
            );

            assert!(message.contains("원본을 복구"));
            assert_eq!(fs::read_to_string(&target).unwrap(), "original");
            assert!(pending_path.exists());
        }

        assert!(!pending_path.exists());
        assert_eq!(fs::read_to_string(&target).unwrap(), "original");
    }

    #[test]
    fn rejects_an_external_change_without_overwriting_it() {
        let tree = TempTree::new();
        let file = tree.base.join("README.md");
        fs::write(&file, "original").expect("failed to create file");
        let root = fs::canonicalize(&tree.base).expect("failed to canonicalize root");
        let opened = read_document(&root, "README.md").expect("failed to read document");
        fs::write(&file, "external").expect("failed to simulate external edit");

        let error = save_document(&root, "README.md", "draft", &opened.revision)
            .expect_err("conflicting save should fail");

        assert!(error.contains("외부에서 변경"));
        assert_eq!(fs::read_to_string(&file).unwrap(), "external");
    }

    #[test]
    fn rejects_non_markdown_save_paths() {
        let tree = TempTree::new();
        let file = tree.base.join("notes.txt");
        fs::write(&file, "notes").expect("failed to create file");

        let error = save_document(&tree.base, "notes.txt", "changed", "irrelevant")
            .expect_err("non-Markdown save should fail");

        assert!(error.contains(".md 또는 .markdown"));
        assert_eq!(fs::read_to_string(&file).unwrap(), "notes");
    }

    #[cfg(windows)]
    #[test]
    fn hides_windows_verbatim_prefixes_from_display_paths() {
        assert_eq!(
            display_path(std::path::Path::new(r"\\?\C:\docs")),
            r"C:\docs"
        );
        assert_eq!(
            display_path(std::path::Path::new(r"\\?\UNC\server\share\docs")),
            r"\\server\share\docs"
        );
    }

    #[cfg(windows)]
    #[test]
    fn excludes_windows_directory_links_when_creation_is_allowed() {
        use std::os::windows::fs::symlink_dir;

        let tree = TempTree::new();
        let target = tree.base.join("target");
        let link = tree.base.join("link");
        fs::create_dir(&target).expect("failed to create target directory");
        fs::write(target.join("README.md"), "# Linked").expect("failed to create file");

        if symlink_dir(&target, &link).is_err() {
            return;
        }

        assert!(non_reparse_file_type(&link).is_none());
        assert!(resolve_existing(&tree.base, "link", false).is_err());
        assert!(resolve_existing(&tree.base, "link/README.md", false).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn excludes_unix_directory_links() {
        use std::os::unix::fs::symlink;

        let tree = TempTree::new();
        let target = tree.base.join("target");
        let link = tree.base.join("link");
        fs::create_dir(&target).expect("failed to create target directory");
        symlink(&target, &link).expect("failed to create symlink");

        assert!(non_reparse_file_type(&link).is_none());
        assert!(resolve_existing(&tree.base, "link", false).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn rejects_files_reached_through_a_linked_directory() {
        use std::os::unix::fs::symlink;

        let tree = TempTree::new();
        let target = tree.base.join("target");
        let link = tree.base.join("link");
        fs::create_dir(&target).expect("failed to create target directory");
        fs::write(target.join("README.md"), "# Linked").expect("failed to create file");
        symlink(&target, &link).expect("failed to create symlink");

        assert!(resolve_existing(&tree.base, "link/README.md", false).is_err());
    }
}
