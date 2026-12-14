// catalog.rs — the SQLite catalog behind the Library view: roots, one row per
// photograph, stars/flags, and a recursive scan. The sidecars keep the edits;
// this file is the index over them.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, params_from_iter, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};

use crate::files;

const SCHEMA_VERSION: i64 = 2;

pub struct Catalog {
    conn: Mutex<Connection>,
    scanning: AtomicBool,
    db_path: PathBuf,
}

#[derive(Serialize, Clone)]
pub struct RootRow {
    pub id: i64,
    pub path: String,
    pub added_at: i64,
    pub last_scan: Option<i64>,
    pub photos: i64,
}

#[derive(Serialize, Clone)]
pub struct PhotoRow {
    pub id: i64,
    pub path: String,
    pub name: String,
    pub dir: String,
    pub ext: String,
    pub size: i64,
    pub mtime_ms: i64,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub make: Option<String>,
    pub model: Option<String>,
    pub lens: Option<String>,
    pub iso: Option<f64>,
    pub shutter: Option<f64>,
    pub aperture: Option<f64>,
    pub focal: Option<f64>,
    pub captured_at: Option<String>,
    pub orientation: Option<i64>,
    pub rating: i64,
    pub flag: String,
    pub missing: bool,
    pub thumb: bool,
}

#[derive(Serialize, Clone)]
pub struct CollectionRow {
    pub id: i64,
    pub name: String,
    pub created_at: i64,
    pub photos: i64,
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
pub struct CatalogQuery {
    pub root: Option<i64>,
    pub collection: Option<i64>,
    pub dir: Option<String>,
    pub search: Option<String>,
    pub min_rating: Option<i64>,
    pub flag: Option<String>,
    /// `Some(true)` lists only photos whose file has disappeared; the default
    /// (`None`/`Some(false)`) keeps the library to files that are present.
    pub missing: Option<bool>,
    pub make: Option<String>,
    pub model: Option<String>,
    pub lens: Option<String>,
    pub from: Option<String>,
    pub to: Option<String>,
    pub sort: Option<String>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn text_col(row: &rusqlite::Row, name: &str) -> rusqlite::Result<Option<String>> {
    row.get::<_, Option<String>>(name)
}

impl Catalog {
    pub fn open(app: &AppHandle) -> Result<Self, String> {
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("Catalog");
        std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        let catalog = Self::open_at(dir.join("catalog.sqlite"))?;
        catalog.import_marks_once(app)?;
        Ok(catalog)
    }

    /// A catalog at an explicit path (tests; `open` adds the app-data path and
    /// the marks import).
    pub fn open_at(db_path: PathBuf) -> Result<Self, String> {
        if let Some(dir) = db_path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        }
        let conn = Connection::open(&db_path).map_err(|e| e.to_string())?;
        conn.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;",
        )
        .map_err(|e| e.to_string())?;
        let catalog = Self {
            conn: Mutex::new(conn),
            scanning: AtomicBool::new(false),
            db_path,
        };
        catalog.migrate()?;
        Ok(catalog)
    }

    pub fn path(&self) -> &Path {
        &self.db_path
    }

    fn migrate(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS roots(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                path TEXT NOT NULL UNIQUE,
                added_at INTEGER NOT NULL,
                last_scan INTEGER
             );
             CREATE TABLE IF NOT EXISTS photos(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                root_id INTEGER NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
                path TEXT NOT NULL UNIQUE,
                dir TEXT NOT NULL,
                name TEXT NOT NULL,
                ext TEXT NOT NULL,
                size INTEGER NOT NULL DEFAULT 0,
                mtime_ms INTEGER NOT NULL DEFAULT 0,
                width INTEGER, height INTEGER,
                make TEXT, model TEXT, lens TEXT,
                iso REAL, shutter REAL, aperture REAL, focal REAL,
                captured_at TEXT, orientation INTEGER,
                rating INTEGER NOT NULL DEFAULT 0,
                flag TEXT NOT NULL DEFAULT 'none',
                missing INTEGER NOT NULL DEFAULT 0,
                scan_token INTEGER NOT NULL DEFAULT 0,
                exif_done INTEGER NOT NULL DEFAULT 0,
                thumb_key TEXT,
                added_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
             );
             CREATE INDEX IF NOT EXISTS photos_dir ON photos(root_id, dir);
             CREATE INDEX IF NOT EXISTS photos_marks ON photos(rating, flag);
             CREATE INDEX IF NOT EXISTS photos_date ON photos(captured_at);
             CREATE TABLE IF NOT EXISTS collections(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                created_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS collection_items(
                collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
                photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
                PRIMARY KEY(collection_id, photo_id)
             );
             CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);",
        )
        .map_err(|e| e.to_string())?;
        let columns: Vec<String> = conn
            .prepare("PRAGMA table_info(photos)")
            .and_then(|mut stmt| {
                let rows = stmt.query_map([], |r| r.get::<_, String>(1))?;
                Ok(rows.flatten().collect())
            })
            .unwrap_or_default();
        if !columns.iter().any(|c| c == "exif_done") {
            conn.execute("ALTER TABLE photos ADD COLUMN exif_done INTEGER NOT NULL DEFAULT 0", [])
                .map_err(|e| e.to_string())?;
        }
        if !columns.iter().any(|c| c == "thumb_key") {
            conn.execute("ALTER TABLE photos ADD COLUMN thumb_key TEXT", [])
                .map_err(|e| e.to_string())?;
        }
        conn.pragma_update(None, "user_version", SCHEMA_VERSION)
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// The old `Library/marks.json` becomes the catalog's stars in place, once.
    /// It runs again after a scan when the JSON had marks but no photo matched
    /// yet (a catalog created before its roots were added).
    pub(crate) fn import_marks_once(&self, app: &AppHandle) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let done: Option<String> = conn
            .query_row("SELECT value FROM meta WHERE key='marks_migrated'", [], |r| r.get(0))
            .optional()
            .map_err(|e| e.to_string())?;
        if done.is_some() {
            return Ok(());
        }
        drop(conn);
        let path = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("Library")
            .join("marks.json");
        let mut entries = 0;
        let mut imported = 0;
        if let Ok(text) = std::fs::read_to_string(&path) {
            if let Ok(Value::Object(map)) = serde_json::from_str::<Value>(&text) {
                let conn = self.conn.lock().map_err(|e| e.to_string())?;
                let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
                for (photo, mark) in map {
                    entries += 1;
                    let rating = mark.get("rating").and_then(Value::as_i64).unwrap_or(0).clamp(0, 5);
                    let flag = mark
                        .get("flag")
                        .and_then(Value::as_str)
                        .filter(|f| *f == "pick" || *f == "reject")
                        .unwrap_or("none");
                    if rating == 0 && flag == "none" {
                        continue;
                    }
                    // Unconditional: the count is rows matched, even unchanged.
                    imported += tx
                        .execute(
                            "UPDATE photos SET rating=?1, flag=?2 WHERE path=?3",
                            params![rating, flag, photo],
                        )
                        .unwrap_or(0);
                }
                tx.commit().map_err(|e| e.to_string())?;
            }
        }
        if entries == 0 || imported > 0 {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            conn.execute(
                "INSERT INTO meta(key,value) VALUES('marks_migrated', ?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                params![now_ms().to_string()],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    /// Distinct camera makes and lenses, for the filter menus. Only rows whose
    /// file is present: a missing photograph's EXIF is stale and usually the
    /// only value that would make a one-item menu.
    pub fn facets(&self) -> Result<Value, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut makes = Vec::new();
        let mut lenses = Vec::new();
        for (column, out) in [("make", &mut makes), ("lens", &mut lenses)] {
            let sql = format!(
                "SELECT DISTINCT {column} FROM photos
                  WHERE {column} IS NOT NULL AND {column}<>'' AND missing=0
                  ORDER BY {column} COLLATE NOCASE"
            );
            let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?;
            *out = rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())?;
        }
        Ok(json!({ "makes": makes, "lenses": lenses }))
    }

