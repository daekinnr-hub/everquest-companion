//! The fold checkpoint's serde helpers: what every module's saved state is written through.
//!
//! A checkpoint is the whole fold state at a byte offset of the log, so the next line folds exactly
//! as if the log had been read whole (`docs/community/plans/2026-12-05-engine-checkpoint.md`). The
//! state is the modules' own structs, derived `Serialize` + `Deserialize`, so a new field that cannot
//! be saved is a compile error rather than a review item. What a derive cannot say is here:
//!
//!   * [`output_only`] — a field the PUBLISHED shape leaves out (`#[serde(skip)]` before) that is
//!     still fold state. Skipped in every snapshot, written in a checkpoint.
//!   * [`static_str`] and friends — `&'static str` fields. They serialize as strings; reading one
//!     back interns it, once per distinct string per process (the values are the code's own
//!     vocabulary: kinds, roles, sources).
//!   * [`pairs`] — a map whose key is not a string (a tuple, a struct): JSON object keys must be, so
//!     it is written as `[[key, value], ...]`.
//!   * [`shared`] — the four `Rc<RefCell<...>>` cores two modules share. One owner saves the
//!     contents; restore puts them back INTO the existing `Rc`, so the second module still holds the
//!     same core (`persist_state!`'s `shared` list).
//!   * [`Context`] — construction inputs held deep inside the state (the projected spell catalog).
//!     They are not saved: a checkpoint is restored into a fold built exactly as a full read builds
//!     it, and these come from that construction.
//!
//! JSON text keeps a map's entry order, so a `JsMap` written and read back keeps its insertion order
//! (`jsmap.rs`). Nothing here goes through `serde_json::Value`, whose map sorts its keys.

use std::cell::{Cell, RefCell};
use std::collections::HashSet;
use std::rc::Rc;
use std::sync::Mutex;

use serde::de::{Deserialize, Deserializer};
use serde::ser::{Serialize, Serializer};

thread_local! {
    /// Set while a checkpoint is being written on this thread (see [`Persisting`]).
    static PERSISTING: Cell<bool> = const { Cell::new(false) };
    /// The construction inputs a restore reads nested state's skipped fields from.
    static CONTEXT: RefCell<Option<Context>> = const { RefCell::new(None) };
    /// The one source a checkpoint is being written for, if any (see [`OnlySource`]).
    static ONLY_SOURCE: RefCell<Option<String>> = const { RefCell::new(None) };
}

/// Holds "this checkpoint is written for source `key`" for its lifetime: the per-source registers
/// (the resist ledger's buckets, the message overlay's) write only `key`'s bucket and a hole for
/// every other ([`sources`]). The other buckets are the app's persisted files' (other characters,
/// archives, the shipped baseline), which a restore takes from the files as they are THEN
/// (`Fold::restore_checkpoint_over_seeds`), so carrying them would only make the file bigger and
/// stale (plan 2026-12-05, E6).
pub struct OnlySource {
    _private: (),
}

impl OnlySource {
    #[must_use]
    pub fn begin(key: &str) -> Self {
        ONLY_SOURCE.with(|o| *o.borrow_mut() = Some(key.to_owned()));
        OnlySource { _private: () }
    }
}

impl Drop for OnlySource {
    fn drop(&mut self) {
        ONLY_SOURCE.with(|o| *o.borrow_mut() = None);
    }
}

/// Is `key`'s bucket written in the checkpoint being written? Every one when [`OnlySource`] is not
/// held.
#[must_use]
pub fn source_kept(key: &str) -> bool {
    ONLY_SOURCE.with(|o| o.borrow().as_deref().is_none_or(|only| only == key))
}

/// A per-source register, `JsMap<bucket>`: in a checkpoint written for one source
/// ([`OnlySource`]) every other source's slot is a hole; everywhere else, the map as it is.
/// `#[serde(with = "crate::persist::sources")]`.
pub mod sources {
    use super::{Deserialize, Deserializer, Serialize, Serializer};
    use crate::jsmap::JsMap;

    pub fn serialize<V: Serialize, S: Serializer>(map: &JsMap<V>, s: S) -> Result<S::Ok, S::Error> {
        if super::persisting() {
            map.serialize_slots(s, super::source_kept)
        } else {
            map.serialize(s)
        }
    }

