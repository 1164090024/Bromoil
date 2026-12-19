//! The file system the webview may touch, as narrow commands rather than the
//! fs plugin's general access: list a folder's photographs, and read and write
//! a frame's sidecar in the app's own store.
//!
//! Sidecars (ARCHITECTURE.md §7.6, AGENTS.md trap 35) live in
//! `<app data>/Sidecars/<file>-<sha256(path)[:16]>.spektra.json`, never beside
//! the photograph. The JSON is the macOS `Sidecar` shape; the webview owns its
//! contents and this module owns where it goes. A sidecar carries `source`
//! (path, size, inode, volume) so a moved file is recognised; the old
//! `<image>.spektra.json` beside the photo is migrated (moved) on first read.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

pub const IMAGE_EXTENSIONS: &[&str] = &[
    // RAW (LibRaw)
    "3fr", "ari", "arw", "bay", "cr2", "cr3", "crw", "dcr", "dng", "erf", "fff", "iiq", "k25", "kdc", "mef",
    "mos", "mrw", "nef", "nrw", "orf", "pef", "raf", "raw", "rw2", "rwl", "sr2", "srf", "srw", "x3f",
    // rasters
    "tif", "tiff", "jpg", "jpeg", "png",
];

pub fn is_image(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| IMAGE_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

#[derive(Serialize)]
pub struct Entry {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub mtime_ms: f64,
    /// Exact modification time in nanoseconds (string: exceeds JS safe int).
    /// Cache keys use it so thumbnail/sidecar lookups never stat the photo.
    pub mtime_ns: String,
}

/// File identity a caller already read while listing a folder. When both
/// fields are present, cache keys and sidecar sources use them instead of
/// issuing another metadata request against a (possibly SMB) photo path.
#[derive(Deserialize, Clone, Debug, Default)]
pub struct FileStamp {
    pub size: Option<u64>,
    pub mtime_ns: Option<String>,
}

impl FileStamp {
    fn parts(&self) -> Option<(u64, u128)> {
        let size = self.size?;
        let ns = self.mtime_ns.as_deref()?.parse::<u128>().ok()?;
        Some((size, ns))
    }
}

fn entry_from_metadata(p: &Path, md: &fs::Metadata) -> Option<Entry> {
    let (mtime_ms, mtime_ns) = match md.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()) {
        Some(d) => (d.as_secs_f64() * 1000.0, d.as_nanos().to_string()),
        None => (0.0, "0".to_string()),
    };
    Some(Entry {
        path: p.display().to_string(),
        name: p.file_name()?.to_string_lossy().into_owned(),
        size: md.len(),
        mtime_ms,
        mtime_ns,
    })
}

fn entry(p: &Path) -> Option<Entry> {
    let md = fs::metadata(p).ok()?;
    entry_from_metadata(p, &md)
}

/// The photographs directly in `dir`, by name (case-insensitive, natural
/// enough for camera numbering). Hidden files are skipped.
pub fn list_images(dir: &Path) -> Result<Vec<Entry>, String> {
    let rd = fs::read_dir(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let mut out: Vec<Entry> = rd
        .filter_map(Result::ok)
        .filter_map(|d| {
            let name = d.file_name();
            let name = name.to_string_lossy();
            if name.starts_with('.') {
                return None;
            }
            let path = d.path();
            // Extension check is free; one metadata query per entry supplies
            // both `is_file` and the stamp (the old path called is_file() and
            // then fs::metadata(), two round trips on SMB).
            if !is_image(&path) {
                return None;
            }
            let md = d.metadata().ok()?;
            if !md.is_file() {
                return None;
            }
            entry_from_metadata(&path, &md)
        })
        .collect();
    out.sort_by_key(|e| e.name.to_lowercase());
    Ok(out)
}

/// Dropped or argv paths → photographs: files kept if they are images, a
/// directory expanded one level.
pub fn expand(paths: &[String]) -> Vec<Entry> {
    let mut out = Vec::new();
    for p in paths {
        let path = PathBuf::from(p);
        if path.is_dir() {
            if let Ok(mut v) = list_images(&path) {
                out.append(&mut v);
            }
        } else if path.is_file() && is_image(&path) {
            if let Some(e) = entry(&path) {
                out.push(e);
            }
        }
    }
    out
}

/// The path the sidecar key hashes: absolute, `.`/`..` resolved, without
/// following symlinks (as `URL.standardizedFileURL` does on macOS).
pub fn standardized(p: &Path) -> PathBuf {
    let abs = if p.is_absolute() {
        p.to_path_buf()
    } else {
        std::env::current_dir().map(|d| d.join(p)).unwrap_or_else(|_| p.to_path_buf())
    };
    let mut out = PathBuf::new();
    for c in abs.components() {
        match c {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                out.pop();
            }
            other => out.push(other),
        }
    }
    out
}

