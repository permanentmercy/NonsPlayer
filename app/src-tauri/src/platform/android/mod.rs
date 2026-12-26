//! Native Android capabilities; business services keep their existing contracts.
pub(crate) mod credentials;
mod favorites;
pub(crate) mod playback;
pub(crate) mod recognition;
pub(crate) mod window_layout;
use std::sync::OnceLock;
use tauri::plugin::{Builder, PluginHandle, TauriPlugin};

static HANDLE: OnceLock<PluginHandle<tauri::Wry>> = OnceLock::new();
static APP: OnceLock<tauri::AppHandle> = OnceLock::new();

#[no_mangle]
pub extern "system" fn Java_com_miaoyww_nons_NonsAndroidPlugin_initTlsVerifier<'local>(
    mut unowned: jni::EnvUnowned<'local>,
    _class: jni::objects::JObject<'local>,
    context: jni::objects::JObject<'local>,
) {
    let outcome =
        unowned.with_env(|env| rustls_platform_verifier::android::init_with_env(env, context));
    match outcome.into_outcome() {
        jni::Outcome::Ok(()) => {}
        jni::Outcome::Err(error) => {
            crate::infrastructure::diagnostics::warn(
                "android.tls_verifier.init",
                format!("rustls-platform-verifier 初始化失败: {error}"),
            );
        }
        jni::Outcome::Panic(_) => {
            crate::infrastructure::diagnostics::warn(
                "android.tls_verifier.init",
                "rustls-platform-verifier 初始化时发生 panic",
            );
        }
    }
}

pub fn init() -> TauriPlugin<tauri::Wry> {
    Builder::new("nons-android")
        .setup(|app, api| {
            let handle = api.register_android_plugin("com.miaoyww.nons", "NonsAndroidPlugin")?;
            HANDLE
                .set(handle)
                .inspect_err(|_| {
                    crate::infrastructure::diagnostics::warn(
                        "android.handle.initialize",
                        "Android 能力重复初始化",
                    );
                })
                .map_err(|_| "Android 能力重复初始化")?;
            APP.set(app.clone())
                .inspect_err(|_| {
                    crate::infrastructure::diagnostics::warn(
                        "android.app.initialize",
                        "Android 能力重复初始化",
                    );
                })
                .map_err(|_| "Android 能力重复初始化")?;
            Ok(())
        })
        .build()
}