    pub fn deserialize<'de, V: Deserialize<'de>, D: Deserializer<'de>>(
        d: D,
    ) -> Result<JsMap<V>, D::Error> {
        JsMap::deserialize(d)
    }
}

/// Is a checkpoint being written on this thread right now?
#[must_use]
pub fn persisting() -> bool {
    PERSISTING.with(Cell::get)
}

/// `skip_serializing_if` for a field the published shape omits but the checkpoint keeps.
///
/// Spelled `#[serde(skip_serializing_if = "crate::persist::output_only", default)]`: skipped in
/// every snapshot exactly as `#[serde(skip)]` was, written while [`Persisting`] is held, and read
/// back (absent reads as the default, which is what the old `skip` produced).
#[must_use]
pub fn output_only<T: ?Sized>(_: &T) -> bool {
    !persisting()
}

/// Holds the "a checkpoint is being written" flag for its lifetime. Not re-entrant on purpose:
/// nesting would mean a module saving another module.
pub struct Persisting {
    _private: (),
}

impl Persisting {
    #[must_use]
    pub fn begin() -> Self {
        PERSISTING.with(|p| p.set(true));
        Persisting { _private: () }
    }
}

impl Drop for Persisting {
    fn drop(&mut self) {
        PERSISTING.with(|p| p.set(false));
    }
}

/// Construction inputs nested inside module state. Installed for the length of one restore.
#[derive(Clone)]
pub struct Context {
    pub facts: crate::spell_facts::SpellFacts,
}

/// Installs a [`Context`] for its lifetime.
pub struct Restoring {
    _private: (),
}

impl Restoring {
    #[must_use]
    pub fn begin(ctx: Context) -> Self {
        CONTEXT.with(|c| *c.borrow_mut() = Some(ctx));
        Restoring { _private: () }
    }
}

impl Drop for Restoring {
    fn drop(&mut self) {
        CONTEXT.with(|c| *c.borrow_mut() = None);
    }
}

/// The installed context's spell catalog, or the empty one when no restore is running (a test
/// deserializing one struct alone).
#[must_use]
pub fn context_facts() -> crate::spell_facts::SpellFacts {
    CONTEXT.with(|c| {
        c.borrow()
            .as_ref()
            .map(|ctx| ctx.facts.clone())
            .unwrap_or_default()
    })
}

/// `&'static str`, spelled so serde's derive does not borrow it from the input: a field written
/// `&'static str` makes the derived `Deserialize` demand `'de: 'static`, which a checkpoint read
/// out of a buffer cannot meet. Used with [`static_str`] or [`static_str_opt`].
pub type Static = &'static str;

/// One `&'static str` per distinct string, for the life of the process.
fn intern(s: &str) -> &'static str {
    static TABLE: Mutex<Option<HashSet<&'static str>>> = Mutex::new(None);
    let mut guard = TABLE
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let table = guard.get_or_insert_with(HashSet::new);
    if let Some(&hit) = table.get(s) {
        return hit;
    }
    let leaked: &'static str = Box::leak(s.to_owned().into_boxed_str());
    table.insert(leaked);
    leaked
}