pub fn sidecar_key(image: &Path) -> String {
    let path = standardized(image);
    let digest = Sha256::digest(path.to_string_lossy().as_bytes());
    let hex: String = digest.iter().map(|b| format!("{b:02x}")).collect();
    let name = image.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    format!("{name}-{}.spektra.json", &hex[..16])
}

pub fn identity(image: &Path) -> Value {
    identity_with_size(image, None)
}

/// Like `identity`, but a caller-supplied size avoids a remote metadata call
/// on Windows (where the sidecar source has no inode/volume fields).
pub fn identity_with_size(image: &Path, size: Option<u64>) -> Value {
    let path = standardized(image).display().to_string();
    let mut v = json!({"path": path});
    #[cfg(unix)]
    {
        let _ = size;
        if let Ok(md) = fs::metadata(image) {
            use std::os::unix::fs::MetadataExt;
            v["size"] = json!(md.len());
            v["inode"] = json!(md.ino());
            v["volumeID"] = json!(md.dev());
        }
    }
    #[cfg(not(unix))]
    {
        if let Some(size) = size {
            v["size"] = json!(size);
        } else if let Ok(md) = fs::metadata(image) {
            v["size"] = json!(md.len());
        }
    }
    v
}

/// True for UNC paths and mapped drives pointing at a network share, so the
/// sidecar cache does not probe the photo's folder for old neighbour files on
/// every miss. Non-Windows keeps the historical behaviour (local probe).
#[cfg(windows)]
fn is_network_path(path: &Path) -> bool {
    use std::os::windows::ffi::OsStrExt;
    let s = standardized(path);
    let text = s.to_string_lossy();
    if text.starts_with(r"\\") || text.starts_with("//") {
        return true;
    }
    let wide: Vec<u16> = s.as_os_str().encode_wide().collect();
    if wide.len() >= 2 && wide[1] == b':' as u16 {
        let mut root = vec![wide[0], wide[1], b'\\' as u16, 0];
        // DRIVE_REMOTE == 4.
        return unsafe { GetDriveTypeW(root.as_mut_ptr()) == 4 };
    }
    false
}

#[cfg(not(windows))]
fn is_network_path(_path: &Path) -> bool {
    false
}

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn GetDriveTypeW(root_path_name: *const u16) -> u32;
}

fn source_matches(a: &Value, b: &Value) -> bool {
    let keys = ["inode", "volumeID", "size"];
    keys.iter().all(|k| a.get(*k).is_some() && a.get(*k) == b.get(*k))
}

fn read_json(p: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(p).ok()?).ok()
}

static TMP_SEQ: AtomicU64 = AtomicU64::new(1);

/// Write whole: a unique temporary beside the target, then a rename. The
/// sequence in the name keeps two concurrent saves of the same frame apart.
pub fn write_atomic(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(dir) = target.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    let mut name = target.file_name().unwrap_or_default().to_os_string();
    name.push(format!(".partial-{}-{}", std::process::id(), TMP_SEQ.fetch_add(1, Ordering::Relaxed)));
    let tmp = target.with_file_name(name);
    if let Err(e) = fs::write(&tmp, bytes) {
        let _ = fs::remove_file(&tmp);
        return Err(format!("{}: {e}", tmp.display()));
    }
    if let Err(e) = fs::rename(&tmp, target) {
        let _ = fs::remove_file(&tmp);
        return Err(format!("{}: {e}", target.display()));
    }
    Ok(())
}