    pub fn collections(&self) -> Result<Vec<CollectionRow>, String> {        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT c.id, c.name, c.created_at,
                        (SELECT COUNT(*) FROM collection_items i JOIN photos p ON p.id=i.photo_id
                          WHERE i.collection_id=c.id AND p.missing=0)
                 FROM collections c ORDER BY c.name COLLATE NOCASE",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(CollectionRow { id: r.get(0)?, name: r.get(1)?, created_at: r.get(2)?, photos: r.get(3)? })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())
    }

    pub fn create_collection(&self, name: &str) -> Result<i64, String> {
        let clean = name.trim();
        if clean.is_empty() {
            return Err("a collection needs a name".into());
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("INSERT INTO collections(name,created_at) VALUES(?1,?2)", params![clean, now_ms()])
            .map_err(|e| e.to_string())?;
        Ok(conn.last_insert_rowid())
    }

    pub fn delete_collection(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM collections WHERE id=?1", params![id])
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    pub fn collection_add(&self, id: i64, photos: &[i64]) -> Result<usize, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let mut added = 0;
        for photo in photos {
            added += tx
                .execute(
                    "INSERT OR IGNORE INTO collection_items(collection_id,photo_id) VALUES(?1,?2)",
                    params![id, photo],
                )
                .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(added)
    }

    pub fn collection_remove(&self, id: i64, photos: &[i64]) -> Result<usize, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let mut removed = 0;
        for photo in photos {
            removed += tx
                .execute("DELETE FROM collection_items WHERE collection_id=?1 AND photo_id=?2", params![id, photo])
                .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(removed)
    }

    pub fn roots(&self) -> Result<Vec<RootRow>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT r.id, r.path, r.added_at, r.last_scan,
                        (SELECT COUNT(*) FROM photos p WHERE p.root_id=r.id AND p.missing=0)
                 FROM roots r ORDER BY r.path COLLATE NOCASE",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(RootRow {
                    id: r.get(0)?,
                    path: r.get(1)?,
                    added_at: r.get(2)?,
                    last_scan: r.get(3)?,
                    photos: r.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())
    }