/// `&'static str`: `#[serde(with = "crate::persist::static_str")]`.
pub mod static_str {
    use super::{intern, Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer>(v: &&'static str, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(v)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<&'static str, D::Error> {
        let s = String::deserialize(d)?;
        Ok(intern(&s))
    }
}

/// `Option<&'static str>`.
pub mod static_str_opt {
    use super::{intern, Deserialize, Deserializer, Serialize, Serializer};

    pub fn serialize<S: Serializer>(v: &Option<&'static str>, s: S) -> Result<S::Ok, S::Error> {
        v.serialize(s)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Option<&'static str>, D::Error> {
        let s = Option::<String>::deserialize(d)?;
        Ok(s.as_deref().map(intern))
    }
}

/// `Vec<&'static str>`.
pub mod static_str_vec {
    use super::{intern, Deserialize, Deserializer, Serialize, Serializer};

    pub fn serialize<S: Serializer>(v: &[&'static str], s: S) -> Result<S::Ok, S::Error> {
        v.serialize(s)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<&'static str>, D::Error> {
        let v = Vec::<String>::deserialize(d)?;
        Ok(v.iter().map(|s| intern(s)).collect())
    }
}

/// `Option<Vec<&'static str>>`.
pub mod static_str_opt_vec {
    use super::{intern, Deserialize, Deserializer, Serialize, Serializer};

    pub fn serialize<S: Serializer>(
        v: &Option<Vec<&'static str>>,
        s: S,
    ) -> Result<S::Ok, S::Error> {
        v.serialize(s)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(
        d: D,
    ) -> Result<Option<Vec<&'static str>>, D::Error> {
        let v = Option::<Vec<String>>::deserialize(d)?;
        Ok(v.map(|v| v.iter().map(|s| intern(s)).collect()))
    }
}

/// `HashMap<String, &'static str>`.
pub mod static_str_values {
    use super::{intern, Deserialize, Deserializer, Serialize, Serializer};
    use std::collections::HashMap;

    pub fn serialize<S: Serializer>(
        v: &HashMap<String, &'static str>,
        s: S,
    ) -> Result<S::Ok, S::Error> {
        v.serialize(s)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(
        d: D,
    ) -> Result<HashMap<String, &'static str>, D::Error> {
        let v = HashMap::<String, String>::deserialize(d)?;
        Ok(v.into_iter().map(|(k, s)| (k, intern(&s))).collect())
    }
}

/// `HashMap<String, (String, BTreeSet<&'static str>)>` (the gaps module's specials).
pub mod static_str_named_sets {
    use super::{intern, Deserialize, Deserializer, Serialize, Serializer};
    use std::collections::{BTreeSet, HashMap};

    type Map = HashMap<String, (String, BTreeSet<&'static str>)>;

    pub fn serialize<S: Serializer>(v: &Map, s: S) -> Result<S::Ok, S::Error> {
        v.serialize(s)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Map, D::Error> {
        let v = HashMap::<String, (String, Vec<String>)>::deserialize(d)?;
        Ok(v.into_iter()
            .map(|(k, (n, set))| (k, (n, set.iter().map(|s| intern(s)).collect())))
            .collect())
    }
}

/// A map whose key is not a string, as `[[key, value], ...]` in its own iteration order.
pub mod pairs {
    use super::{Deserialize, Deserializer, Serialize, Serializer};

    pub fn serialize<'a, M, K, V, S>(map: &'a M, s: S) -> Result<S::Ok, S::Error>
    where
        &'a M: IntoIterator<Item = (&'a K, &'a V)>,
        K: Serialize + 'a,
        V: Serialize + 'a,
        S: Serializer,
    {
        s.collect_seq(map)
    }

    pub fn deserialize<'de, M, K, V, D>(d: D) -> Result<M, D::Error>
    where
        M: FromIterator<(K, V)>,
        K: Deserialize<'de>,
        V: Deserialize<'de>,
        D: Deserializer<'de>,
    {
        let v = Vec::<(K, V)>::deserialize(d)?;
        Ok(v.into_iter().collect())
    }
}

/// A compiled pattern, written as its source and compiled again on the way back.
pub mod regex {
    use super::{Deserialize, Deserializer, Serializer};
    use serde::de::Error;

    pub fn serialize<S: Serializer>(v: &::regex::Regex, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(v.as_str())
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<::regex::Regex, D::Error> {
        let s = String::deserialize(d)?;
        ::regex::Regex::new(&s).map_err(D::Error::custom)
    }
}

/// `Option<Regex>`, as [`regex`].
pub mod regex_opt {
    use super::{Deserialize, Deserializer, Serialize, Serializer};
    use serde::de::Error;

    pub fn serialize<S: Serializer>(v: &Option<::regex::Regex>, s: S) -> Result<S::Ok, S::Error> {
        v.as_ref().map(::regex::Regex::as_str).serialize(s)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(
        d: D,
    ) -> Result<Option<::regex::Regex>, D::Error> {
        let s = Option::<String>::deserialize(d)?;
        s.map(|s| ::regex::Regex::new(&s).map_err(D::Error::custom))
            .transpose()
    }
}

/// `Rc<str>`, written as the string; read back as a fresh `Rc`.
pub mod rc_str {
    use super::{Deserialize, Deserializer, Rc, Serializer};

    pub fn serialize<S: Serializer>(v: &Rc<str>, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(v)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Rc<str>, D::Error> {
        let s = String::deserialize(d)?;
        Ok(Rc::from(s))
    }
}

/// A map keyed by `Rc<str>`, as an object; read back with a fresh `Rc` per key.
pub mod rc_str_keys {
    use super::{Deserialize, Deserializer, Rc, Serialize, Serializer};
    use std::collections::HashMap;

    pub fn serialize<V: Serialize, S: Serializer>(
        v: &HashMap<Rc<str>, V>,
        s: S,
    ) -> Result<S::Ok, S::Error> {
        s.collect_map(v.iter().map(|(k, v)| (&**k, v)))
    }

    pub fn deserialize<'de, V: Deserialize<'de>, D: Deserializer<'de>>(
        d: D,
    ) -> Result<HashMap<Rc<str>, V>, D::Error> {
        let v = HashMap::<String, V>::deserialize(d)?;
        Ok(v.into_iter().map(|(k, v)| (Rc::from(k), v)).collect())
    }
}

/// A shared core, `Rc<RefCell<T>>`: its contents. Reading it back makes a NEW `Rc`; the owner's
/// restore moves those contents into the core the other module still holds (`persist_state!`).
pub mod shared {
    use super::{Deserialize, Deserializer, Rc, RefCell, Serialize, Serializer};

    pub fn serialize<T: Serialize, S: Serializer>(
        v: &Rc<RefCell<T>>,
        s: S,
    ) -> Result<S::Ok, S::Error> {
        v.borrow().serialize(s)
    }

    pub fn deserialize<'de, T: Deserialize<'de>, D: Deserializer<'de>>(
        d: D,
    ) -> Result<Rc<RefCell<T>>, D::Error> {
        Ok(Rc::new(RefCell::new(T::deserialize(d)?)))
    }
}

/// Write `value` as compact JSON with [`Persisting`] held.
///
/// # Errors
/// A value serde cannot write (a map key that is not a string, a non-finite float).
pub fn to_writer<T: Serialize + ?Sized>(
    out: &mut dyn std::io::Write,
    value: &T,
) -> serde_json::Result<()> {
    let _held = Persisting::begin();
    serde_json::to_writer(out, value)
}

/// The two `EqModule` checkpoint methods for a module whose struct derives `Serialize` +
/// `Deserialize`.
///
/// `keep`: fields left out of the checkpoint (`#[serde(skip)]` on the struct) that the restored
/// module takes from the module it replaces — construction inputs, knowledge handles, compiled
/// patterns, and the shared cores this module is NOT the owner of. A skipped field not named here
/// comes back as its `Default` (a cache).
///
/// `shared`: `Rc<RefCell<T>>` cores this module owns and saves (`#[serde(with =
/// "crate::persist::shared")]`): their restored contents are moved into the existing `Rc`, so the
/// module that shares it sees them.
#[macro_export]
macro_rules! persist_state {
    (keep: [$($keep:ident),* $(,)?], shared: [$($shared:ident),* $(,)?] $(,)?) => {
        fn save_state(&self, out: &mut dyn std::io::Write) -> serde_json::Result<()> {
            $crate::persist::to_writer(out, self)
        }

        fn restore_state(&mut self, json: &[u8]) -> Result<(), String> {
            #[allow(unused_mut)]
            let mut fresh: Self = serde_json::from_slice(json).map_err(|e| e.to_string())?;
            $( std::mem::swap(&mut fresh.$keep, &mut self.$keep); )*
            $(
                {
                    let restored = std::mem::take(&mut *fresh.$shared.borrow_mut());
                    *self.$shared.borrow_mut() = restored;
                    fresh.$shared = std::rc::Rc::clone(&self.$shared);
                }
            )*
            *self = fresh;
            Ok(())
        }
    };
    (keep: [$($keep:ident),* $(,)?] $(,)?) => {
        $crate::persist_state!(keep: [$($keep),*], shared: []);
    };
    () => {
        $crate::persist_state!(keep: [], shared: []);
    };
}