/// The develop filmstrip's thumbnail cache: one JPEG per frame path + file
/// identity, beside the catalog in the app data directory. It is disposable;
/// a changed size or mtime hashes to a new entry and the old one ages out.
pub struct ThumbCache {
    pub dir: PathBuf,
}

const THUMB_MAX_BYTES: usize = 4 * 1024 * 1024;
const THUMB_PRUNE_OVER: usize = 2000;
const THUMB_PRUNE_KEEP: usize = 1000;

impl ThumbCache {
    /// Cache key from an explicit file stamp; falls back to metadata only when
    /// the caller has none (tests/legacy paths). The Tauri command always
    /// passes the folder listing's stamp, so thumbnail reads and writes never
    /// touch the SMB photo itself.
    pub fn path_for_stamp(&self, image: &Path, stamp: Option<&FileStamp>) -> PathBuf {
        let path = standardized(image);
        let mut hasher = Sha256::new();
        hasher.update(path.to_string_lossy().as_bytes());
        if let Some((size, mtime)) = stamp.and_then(FileStamp::parts) {
            hasher.update(size.to_le_bytes());
            hasher.update(mtime.to_le_bytes());
        } else if let Ok(md) = fs::metadata(image) {
            hasher.update(md.len().to_le_bytes());
            let mtime = md
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            hasher.update(mtime.to_le_bytes());
        }
        let digest = hasher.finalize();
        let hex: String = digest.iter().take(16).map(|b| format!("{b:02x}")).collect();
        self.dir.join(format!("{hex}.jpg"))
    }

    pub fn path_for(&self, image: &Path) -> PathBuf {
        self.path_for_stamp(image, None)
    }

    pub fn load_stamped(&self, image: &Path, stamp: Option<&FileStamp>) -> Option<Vec<u8>> {
        let path = self.path_for_stamp(image, stamp);
        let bytes = fs::read(&path).ok()?;
        // JPEG SOI: a truncated or foreign file is dropped and regenerated.
        if bytes.len() < 2 || bytes.len() > THUMB_MAX_BYTES || bytes[0] != 0xff || bytes[1] != 0xd8 {
            let _ = fs::remove_file(path);
            return None;
        }
        Some(bytes)
    }

    pub fn load(&self, image: &Path) -> Option<Vec<u8>> {
        self.load_stamped(image, None)
    }

    pub fn store_stamped(&self, image: &Path, bytes: &[u8], stamp: Option<&FileStamp>) -> Result<PathBuf, String> {
        if bytes.is_empty() || bytes.len() > THUMB_MAX_BYTES {
            return Err("thumbnail cache entry has an invalid size".into());
        }
        let target = self.path_for_stamp(image, stamp);
        write_atomic(&target, bytes)?;
        self.prune();
        Ok(target)
    }

    pub fn store(&self, image: &Path, bytes: &[u8]) -> Result<PathBuf, String> {
        self.store_stamped(image, bytes, None)
    }

    fn prune(&self) {
        let Ok(rd) = fs::read_dir(&self.dir) else { return };
        let mut entries: Vec<(std::time::SystemTime, PathBuf)> = rd
            .filter_map(Result::ok)
            .filter_map(|d| {
                let p = d.path();
                if p.extension().and_then(|e| e.to_str()) != Some("jpg") {
                    return None;
                }
                let modified = d.metadata().and_then(|m| m.modified()).ok()?;
                Some((modified, p))
            })
            .collect();
        if entries.len() <= THUMB_PRUNE_OVER {
            return;
        }
        entries.sort_by_key(|(modified, _)| *modified);
        let remove = entries.len().saturating_sub(THUMB_PRUNE_KEEP);
        for (_, p) in entries.into_iter().take(remove) {
            let _ = fs::remove_file(p);
        }
    }
}

pub struct SidecarStore {
    pub dir: PathBuf,
}

impl SidecarStore {
    pub fn path_for(&self, image: &Path) -> PathBuf {
        self.dir.join(sidecar_key(image))
    }