    pub fn add_root(&self, path: &Path) -> Result<i64, String> {
        // Store the path as the user chose it. `canonicalize` on Windows
        // returns a `\\?\` verbatim path, which then would not match the
        // paths the rest of the app (and the host) exchange.
        let text = path.to_string_lossy().trim_end_matches(['\\', '/']).to_string();
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO roots(path,added_at) VALUES(?1,?2) ON CONFLICT(path) DO UPDATE SET added_at=added_at",
            params![text, now_ms()],
        )
        .map_err(|e| e.to_string())?;
        conn.query_row("SELECT id FROM roots WHERE path=?1", params![text], |r| r.get(0))
            .map_err(|e| e.to_string())
    }

    pub fn remove_root(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT thumb_key FROM photos WHERE root_id=?1")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![id], |r| r.get::<_, Option<String>>(0))
            .map_err(|e| e.to_string())?;
        let mut thumbs: Vec<String> = Vec::new();
        for row in rows {
            if let Some(key) = row.map_err(|e| e.to_string())? {
                thumbs.push(key);
            }
        }
        drop(stmt);
        conn.execute("DELETE FROM roots WHERE id=?1", params![id])
            .map_err(|e| e.to_string())?;
        drop(conn);
        for key in thumbs {
            self.delete_thumb(&key);
        }
        Ok(())
    }

    pub fn query(&self, q: &CatalogQuery) -> Result<(Vec<PhotoRow>, i64), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut where_: Vec<String> = Vec::new();
        if q.missing == Some(true) {
            where_.push("missing = 1".into());
        } else {
            where_.push("missing = 0".into());
        }
        let mut values: Vec<rusqlite::types::Value> = Vec::new();
        if let Some(root) = q.root {
            where_.push("root_id = ?".into());
            values.push(root.into());
        }
        if let Some(collection) = q.collection {
            where_.push("id IN (SELECT photo_id FROM collection_items WHERE collection_id = ?)".into());
            values.push(collection.into());
        }
        if let Some(dir) = q.dir.as_ref().filter(|d| !d.is_empty()) {
            where_.push("dir = ?".into());
            values.push(dir.clone().into());
        }
        if let Some(search) = q.search.as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
            where_.push("name LIKE ? ESCAPE '\\'".into());
            let escaped = search.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_");
            values.push(format!("%{escaped}%").into());
        }
        if let Some(min) = q.min_rating.filter(|n| *n > 0) {
            where_.push("rating >= ?".into());
            values.push(min.into());
        }
        if let Some(flag) = q.flag.as_ref().filter(|f| matches!(f.as_str(), "none" | "pick" | "reject")) {
            where_.push("flag = ?".into());
            values.push(flag.clone().into());
        }
        for (column, value) in [("make", &q.make), ("model", &q.model), ("lens", &q.lens)] {
            if let Some(v) = value.as_ref().filter(|v| !v.is_empty()) {
                where_.push(format!("{column} = ?"));
                values.push(v.clone().into());
            }
        }
        if let Some(from) = q.from.as_ref().filter(|v| !v.is_empty()) {
            where_.push("captured_at >= ?".into());
            values.push(from.clone().into());
        }
        if let Some(to) = q.to.as_ref().filter(|v| !v.is_empty()) {
            where_.push("captured_at <= ?".into());
            values.push(format!("{to}T23:59:59").into());
        }
        let where_sql = where_.join(" AND ");
        let total: i64 = conn
            .query_row(
                &format!("SELECT COUNT(*) FROM photos WHERE {where_sql}"),
                params_from_iter(values.iter()),
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;

        let order = match q.sort.as_deref().unwrap_or("name") {
            "date" => "captured_at IS NULL, captured_at DESC, name COLLATE NOCASE",
            "rating" => "rating DESC, name COLLATE NOCASE",
            "added" => "added_at DESC, name COLLATE NOCASE",
            _ => "name COLLATE NOCASE",
        };
        let limit = q.limit.unwrap_or(500).clamp(1, 5000);
        let offset = q.offset.unwrap_or(0).max(0);
        let sql = format!(
            "SELECT id,path,name,dir,ext,size,mtime_ms,width,height,make,model,lens,iso,shutter,aperture,focal,captured_at,orientation,rating,flag,missing,thumb_key
             FROM photos WHERE {where_sql} ORDER BY {order} LIMIT ? OFFSET ?"
        );
        let mut all = values.clone();
        all.push(limit.into());
        all.push(offset.into());
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params_from_iter(all.iter()), |r| {
                Ok(PhotoRow {
                    id: r.get(0)?,
                    path: r.get(1)?,
                    name: r.get(2)?,
                    dir: r.get(3)?,
                    ext: r.get(4)?,
                    size: r.get(5)?,
                    mtime_ms: r.get(6)?,
                    width: r.get(7)?,
                    height: r.get(8)?,
                    make: text_col(r, "make")?,
                    model: text_col(r, "model")?,
                    lens: text_col(r, "lens")?,
                    iso: r.get(12)?,
                    shutter: r.get(13)?,
                    aperture: r.get(14)?,
                    focal: r.get(15)?,
                    captured_at: text_col(r, "captured_at")?,
                    orientation: r.get(17)?,
                    rating: r.get(18)?,
                    flag: r.get(19)?,
                    missing: r.get::<_, i64>(20)? != 0,
                    thumb: r.get::<_, Option<String>>(21)?.is_some(),
                })
            })
            .map_err(|e| e.to_string())?;
        let photos = rows
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|e| e.to_string())?;
        Ok((photos, total))
    }

    pub fn set_marks(&self, paths: &[String], rating: Option<i64>, flag: Option<&str>) -> Result<usize, String> {
        if paths.is_empty() {
            return Ok(0);
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let mut changed = 0;
        for path in paths {
            let n = match (rating, flag) {
                (Some(r), Some(f)) => tx.execute("UPDATE photos SET rating=?1, flag=?2 WHERE path=?3", params![r, f, path]),
                (Some(r), None) => tx.execute("UPDATE photos SET rating=?1 WHERE path=?2", params![r, path]),
                (None, Some(f)) => tx.execute("UPDATE photos SET flag=?1 WHERE path=?2", params![f, path]),
                (None, None) => Ok(0),
            }
            .map_err(|e| e.to_string())?;
            changed += n;
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(changed)
    }

    pub fn marks(&self, paths: &[String]) -> Result<HashMap<String, (i64, String)>, String> {
        let mut out = HashMap::new();
        if paths.is_empty() {
            return Ok(out);
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let placeholders = std::iter::repeat("?").take(paths.len()).collect::<Vec<_>>().join(",");
        let sql = format!("SELECT path,rating,flag FROM photos WHERE path IN ({placeholders})");
        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let values: Vec<rusqlite::types::Value> = paths.iter().map(|p| p.clone().into()).collect();
        let rows = stmt
            .query_map(params_from_iter(values.iter()), |r| {
                Ok((r.get::<_, String>(0)?, (r.get::<_, i64>(1)?, r.get::<_, String>(2)?)))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (path, mark) = row.map_err(|e| e.to_string())?;
            out.insert(path, mark);
        }
        Ok(out)
    }

    /// Point a missing row at the file's new location. A path that already
    /// belongs to another row is merged instead of duplicated: the marks
    /// survive and the missing row is dropped.
    pub fn relink(&self, id: i64, new_path: &str) -> Result<i64, String> {
        let path = Path::new(new_path);
        if !path.is_file() {
            return Err(format!("not a file: {}", path.display()));
        }
        if !files::is_image(path) {
            return Err(format!("not a photograph: {}", path.display()));
        }
        let dir = path.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
        let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let ext = path
            .extension()
            .map(|e| e.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_default();
        let md = std::fs::metadata(path).map_err(|e| format!("{}: {e}", path.display()))?;
        let mtime = md
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0);
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let old: Option<(String, i64, String)> = tx
            .query_row("SELECT thumb_key,rating,flag FROM photos WHERE id=?1", params![id], |r| {
                Ok((r.get::<_, Option<String>>(0)?.unwrap_or_default(), r.get(1)?, r.get(2)?))
            })
            .optional()
            .map_err(|e| e.to_string())?;
        let Some((old_thumb, old_rating, old_flag)) = old else {
            return Err("no such photograph".into());
        };
        let existing: Option<(i64, i64, String)> = tx
            .query_row("SELECT id,rating,flag FROM photos WHERE path=?1 AND id<>?2", params![new_path, id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })
            .optional()
            .map_err(|e| e.to_string())?;
        let now = now_ms();
        // Keep the row under a root that actually owns the new path; otherwise
        // the next scan of the old root would mark it missing again.
        let new_root: Option<i64> = {
            let mut stmt = tx
                .prepare("SELECT id,path FROM roots ORDER BY length(path) DESC")
                .map_err(|e| e.to_string())?;
            let roots = stmt
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                .map_err(|e| e.to_string())?
                .collect::<rusqlite::Result<Vec<_>>>()
                .map_err(|e| e.to_string())?;
            roots
                .into_iter()
                .find(|(_, root)| path.starts_with(Path::new(root)))
                .map(|(root, _)| root)
        };
        let target = if let Some((other_id, other_rating, other_flag)) = existing {
            // Keep the best information from both rows, then drop the stale one.
            let rating = other_rating.max(old_rating);
            let flag = if other_flag == "none" && old_flag != "none" { old_flag.as_str() } else { other_flag.as_str() };
            tx.execute("UPDATE photos SET rating=?1, flag=?2 WHERE id=?3", params![rating, flag, other_id])
                .map_err(|e| e.to_string())?;
            // A collection the missing row belonged to should follow the file.
            tx.execute(
                "INSERT OR IGNORE INTO collection_items(collection_id,photo_id)
                 SELECT collection_id,?1 FROM collection_items WHERE photo_id=?2",
                params![other_id, id],
            )
            .map_err(|e| e.to_string())?;
            tx.execute("DELETE FROM photos WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
            other_id
        } else {
            tx.execute(
                "UPDATE photos SET path=?1,dir=?2,name=?3,ext=?4,size=?5,mtime_ms=?6,
                    missing=0,exif_done=0,thumb_key=NULL,updated_at=?7,root_id=COALESCE(?8,root_id) WHERE id=?9",
                params![new_path, dir, name, ext, md.len() as i64, mtime, now, new_root, id],
            )
            .map_err(|e| e.to_string())?;
            id
        };
        tx.commit().map_err(|e| e.to_string())?;
        if !old_thumb.is_empty() {
            self.delete_thumb(&old_thumb);
        }
        Ok(target)
    }

    pub fn remove_photo(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let thumb: Option<Option<String>> = conn
            .query_row("SELECT thumb_key FROM photos WHERE id=?1", params![id], |r| r.get(0))
            .optional()
            .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM photos WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
        if let Some(Some(key)) = thumb {
            self.delete_thumb(&key);
        }
        Ok(())
    }

    /// Drop every row currently marked missing, for one root or for all.
    pub fn remove_missing(&self, root_id: Option<i64>) -> Result<usize, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let sql = if root_id.is_some() {
            "SELECT id,thumb_key FROM photos WHERE missing=1 AND root_id=?1"
        } else {
            "SELECT id,thumb_key FROM photos WHERE missing=1"
        };
        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        let mut rows = match root_id {
            Some(root) => stmt.query(params![root]),
            None => stmt.query([]),
        }
        .map_err(|e| e.to_string())?;
        let mut removed: Vec<(i64, Option<String>)> = Vec::new();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            removed.push((row.get(0).map_err(|e| e.to_string())?, row.get(1).map_err(|e| e.to_string())?));
        }
        drop(rows);
        drop(stmt);
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        for (id, _) in &removed {
            tx.execute("DELETE FROM photos WHERE id=?1", params![id]).map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
        for (_, thumb) in &removed {
            if let Some(key) = thumb {
                self.delete_thumb(key);
            }
        }
        Ok(removed.len())
    }

    fn thumbs_dir(&self) -> Option<PathBuf> {
        self.db_path.parent().map(|p| p.join("Thumbs"))
    }

    fn delete_thumb(&self, key: &str) {
        let Some(dir) = self.thumbs_dir() else { return };
        let _ = std::fs::remove_file(dir.join(key));
    }

    /// Walk one root (or all of them) and upsert its images. Emits progress on
    /// `catalog-scan`; only one scan runs at a time.
    pub fn scan(&self, app: &AppHandle, root_id: Option<i64>) -> Result<Value, String> {
        self.scan_with(root_id, |event| {
            let _ = app.emit("catalog-scan", event);
        })
    }

    /// The scan proper, with the progress sink injected (the tests use a Vec).
    pub fn scan_with<F: FnMut(Value)>(&self, root_id: Option<i64>, mut emit: F) -> Result<Value, String> {
        if self.scanning.swap(true, Ordering::SeqCst) {
            return Err("a catalog scan is already running".into());
        }
        let result = self.scan_inner(root_id, &mut emit);
        self.scanning.store(false, Ordering::SeqCst);
        result
    }

    fn scan_inner<F: FnMut(Value)>(&self, root_id: Option<i64>, emit: &mut F) -> Result<Value, String> {
        let roots: Vec<(i64, String)> = {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            let mut stmt = conn
                .prepare("SELECT id,path FROM roots ORDER BY id")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                .map_err(|e| e.to_string())?;
            rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())?
        };
        let selected: Vec<(i64, String)> = roots
            .into_iter()
            .filter(|(id, _)| root_id.map(|want| want == *id).unwrap_or(true))
            .collect();
        if selected.is_empty() {
            return Err("no such root".into());
        }
        let token = now_ms();
        let mut added = 0i64;
        let mut updated = 0i64;
        let mut scanned = 0i64;
        for (id, root_path) in &selected {
            let root = PathBuf::from(root_path);
            let mut batch: Vec<(String, String, String, String, i64, i64)> = Vec::new();
            for entry in walkdir::WalkDir::new(&root)
                .follow_links(false)
                .into_iter()
                .filter_entry(|e| {
                    !e.file_name()
                        .to_string_lossy()
                        .starts_with('.')
                })
                .filter_map(Result::ok)
            {
                if !entry.file_type().is_file() {
                    continue;
                }
                let path = entry.path();
                if !files::is_image(path) {
                    continue;
                }
                let Ok(md) = entry.metadata() else { continue };
                let mtime = md
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_millis() as i64)
                    .unwrap_or(0);
                let dir = path.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
                let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
                let ext = path
                    .extension()
                    .map(|e| e.to_string_lossy().to_ascii_lowercase())
                    .unwrap_or_default();
                batch.push((path.to_string_lossy().to_string(), dir, name, ext, md.len() as i64, mtime));
                if batch.len() >= 400 {
                    let (a, u) = self.upsert_batch(*id, token, &batch)?;
                    added += a;
                    updated += u;
                    scanned += batch.len() as i64;
                    batch.clear();
                    emit(json!({"root": id, "phase": "scan", "scanned": scanned, "added": added, "updated": updated}));
                }
            }
            if !batch.is_empty() {
                let (a, u) = self.upsert_batch(*id, token, &batch)?;
                added += a;
                updated += u;
                scanned += batch.len() as i64;
            }
            // Anything this root did not show us is missing, not deleted.
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            let missing = conn
                .execute(
                    "UPDATE photos SET missing=1 WHERE root_id=?1 AND scan_token<>?2 AND missing=0",
                    params![id, token],
                )
                .map_err(|e| e.to_string())?;
            conn.execute(
                "UPDATE roots SET last_scan=?1 WHERE id=?2",
                params![now_ms(), id],
            )
            .map_err(|e| e.to_string())?;
            emit(json!({"root": id, "phase": "root-done", "scanned": scanned, "added": added, "updated": updated, "missing": missing}));
        }
        let enriched = self.enrich(emit).unwrap_or(0);
        emit(json!({"phase": "done", "scanned": scanned, "added": added, "updated": updated, "enriched": enriched}));
        Ok(json!({"scanned": scanned, "added": added, "updated": updated, "enriched": enriched}))
    }

    /// Read EXIF for rows that have never been read (new or changed files).
    /// A RAW is a TIFF container, which `kamadak-exif` reads directly.
    fn enrich<F: FnMut(Value)>(&self, emit: &mut F) -> Result<i64, String> {
        let pending: Vec<(i64, String)> = {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            let mut stmt = conn
                .prepare("SELECT id,path FROM photos WHERE exif_done=0 AND missing=0 LIMIT 50000")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                .map_err(|e| e.to_string())?;
            rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())?
        };
        if pending.is_empty() {
            return Ok(0);
        }
        let mut done = 0i64;
        for (id, path) in &pending {
            let meta = read_exif(Path::new(path));
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            match meta {
                Some(m) => {
                    conn.execute(
                        "UPDATE photos SET make=?1,model=?2,lens=?3,iso=?4,shutter=?5,aperture=?6,focal=?7,captured_at=?8,orientation=?9,width=COALESCE(width,?10),height=COALESCE(height,?11),exif_done=1 WHERE id=?12",
                        params![m.make, m.model, m.lens, m.iso, m.shutter, m.aperture, m.focal, m.captured_at, m.orientation, m.width, m.height, id],
                    )
                    .map_err(|e| e.to_string())?;
                }
                None => {
                    conn.execute("UPDATE photos SET exif_done=1 WHERE id=?1", params![id])
                        .map_err(|e| e.to_string())?;
                }
            }
            done += 1;
            if done % 200 == 0 {
                emit(json!({"phase": "enrich", "enriched": done, "total": pending.len()}));
            }
        }
        emit(json!({"phase": "enrich", "enriched": done, "total": pending.len()}));
        Ok(done)
    }

    pub fn thumb_path(&self, app: &AppHandle, id: i64, ext: &str) -> Result<PathBuf, String> {
        let safe = if ext == "png" || ext == "webp" { ext } else { "jpg" };
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("Catalog")
            .join("Thumbs");
        std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        let _ = id;
        Ok(dir.join(format!("{id}.{safe}")))
    }

    pub fn store_thumb(&self, app: &AppHandle, id: i64, format: &str, bytes: &[u8]) -> Result<String, String> {
        let path = self.thumb_path(app, id, format)?;
        let tmp = path.with_extension("part");
        std::fs::write(&tmp, bytes).map_err(|e| format!("{}: {e}", tmp.display()))?;
        std::fs::rename(&tmp, &path).map_err(|e| format!("{}: {e}", path.display()))?;
        let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("UPDATE photos SET thumb_key=?1 WHERE id=?2", params![name, id])
            .map_err(|e| e.to_string())?;
        Ok(path.to_string_lossy().to_string())
    }

    pub fn thumb_bytes(&self, app: &AppHandle, id: i64) -> Result<Option<Vec<u8>>, String> {
        let key: Option<String> = {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            conn.query_row("SELECT thumb_key FROM photos WHERE id=?1", params![id], |r| r.get(0))
                .optional()
                .map_err(|e| e.to_string())?
                .flatten()
        };
        let Some(key) = key else { return Ok(None) };
        let path = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("Catalog")
            .join("Thumbs")
            .join(key);
        Ok(std::fs::read(path).ok())
    }

    fn upsert_batch(&self, root_id: i64, token: i64, batch: &[(String, String, String, String, i64, i64)]) -> Result<(i64, i64), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let now = now_ms();
        let mut added = 0;
        let mut updated = 0;
        let mut stale_thumbs: Vec<String> = Vec::new();
        for (path, dir, name, ext, size, mtime) in batch {
            let existing: Option<(i64, i64, Option<String>)> = tx
                .query_row(
                    "SELECT size,mtime_ms,thumb_key FROM photos WHERE path=?1",
                    params![path],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            match existing {
                None => {
                    tx.execute(
                        "INSERT INTO photos(root_id,path,dir,name,ext,size,mtime_ms,scan_token,added_at,updated_at,missing)
                         VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?9,0)",
                        params![root_id, path, dir, name, ext, size, mtime, token, now],
                    )
                    .map_err(|e| e.to_string())?;
                    added += 1;
                }
                Some((old_size, old_mtime, old_thumb)) => {
                    if old_size != *size || old_mtime != *mtime {
                        tx.execute(
                            "UPDATE photos SET root_id=?1,dir=?2,name=?3,ext=?4,size=?5,mtime_ms=?6,scan_token=?7,updated_at=?8,missing=0,exif_done=0,thumb_key=NULL WHERE path=?9",
                            params![root_id, dir, name, ext, size, mtime, token, now, path],
                        )
                        .map_err(|e| e.to_string())?;
                        if let Some(key) = old_thumb {
                            stale_thumbs.push(key);
                        }
                        updated += 1;
                    } else {
                        tx.execute(
                            "UPDATE photos SET scan_token=?1,missing=0,root_id=?2,dir=?3 WHERE path=?4",
                            params![token, root_id, dir, path],
                        )
                        .map_err(|e| e.to_string())?;
                    }
                }
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        for key in stale_thumbs {
            self.delete_thumb(&key);
        }
        Ok((added, updated))
    }
}

pub type CatalogState = Arc<Catalog>;

pub fn spawn_scan(app: AppHandle, catalog: Arc<Catalog>, root_id: Option<i64>) {
    tauri::async_runtime::spawn_blocking(move || {
        let _ = app.emit("catalog-scan", json!({"phase": "start", "root": root_id}));
        match catalog.scan(&app, root_id) {
            Ok(v) => {
                let _ = catalog.import_marks_once(&app);
                let _ = app.emit("catalog-scan", json!({"phase": "done", "result": v}));
            }
            Err(e) => {
                log::error!("catalog scan: {e}");
                let _ = app.emit("catalog-scan", json!({"phase": "error", "message": e}));
            }
        }
    });
}

pub fn ensure_root(path: &Path) -> Result<(), String> {
    if !path.is_dir() {
        return Err(format!("not a folder: {}", path.display()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_catalog() -> (PathBuf, Catalog) {
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let n = NEXT.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("bromoil-cat-{}-{}-{}", now_ms(), std::process::id(), n));
        std::fs::create_dir_all(&dir).unwrap();
        let cat = Catalog::open_at(dir.join("catalog.sqlite")).unwrap();
        (dir, cat)
    }

    fn write(dir: &Path, name: &str) -> PathBuf {
        let path = dir.join(name);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        std::fs::write(&path, b"x").unwrap();
        path
    }

    #[test]
    fn scans_recursively_and_marks_missing() {
        let (dir, cat) = temp_catalog();
        let root = dir.join("photos");
        std::fs::create_dir_all(&root).unwrap();
        write(&root, "a.nef");
        write(&root, "sub/b.png");
        write(&root, ".hidden.jpg");
        write(&root, "notes.txt");
        let id = cat.add_root(&root).unwrap();
        let mut events = Vec::new();
        let out = cat.scan_with(Some(id), |e| events.push(e)).unwrap();
        assert_eq!(out["added"], 2);
        let (photos, total) = cat.query(&CatalogQuery { root: Some(id), ..Default::default() }).unwrap();
        assert_eq!(total, 2);
        assert!(photos.iter().all(|p| !p.name.starts_with('.')));
        assert_eq!(photos[0].name, "a.nef"); // name order

        std::fs::remove_file(root.join("a.nef")).unwrap();
        write(&root, "c.jpg");
        cat.scan_with(Some(id), |_| {}).unwrap();
        let (photos, total) = cat.query(&CatalogQuery { root: Some(id), ..Default::default() }).unwrap();
        assert_eq!(total, 2);
        assert_eq!(photos.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), vec!["b.png", "c.jpg"]);
        let conn = cat.conn.lock().unwrap();
        let missing: i64 = conn.query_row("SELECT COUNT(*) FROM photos WHERE missing=1", [], |r| r.get(0)).unwrap();
        assert_eq!(missing, 1);
    }

    #[test]
    fn collections_hold_photos_and_filter_the_query() {
        let (dir, cat) = temp_catalog();
        let root = dir.join("c");
        std::fs::create_dir_all(&root).unwrap();
        write(&root, "one.nef");
        write(&root, "two.nef");
        let id = cat.add_root(&root).unwrap();
        cat.scan_with(Some(id), |_| {}).unwrap();
        let (photos, _) = cat.query(&CatalogQuery { root: Some(id), ..Default::default() }).unwrap();
        let cid = cat.create_collection("Picks").unwrap();
        assert_eq!(cat.collection_add(cid, &[photos[0].id, photos[1].id]).unwrap(), 2);
        assert_eq!(cat.collection_add(cid, &[photos[0].id]).unwrap(), 0);
        let (inside, total) = cat.query(&CatalogQuery { collection: Some(cid), ..Default::default() }).unwrap();
        assert_eq!((inside.len(), total), (2, 2));
        assert_eq!(cat.collections().unwrap()[0].photos, 2);
        cat.collection_remove(cid, &[photos[0].id]).unwrap();
        assert_eq!(cat.query(&CatalogQuery { collection: Some(cid), ..Default::default() }).unwrap().1, 1);
        cat.delete_collection(cid).unwrap();
        assert!(cat.collections().unwrap().is_empty());
    }

    #[test]
    fn query_filters_stars_flags_and_search() {
        let (dir, cat) = temp_catalog();
        let root = dir.join("p");
        std::fs::create_dir_all(&root).unwrap();
        for name in ["one.nef", "two.nef", "three.nef"] {
            write(&root, name);
        }
        let id = cat.add_root(&root).unwrap();
        cat.scan_with(Some(id), |_| {}).unwrap();
        let paths: Vec<String> = cat.query(&CatalogQuery { root: Some(id), ..Default::default() }).unwrap().0.iter().map(|p| p.path.clone()).collect();
        cat.set_marks(&[paths[0].clone()], Some(5), Some("pick")).unwrap();
        cat.set_marks(&[paths[1].clone()], Some(2), Some("reject")).unwrap();

        let five = cat.query(&CatalogQuery { root: Some(id), min_rating: Some(4), ..Default::default() }).unwrap();
        assert_eq!(five.1, 1);
        let picks = cat.query(&CatalogQuery { root: Some(id), flag: Some("pick".into()), ..Default::default() }).unwrap();
        assert_eq!(picks.1, 1);
        let search = cat.query(&CatalogQuery { root: Some(id), search: Some("thr".into()), ..Default::default() }).unwrap();
        assert_eq!(search.1, 1);
        let marks = cat.marks(&paths).unwrap();
        assert_eq!(marks[&paths[0]], (5, "pick".to_string()));
    }

    #[test]
    fn missing_rows_are_hidden_until_relinked() {
        let (dir, cat) = temp_catalog();
        let root = dir.join("m");
        std::fs::create_dir_all(&root).unwrap();
        let gone = write(&root, "gone.nef");
        write(&root, "stays.png");
        let id = cat.add_root(&root).unwrap();
        cat.scan_with(Some(id), |_| {}).unwrap();
        let (photos, _) = cat.query(&CatalogQuery { root: Some(id), ..Default::default() }).unwrap();
        let missing_id = photos.iter().find(|p| p.name == "gone.nef").unwrap().id;
        cat.set_marks(&[gone.to_string_lossy().to_string()], Some(4), Some("pick")).unwrap();

        std::fs::remove_file(&gone).unwrap();
        cat.scan_with(Some(id), |_| {}).unwrap();
        assert_eq!(cat.query(&CatalogQuery { root: Some(id), ..Default::default() }).unwrap().1, 1);
        let missing = cat.query(&CatalogQuery { root: Some(id), missing: Some(true), ..Default::default() }).unwrap();
        assert_eq!(missing.1, 1);
        assert!(missing.0[0].missing);

        let moved = write(&root, "moved.nef");
        let relinked = cat.relink(missing_id, &moved.to_string_lossy()).unwrap();
        assert_eq!(relinked, missing_id);
        let (photos, total) = cat.query(&CatalogQuery { root: Some(id), ..Default::default() }).unwrap();
        assert_eq!(total, 2);
        let row = photos.iter().find(|p| p.id == missing_id).unwrap();
        assert_eq!((row.name.as_str(), row.missing, row.rating, row.flag.as_str()), ("moved.nef", false, 4, "pick"));
    }

    #[test]
    fn relinking_onto_an_existing_row_merges_marks() {
        let (dir, cat) = temp_catalog();
        let root = dir.join("merge");
        std::fs::create_dir_all(&root).unwrap();
        let gone = write(&root, "gone.nef");
        write(&root, "stays.png");
        let id = cat.add_root(&root).unwrap();
        cat.scan_with(Some(id), |_| {}).unwrap();
        let photos = cat.query(&CatalogQuery { root: Some(id), ..Default::default() }).unwrap().0;
        let missing_id = photos.iter().find(|p| p.name == "gone.nef").unwrap().id;
        cat.set_marks(&[gone.to_string_lossy().to_string()], Some(3), Some("pick")).unwrap();
        std::fs::remove_file(&gone).unwrap();

        let moved = write(&root, "moved.nef");
        cat.scan_with(Some(id), |_| {}).unwrap();
        let photos = cat.query(&CatalogQuery { root: Some(id), ..Default::default() }).unwrap().0;
        let moved_id = photos.iter().find(|p| p.name == "moved.nef").unwrap().id;
        let cid = cat.create_collection("Keepers").unwrap();
        cat.collection_add(cid, &[missing_id]).unwrap();

        assert_eq!(cat.relink(missing_id, &moved.to_string_lossy()).unwrap(), moved_id);
        let (photos, total) = cat.query(&CatalogQuery { root: Some(id), ..Default::default() }).unwrap();
        assert_eq!(total, 2);
        let row = photos.iter().find(|p| p.id == moved_id).unwrap();
        assert_eq!((row.rating, row.flag.as_str()), (3, "pick"));
        assert_eq!(cat.collections().unwrap()[0].photos, 1);
        assert_eq!(cat.query(&CatalogQuery { collection: Some(cid), ..Default::default() }).unwrap().1, 1);
    }

    #[test]
    fn removing_missing_rows_takes_their_thumbnails() {
        let (dir, cat) = temp_catalog();
        let root = dir.join("t");
        std::fs::create_dir_all(&root).unwrap();
        let file = write(&root, "one.nef");
        let id = cat.add_root(&root).unwrap();
        cat.scan_with(Some(id), |_| {}).unwrap();
        let photo = cat.query(&CatalogQuery { root: Some(id), ..Default::default() }).unwrap().0.remove(0);
        let thumbs = cat.thumbs_dir().unwrap();
        std::fs::create_dir_all(&thumbs).unwrap();
        std::fs::write(thumbs.join("thumb.jpg"), b"jpeg").unwrap();
        cat.conn
            .lock()
            .unwrap()
            .execute("UPDATE photos SET thumb_key='thumb.jpg' WHERE id=?1", params![photo.id])
            .unwrap();

        std::fs::remove_file(&file).unwrap();
        cat.scan_with(Some(id), |_| {}).unwrap();
        assert!(thumbs.join("thumb.jpg").exists());
        assert_eq!(cat.remove_missing(None).unwrap(), 1);
        assert!(!thumbs.join("thumb.jpg").exists());
        assert_eq!(cat.query(&CatalogQuery { root: Some(id), missing: Some(true), ..Default::default() }).unwrap().1, 0);
    }
}

struct ExifMeta {
    make: Option<String>,
    model: Option<String>,
    lens: Option<String>,
    iso: Option<f64>,
    shutter: Option<f64>,
    aperture: Option<f64>,
    focal: Option<f64>,
    captured_at: Option<String>,
    orientation: Option<i64>,
    width: Option<i64>,
    height: Option<i64>,
}

fn exif_text(exif: &exif::Exif, tag: exif::Tag) -> Option<String> {
    let f = exif.get_field(tag, exif::In::PRIMARY)?;
    // ASCII fields (make, model, lens, dates) are cleaner as their bytes: the
    // display form quotes and comma-joins multi-value fields.
    if let exif::Value::Ascii(values) = &f.value {
        if let Some(first) = values.first() {
            let s = String::from_utf8_lossy(first);
            let s = s.trim_matches('\0').trim();
            if !s.is_empty() {
                return Some(s.chars().take(160).collect());
            }
        }
    }
    let s = f.display_value().to_string();
    let s = s.trim().trim_matches('"').trim();
    if s.is_empty() {
        None
    } else {
        Some(s.chars().take(160).collect())
    }
}

fn normalise_datetime(raw: &str) -> String {
    let s = raw.trim();
    let date = if s.len() >= 10 { s[0..10].replace(':', "-") } else { s.to_string() };
    let rest = if s.len() > 10 { &s[10..] } else { "" };
    format!("{date}{}", rest.replacen(' ', "T", 1))
}

fn exif_num(exif: &exif::Exif, tag: exif::Tag) -> Option<f64> {
    let f = exif.get_field(tag, exif::In::PRIMARY)?;
    match &f.value {
        exif::Value::Rational(v) => v.first().map(|r| r.to_f64()).filter(|x| x.is_finite()),
        _ => f.value.get_uint(0).map(|v| f64::from(v)),
    }
}

fn read_exif(path: &Path) -> Option<ExifMeta> {
    use exif::Tag;
    let file = std::fs::File::open(path).ok()?;
    let mut buf = std::io::BufReader::new(file);
    let exif = exif::Reader::new().read_from_container(&mut buf).ok()?;
    let captured_at = exif_text(&exif, Tag::DateTimeOriginal).map(|s| normalise_datetime(&s));
    Some(ExifMeta {
        make: exif_text(&exif, Tag::Make),
        model: exif_text(&exif, Tag::Model),
        lens: exif_text(&exif, Tag::LensModel),
        iso: exif_num(&exif, Tag::PhotographicSensitivity),
        shutter: exif_num(&exif, Tag::ExposureTime),
        aperture: exif_num(&exif, Tag::FNumber),
        focal: exif_num(&exif, Tag::FocalLength),
        captured_at,
        orientation: exif_num(&exif, Tag::Orientation).map(|v| v as i64),
        width: exif_num(&exif, Tag::PixelXDimension).map(|v| v as i64),
        height: exif_num(&exif, Tag::PixelYDimension).map(|v| v as i64),
    })
}
