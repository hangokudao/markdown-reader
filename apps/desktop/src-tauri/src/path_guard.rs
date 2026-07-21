use std::fmt;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PathGuardError {
    EmptyPath,
    InvalidComponent,
    OutsideRoot,
}

impl fmt::Display for PathGuardError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::EmptyPath => formatter.write_str("빈 파일 경로는 허용되지 않습니다."),
            Self::InvalidComponent => {
                formatter.write_str("상대 경로에 허용되지 않는 구성 요소가 있습니다.")
            }
            Self::OutsideRoot => formatter.write_str("선택한 root 밖의 경로는 허용되지 않습니다."),
        }
    }
}

pub fn normalize_relative_path(input: &str, allow_empty: bool) -> Result<PathBuf, PathGuardError> {
    if input.is_empty() {
        return if allow_empty {
            Ok(PathBuf::new())
        } else {
            Err(PathGuardError::EmptyPath)
        };
    }

    if input.contains('\0') || input.contains(':') {
        return Err(PathGuardError::InvalidComponent);
    }

    let normalized = input.replace('\\', "/");
    if normalized.starts_with('/') {
        return Err(PathGuardError::InvalidComponent);
    }

    let mut relative = PathBuf::new();
    for component in normalized.split('/') {
        if component.is_empty() || component == "." || component == ".." {
            return Err(PathGuardError::InvalidComponent);
        }
        relative.push(component);
    }

    Ok(relative)
}

pub fn ensure_within_root(root: &Path, candidate: &Path) -> Result<(), PathGuardError> {
    if candidate.starts_with(root) {
        Ok(())
    } else {
        Err(PathGuardError::OutsideRoot)
    }
}

#[cfg(test)]
mod tests {
    use super::{ensure_within_root, normalize_relative_path, PathGuardError};
    use std::fs;
    use std::path::PathBuf;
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
                "markdown-reader-path-guard-{}-{unique}",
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
    fn accepts_normal_relative_paths() {
        assert_eq!(
            normalize_relative_path("docs/guide.md", false),
            Ok(PathBuf::from("docs").join("guide.md"))
        );
        assert_eq!(
            normalize_relative_path("docs\\guide.markdown", false),
            Ok(PathBuf::from("docs").join("guide.markdown"))
        );
        assert_eq!(normalize_relative_path("", true), Ok(PathBuf::new()));
    }

    #[test]
    fn rejects_absolute_parent_and_ambiguous_paths() {
        for path in [
            "C:\\Windows\\win.ini",
            "C:relative.md",
            "\\\\server\\share\\README.md",
            "/etc/passwd",
            "../outside.md",
            "docs/../../outside.md",
            "docs\\..\\outside.md",
            "./README.md",
            "docs//README.md",
            "README.md:stream",
        ] {
            assert_eq!(
                normalize_relative_path(path, false),
                Err(PathGuardError::InvalidComponent),
                "path should be rejected: {path}"
            );
        }

        assert_eq!(
            normalize_relative_path("", false),
            Err(PathGuardError::EmptyPath)
        );
    }

    #[test]
    fn rejects_a_canonical_path_outside_root() {
        let tree = TempTree::new();
        let root = tree.base.join("root");
        let outside = tree.base.join("outside");
        fs::create_dir_all(&root).expect("failed to create root");
        fs::create_dir_all(&outside).expect("failed to create outside");

        let canonical_root = fs::canonicalize(root).expect("failed to canonicalize root");
        let canonical_inside =
            fs::canonicalize(canonical_root.join(".")).expect("failed to canonicalize inside path");
        let canonical_outside =
            fs::canonicalize(outside).expect("failed to canonicalize outside path");

        assert_eq!(
            ensure_within_root(&canonical_root, &canonical_inside),
            Ok(())
        );
        assert_eq!(
            ensure_within_root(&canonical_root, &canonical_outside),
            Err(PathGuardError::OutsideRoot)
        );
    }
}