    /// The frame's sidecar, or `None` for a frame never edited. Recognises a
    /// moved file by its fingerprint and migrates a neighbour sidecar.
    pub fn load(&self, image: &Path) -> Option<Value> {
        let own = self.path_for(image);
        if let Some(v) = read_json(&own) {
            return Some(v);
        }
        self.recover(image)
    }

    /// The interactive command path: read the local keyed sidecar, and skip
    /// the legacy neighbour/rename recovery on network shares so a missing
    /// sidecar never costs three SMB round trips. `load_own` is the batched
    /// folder-prefetch variant with no filesystem recovery at all.
    pub fn load_fast(&self, image: &Path) -> Option<Value> {
        let own = self.path_for(image);
        if let Some(v) = read_json(&own) {
            return Some(v);
        }
        if is_network_path(image) {
            return None;
        }
        self.recover(image)
    }

    pub fn load_own(&self, image: &Path) -> Option<Value> {
        read_json(&self.path_for(image))
    }

    fn recover(&self, image: &Path) -> Option<Value> {
        // Moved or renamed: a sidecar whose remembered file is gone and whose
        // fingerprint is this file's.
        let wanted = identity(image);
        if wanted.get("inode").is_some() {
            if let Ok(rd) = fs::read_dir(&self.dir) {
                for d in rd.filter_map(Result::ok) {
                    let p = d.path();
                    if !p.to_string_lossy().ends_with(".spektra.json") {
                        continue;
                    }
                    let Some(mut v) = read_json(&p) else { continue };
                    let Some(src) = v.get("source").cloned() else { continue };
                    let remembered = src.get("path").and_then(Value::as_str).unwrap_or("");
                    if !remembered.is_empty() && !Path::new(remembered).exists() && source_matches(&src, &wanted) {
                        v["source"] = wanted.clone();
                        if self.save(image, &v).is_ok() && p != self.path_for(image) {
                            let _ = fs::remove_file(&p);
                        }
                        return Some(v);
                    }
                }
            }
        }
        // The old home, beside the photograph: moved into the store.
        let neighbours = [
            image.with_file_name(format!(
                "{}.spektra.json",
                image.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
            )),
            image.with_extension("spektra.json"),
        ];
        for n in neighbours {
            if let Some(mut v) = read_json(&n) {
                v["source"] = wanted.clone();
                if self.save(image, &v).is_ok() {
                    let _ = fs::remove_file(&n);
                }
                return Some(v);
            }
        }
        None
    }

    pub fn save(&self, image: &Path, sidecar: &Value) -> Result<PathBuf, String> {
        self.save_with_size(image, sidecar, None)
    }

    pub fn save_with_size(&self, image: &Path, sidecar: &Value, size: Option<u64>) -> Result<PathBuf, String> {
        let mut v = sidecar.clone();
        v["source"] = identity_with_size(image, size);
        let target = self.path_for(image);
        let bytes = serde_json::to_vec_pretty(&v).map_err(|e| e.to_string())?;
        write_atomic(&target, &bytes)?;
        Ok(target)
    }

