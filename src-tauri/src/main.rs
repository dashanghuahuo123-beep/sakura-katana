#![windows_subsystem = "windows"]

use std::{borrow::Cow, fs, path::PathBuf, thread, time::Duration};
use tauri::{
    utils::assets::{AssetKey, AssetsIter, CspHash},
    Assets, Manager, Runtime,
};

/// The project's built pages, when this exe sits somewhere above them (on the desktop, for example).
/// They are used in place of the copy inside the exe, so changing the scene needs no new exe.
fn live_folder() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    exe.ancestors()
        .skip(1)
        .take(5)
        .flat_map(|dir| [dir.join("dist"), dir.join("dist")])
        .find(|dir| dir.join("katana.json").is_file())
}

struct Files<R: Runtime> {
    live: Option<PathBuf>,
    inside: Box<dyn Assets<R>>,
}

impl<R: Runtime> Assets<R> for Files<R> {
    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        let name = key.as_ref().trim_start_matches('/');
        let safe = !name.contains("..") && !name.contains(':') && !name.contains('\\');
        match &self.live {
            Some(dir) if safe => fs::read(dir.join(name)).ok().map(Cow::Owned).or_else(|| self.inside.get(key)),
            _ => self.inside.get(key),
        }
    }
    fn iter(&self) -> Box<AssetsIter<'_>> {
        self.inside.iter()
    }
    fn csp_hashes(&self, html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        self.inside.csp_hashes(html_path)
    }
}

struct Nothing;
impl<R: Runtime> Assets<R> for Nothing {
    fn get(&self, _: &AssetKey) -> Option<Cow<'_, [u8]>> {
        None
    }
    fn iter(&self) -> Box<AssetsIter<'_>> {
        Box::new(std::iter::empty())
    }
    fn csp_hashes(&self, _: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        Box::new(std::iter::empty())
    }
}

fn main() {
    let live = live_folder();
    let mut context = tauri::generate_context!();
    let inside = context.set_assets(Box::new(Nothing));
    context.set_assets(Box::new(Files { live: live.clone(), inside }));

    tauri::Builder::default()
        .setup(move |app| {
            // a fresh build writes a new stamp last; the open window then reloads by itself
            if let (Some(dir), Some(window)) = (live, app.get_webview_window("main")) {
                let stamp = dir.join("katana.json");
                thread::spawn(move || {
                    let mut seen = fs::read(&stamp).ok();
                    loop {
                        thread::sleep(Duration::from_millis(300));
                        let now = fs::read(&stamp).ok();
                        if now.is_some() && now != seen {
                            seen = now;
                            let _ = window.eval("location.reload()");
                        }
                    }
                });
            }
            Ok(())
        })
        .run(context)
        .expect("Katana could not start");
}