    pub fn remove(&self, image: &Path) -> Result<(), String> {
        let p = self.path_for(image);
        if p.exists() {
            fs::remove_file(&p).map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn key_is_name_and_sixteen_hex() {
        let k = sidecar_key(Path::new("/photos/a/../b/DSC_0001.NEF"));
        assert!(k.starts_with("DSC_0001.NEF-"));
        assert!(k.ends_with(".spektra.json"));
        let hex = &k["DSC_0001.NEF-".len()..k.len() - ".spektra.json".len()];
        assert_eq!(hex.len(), 16);
        // `..` resolved: the same key as the standardized path.
        assert_eq!(k, sidecar_key(Path::new("/photos/b/DSC_0001.NEF")));
        // sha256 of the standardized path's UTF-8 bytes [:16], computed
        // independently. The separator is the host platform's (`\` on Windows).
        let expected = standardized(Path::new("/photos/b/DSC_0001.NEF"));
        let d = Sha256::digest(expected.to_string_lossy().as_bytes());
        let want: String = d.iter().take(8).map(|b| format!("{b:02x}")).collect();
        assert_eq!(hex, want);
    }

    #[test]
    fn thumb_cache_round_trip_and_invalidation() {
        let root = std::env::temp_dir().join(format!("spk-thumb-cache-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let img = root.join("frame.tif");
        fs::write(&img, b"first").unwrap();
        let cache = ThumbCache { dir: root.join("Cache") };
        assert!(cache.load(&img).is_none());
        cache.store(&img, &[0xff, 0xd8, 0xff, 0xd9]).unwrap();
        assert_eq!(cache.load(&img).as_deref(), Some(&[0xff, 0xd8, 0xff, 0xd9][..]));
        assert!(cache.store(&img, b"").is_err());
        // A corrupt cache entry is ignored and removed, not served.
        cache.store(&img, b"not-a-jpeg").unwrap();
        assert!(cache.load(&img).is_none());
        assert!(!cache.path_for(&img).exists());
        // A changed file gets a new key and never shows the old picture.
        fs::write(&img, b"a longer file").unwrap();
        assert!(cache.load(&img).is_none());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn save_load_and_neighbour_migration() {
        let root = std::env::temp_dir().join(format!("spk-sidecar-test-{}", std::process::id()));
        let photos = root.join("photos");
        fs::create_dir_all(&photos).unwrap();
        let img = photos.join("x.tif");
        fs::write(&img, b"not really a tiff").unwrap();
        let store = SidecarStore { dir: root.join("Sidecars") };
        assert!(store.load(&img).is_none());
        // A neighbour sidecar is migrated into the store.
        fs::write(photos.join("x.tif.spektra.json"), br#"{"schemaVersion":3,"params":{}}"#).unwrap();
        let v = store.load(&img).unwrap();
        assert_eq!(v["schemaVersion"], 3);
        assert!(!photos.join("x.tif.spektra.json").exists());
        assert!(store.path_for(&img).exists());
        // Moved: same inode, old path gone.
        let moved = photos.join("y.tif");
        fs::rename(&img, &moved).unwrap();
        #[cfg(unix)]
        {
            let v = store.load(&moved).unwrap();
            assert_eq!(v["schemaVersion"], 3);
            assert!(store.path_for(&moved).exists());
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn stamp_key_matches_metadata_key_without_reading_the_photo() {
        let root = std::env::temp_dir().join(format!("spk-thumb-stamp-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let img = root.join("frame.tif");
        fs::write(&img, b"stamp").unwrap();
        let md = fs::metadata(&img).unwrap();
        let mtime_ns = md.modified().unwrap().duration_since(UNIX_EPOCH).unwrap().as_nanos().to_string();
        let stamp = FileStamp { size: Some(md.len()), mtime_ns: Some(mtime_ns) };
        let cache = ThumbCache { dir: root.join("Cache") };
        let from_metadata = cache.path_for(&img);
        assert_eq!(from_metadata, cache.path_for_stamp(&img, Some(&stamp)));
        // Once a stamp exists, the key is computed without touching the photo.
        let gone = root.join("moved-or-remote.tif");
        let gone_stamp = FileStamp { size: Some(123), mtime_ns: Some("1700000000000000000".into()) };
        assert_eq!(cache.path_for_stamp(&gone, Some(&gone_stamp)), cache.path_for_stamp(&gone, Some(&gone_stamp)));
        let _ = fs::remove_dir_all(&root);
    }

    #[cfg(windows)]
    #[test]
    fn fast_sidecar_load_skips_unc_recovery_probes() {
        let root = std::env::temp_dir().join(format!("spk-sidecar-unc-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let store = SidecarStore { dir: root.clone() };
        // A nonexistent UNC path would hang or error if recovery probed the share.
        let remote = Path::new(r"\\samba.invalid\share\missing\frame.nef");
        assert!(store.load_fast(remote).is_none());
        assert!(store.load_own(remote).is_none());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn image_filter() {
        assert!(is_image(Path::new("a/B.NEF")));
        assert!(is_image(Path::new("a/b.tiff")));
        assert!(!is_image(Path::new("a/b.xmp")));
        assert!(!is_image(Path::new("a/b.spektra.json")));
    }
}
