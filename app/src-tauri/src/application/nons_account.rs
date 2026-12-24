use crate::{application::Backend, infrastructure::credentials as keyring, model::AppResult};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;
use url::Url;

const API_BASE_URL: &str = "https://nons-api.miaoyww.top";
const TOKEN_SERVICE: &str = "NonsPlayer";
const TOKEN_KEY: &str = "nons-account-token-v1";
const USER_KEY: &str = "nonsAccountUserV2";
const PENDING_PROVIDER_KEY: &str = "nonsAccountPendingProviderV1";
const CUSTOM_SERVER_URL_KEY: &str = "nonsAccountCustomServerUrlV1";
const DEVICE_KEY: &str = "anonymousInstallationId";

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum NonsAccountProvider {
    Google,
    Github,
    Custom,
}

impl NonsAccountProvider {
    fn as_str(self) -> &'static str {
        match self {
            Self::Google => "google",
            Self::Github => "github",
            Self::Custom => "custom",
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NonsAccountUser {
    display_name: String,
    avatar: Option<String>,
    provider: NonsAccountProvider,
    #[serde(default)]
    providers: Vec<NonsAccountProvider>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NonsAccountSession {
    user: NonsAccountUser,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AuthResult {
    session: Option<NonsAccountSession>,
    error: Option<String>,
}

#[derive(Deserialize)]
struct UrlResponse {
    url: String,
}

#[derive(Deserialize)]
struct UserEnvelope {
    user: RemoteUser,
}

#[derive(Deserialize)]
struct RemoteUser {
    #[serde(default)]
    name: Option<String>,
    #[serde(default, alias = "displayName")]
    display_name: Option<String>,
    #[serde(default)]
    email: Option<String>,
    #[serde(default)]
    image: Option<String>,
    #[serde(default)]
    avatar: Option<String>,
    #[serde(default)]
    provider: Option<NonsAccountProvider>,
    #[serde(default)]
    providers: Vec<NonsAccountProvider>,
}

#[derive(Deserialize)]
struct ApiError {
    #[serde(default)]
    error: String,
}

enum CallbackResult {
    Ignore,
    Failure(String),
    Token(String),
}

fn emit_result(app: &AppHandle, result: AuthResult) {
    if let Err(error) = app.emit("nons-auth-result", result) {
        log::warn!(target: "nons::account", "auth_result_emit_failed reason={error}");
    }
}

fn emit_error(app: &AppHandle, message: impl Into<String>) {
    emit_result(
        app,
        AuthResult {
            session: None,
            error: Some(message.into()),
        },
    );
}

pub(super) fn api_error(status: reqwest::StatusCode, body: &str) -> String {
    let code = serde_json::from_str::<ApiError>(body)
        .ok()
        .map(|value| value.error.trim().chars().take(120).collect::<String>())
        .filter(|value| !value.is_empty());
    match code.as_deref() {
        Some("already_bound") => "当前 Nons 账号已绑定该平台".to_owned(),
        Some("provider_bound_elsewhere") => "该平台账号已绑定其他 Nons 账号".to_owned(),
        Some("invalid_bind_ticket") => "绑定链接已失效，请重试".to_owned(),
        Some("not_bound") => "当前 Nons 账号尚未绑定该平台".to_owned(),
        Some("invalid_provider") => "不支持的登录平台".to_owned(),
        Some("invalid_token") => "访问令牌无效，请检查后重试".to_owned(),
        Some("未登录") | Some("登录已过期，请重新登录") => {
            "登录已过期，请重新登录".to_owned()
        }
        _ => format!("Nons 账号服务请求失败（{}）", status.as_u16()),
    }
}

fn credential_entry() -> AppResult<keyring::Entry> {
    keyring::Entry::new(TOKEN_SERVICE, TOKEN_KEY).map_err(|error| {
        log::warn!(target: "nons::account", "credential_entry_failed reason={error}");
        "账号凭据存储不可用".to_owned()
    })
}

fn read_token() -> AppResult<Option<String>> {
    match credential_entry()?.get_password() {
        Ok(token) if !token.trim().is_empty() => Ok(Some(token)),
        Ok(_) | Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => {
            log::warn!(target: "nons::account", "credential_read_failed reason={error}");
            Err("读取账号凭据失败".into())
        }
    }
}

pub(super) fn required_token() -> AppResult<String> {
    read_token()?.ok_or_else(|| "请先登录 Nons 账号".to_owned())
}

fn save_token(token: &str) -> AppResult<()> {
    credential_entry()?.set_password(token).map_err(|error| {
        log::warn!(target: "nons::account", "credential_write_failed reason={error}");
        "保存账号凭据失败".into()
    })
}

fn delete_token() {
    let result = credential_entry().and_then(|entry| match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => {
            log::warn!(target: "nons::account", "credential_delete_failed reason={error}");
            Err("删除账号凭据失败".to_owned())
        }
    });
    if let Err(error) = result {
        log::warn!(target: "nons::account", "credential_cleanup_failed reason={error}");
    }
}

pub(super) fn device_id(store: &crate::storage::Store) -> AppResult<String> {
    if let Some(value) = store.setting(DEVICE_KEY)? {
        if uuid::Uuid::parse_str(&value).is_ok() {
            return Ok(value);
        }
    }
    let value = uuid::Uuid::new_v4().to_string();
    store.set_setting(DEVICE_KEY, &value)?;
    Ok(value)
}

fn is_local_http_host(host: &str) -> bool {
    let trimmed = host.trim_matches(['[', ']']);
    if trimmed.eq_ignore_ascii_case("localhost") || trimmed == "::1" {
        return true;
    }
    if let Ok(ip) = trimmed.parse::<std::net::Ipv4Addr>() {
        return ip.is_loopback() || ip.is_private();
    }
    false
}

fn validate_custom_server_url(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("请输入服务器地址".into());
    }
    let url = Url::parse(trimmed).map_err(|error| {
        log::warn!(target: "nons::account", "custom_server_url_invalid reason={error}");
        "服务器地址格式无效，请输入完整 URL（例如 https://sync.example.com）".to_owned()
    })?;
    let Some(host) = url.host_str() else {
        return Err("服务器地址缺少主机名".into());
    };
    if !url.username().is_empty() || url.password().is_some() {
        return Err("服务器地址不能包含内嵌凭据".into());
    }
    if url.query().is_some() || url.fragment().is_some() {
        return Err("服务器地址不能包含查询参数或锚点".into());
    }
    match url.scheme() {
        "https" => {}
        "http" if is_local_http_host(host) => {}
        _ => {
            return Err("服务器地址必须使用 HTTPS（仅局域网或本机地址允许使用 HTTP）".into());
        }
    }
    Ok(url.as_str().trim_end_matches('/').to_owned())
}

fn saved_custom_server_url(store: &crate::storage::Store) -> String {
    store
        .setting(CUSTOM_SERVER_URL_KEY)
        .inspect_err(|error| {
            log::warn!(target: "nons::account", "custom_server_url_read_failed reason={error}");
        })
        .ok()
        .flatten()
        .unwrap_or_default()
}

pub(super) fn active_api_base_url(store: &crate::storage::Store) -> AppResult<String> {
    let is_custom = cached_user(store)
        .is_some_and(|user| user.provider == NonsAccountProvider::Custom)
        || pending_provider(store) == Some(NonsAccountProvider::Custom);
    if is_custom {
        let raw = saved_custom_server_url(store);
        return validate_custom_server_url(&raw);
    }
    Ok(API_BASE_URL.to_owned())
}

fn pending_provider(store: &crate::storage::Store) -> Option<NonsAccountProvider> {
    match store.setting(PENDING_PROVIDER_KEY) {
        Ok(Some(value)) if value == "google" => Some(NonsAccountProvider::Google),
        Ok(Some(value)) if value == "github" => Some(NonsAccountProvider::Github),
        Ok(Some(value)) if value == "custom" => Some(NonsAccountProvider::Custom),
        Ok(_) => None,
        Err(error) => {
            log::warn!(target: "nons::account", "pending_provider_read_failed reason={error}");
            None
        }
    }
}

fn cached_user(store: &crate::storage::Store) -> Option<NonsAccountUser> {
    let raw = store
        .setting(USER_KEY)
        .inspect_err(|error| {
            log::warn!(target: "nons::account", "cached_user_read_failed reason={error}");
        })
        .ok()
        .flatten()?;
    if raw.len() > 300 * 1024 {
        return None;
    }
    serde_json::from_str(&raw)
        .inspect_err(|error| {
            log::warn!(target: "nons::account", "cached_user_parse_failed reason={error}");
        })
        .ok()
}

fn store_user(store: &crate::storage::Store, user: &NonsAccountUser) -> AppResult<()> {
    let raw = serde_json::to_string(user).map_err(|error| {
        log::warn!(target: "nons::account", "user_serialize_failed reason={error}");
        "账号资料保存失败".to_owned()
    })?;
    store.set_setting(USER_KEY, &raw)?;
    if let Err(error) = store.remove_setting(PENDING_PROVIDER_KEY) {
        log::warn!(target: "nons::account", "pending_provider_cleanup_failed reason={error}");
    }
    Ok(())
}

const MAX_CUSTOM_AVATAR_BYTES: usize = 256 * 1024;

fn is_safe_data_image(value: &str) -> bool {
    if value.len() > MAX_CUSTOM_AVATAR_BYTES {
        return false;
    }
    let lower = value.to_ascii_lowercase();
    [
        "data:image/png;base64,",
        "data:image/jpeg;base64,",
        "data:image/jpg;base64,",
        "data:image/webp;base64,",
        "data:image/gif;base64,",
    ]
    .iter()
    .any(|prefix| lower.starts_with(prefix))
}

fn safe_avatar(remote: &RemoteUser) -> Option<String> {
    let value = remote.avatar.as_deref().or(remote.image.as_deref())?.trim();
    if value.is_empty() {
        return None;
    }
    if value.len() <= 2048 && (value.starts_with("https://") || value.starts_with("http://")) {
        return Some(value.to_owned());
    }
    if is_safe_data_image(value) {
        return Some(value.to_owned());
    }
    None
}

fn display_name(remote: &RemoteUser) -> String {
    let email_name = remote
        .email
        .as_deref()
        .and_then(|email| email.split('@').next())
        .map(str::trim)
        .filter(|value| !value.is_empty());
    [
        remote.name.as_deref(),
        remote.display_name.as_deref(),
        email_name,
    ]
    .into_iter()
    .flatten()
    .map(str::trim)
    .find(|value| !value.is_empty())
    .unwrap_or("Nons 用户")
    .chars()
    .take(80)
    .collect()
}

fn build_user(
    remote: RemoteUser,
    fallback: Option<NonsAccountProvider>,
) -> Option<NonsAccountUser> {
    let provider = remote.provider.or(fallback)?;
    let name = display_name(&remote);
    let avatar = safe_avatar(&remote);
    let mut providers = remote.providers;
    if providers.is_empty() {
        providers.push(provider);
    } else if !providers.contains(&provider) {
        providers.push(provider);
    }
    Some(NonsAccountUser {
        display_name: name,
        avatar,
        provider,
        providers,
    })
}

#[derive(Deserialize)]
struct CustomLoginResponse {
    token: String,
    user: RemoteUser,
}

async fn verify_user(
    client: &reqwest::Client,
    base_url: &str,
    token: &str,
) -> AppResult<Option<RemoteUser>> {
    let response = client
        .get(format!("{base_url}/v1/auth/me"))
        .bearer_auth(token)
        .header(reqwest::header::ACCEPT, "application/json")
        .send()
        .await
        .map_err(|error| {
            crate::infrastructure::diagnostics::warn_error("nons_account.verify", &error);
            "无法连接 Nons 账号服务，请稍后重试".to_owned()
        })?;
    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        return Ok(None);
    }
    let body = response.text().await.map_err(|error| {
        crate::infrastructure::diagnostics::warn_error("nons_account.verify_body", &error);
        "读取 Nons 账号验证结果失败".to_owned()
    })?;
    if !status.is_success() {
        log::warn!(target: "nons::account", "verify_rejected status={}", status.as_u16());
        return Err(api_error(status, &body));
    }
    let envelope: UserEnvelope = serde_json::from_str(&body).map_err(|error| {
        log::warn!(target: "nons::account", "verify_decode_failed reason={error}");
        "Nons 账号验证结果无效".to_owned()
    })?;
    Ok(Some(envelope.user))
}

async fn finish_sign_in(app: AppHandle, token: String) {
    let store = app.state::<Backend>().store.clone();
    let client = app.state::<Backend>().cover_client.clone();
    match verify_user(&client, API_BASE_URL, &token).await {
        Ok(Some(remote)) => {
            let Some(user) = build_user(remote, pending_provider(&store)) else {
                emit_error(&app, "Nons 账号资料无效");
                return;
            };
            if let Err(error) = save_token(&token) {
                emit_error(&app, error);
                return;
            }
            if let Err(error) = store_user(&store, &user) {
                delete_token();
                emit_error(&app, error);
                return;
            }
            emit_result(
                &app,
                AuthResult {
                    session: Some(NonsAccountSession { user }),
                    error: None,
                },
            );
        }
        Ok(None) => {
            delete_token();
            emit_error(&app, "登录凭证无效，请重新登录");
        }
        Err(error) => emit_error(&app, error),
    }
}

fn callback_error(code: &str) -> String {
    match code {
        "already_bound" => "当前 Nons 账号已绑定该平台".to_owned(),
        "provider_bound_elsewhere" => "该平台账号已绑定其他 Nons 账号".to_owned(),
        "invalid_bind_ticket" => "绑定链接已失效，请重试".to_owned(),
        _ => "登录回调无效，请重新登录".to_owned(),
    }
}

fn callback_result(url: &Url) -> CallbackResult {
    if url.scheme() != "nons" || url.host_str() != Some("auth") || url.path() != "/callback" {
        return CallbackResult::Ignore;
    }
    if let Some((_, error)) = url.query_pairs().find(|(key, _)| key == "error") {
        return CallbackResult::Failure(callback_error(&error));
    }
    let token = url
        .query_pairs()
        .find_map(|(key, value)| (key == "token").then(|| value.into_owned()));
    match token {
        Some(token)
            if !token.is_empty()
                && token.len() <= 512
                && !token
                    .chars()
                    .any(|character| character.is_control() || character.is_whitespace()) =>
        {
            CallbackResult::Token(token)
        }
        _ => CallbackResult::Failure("登录回调无效，请重新登录".into()),
    }
}

fn dispatch_url(app: &AppHandle, url: Url) {
    match callback_result(&url) {
        CallbackResult::Ignore => {}
        CallbackResult::Failure(message) => emit_error(app, message),
        CallbackResult::Token(token) => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                finish_sign_in(app, token).await;
            });
        }
    }
}

fn validate_browser_url(raw: &str) -> AppResult<Url> {
    let url = Url::parse(raw).map_err(|error| {
        log::warn!(target: "nons::account", "browser_url_invalid reason={error}");
        "账号服务返回的登录地址无效".to_owned()
    })?;
    if url.scheme() != "https" || url.host_str().is_none() {
        return Err("账号服务返回的登录地址不是安全的 HTTPS 地址".into());
    }
    Ok(url)
}

fn open_browser(app: &AppHandle, url: &Url) -> AppResult<()> {
    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|error| {
            log::warn!(target: "nons::account", "browser_open_failed reason={error}");
            "无法打开系统浏览器".to_owned()
        })
}

#[tauri::command]
pub(crate) async fn nons_account_session(
    backend: State<'_, Backend>,
) -> AppResult<Option<NonsAccountSession>> {
    let Some(token) = read_token()? else {
        return Ok(None);
    };
    let base_url = match active_api_base_url(&backend.store) {
        Ok(url) => url,
        Err(error) => {
            log::warn!(target: "nons::account", "session_base_url_invalid reason={error}");
            return Ok(cached_user(&backend.store).map(|user| NonsAccountSession { user }));
        }
    };
    match verify_user(&backend.cover_client, &base_url, &token).await {
        Ok(Some(remote)) => {
            let Some(user) = build_user(remote, pending_provider(&backend.store)) else {
                delete_token();
                return Ok(None);
            };
            if let Err(error) = store_user(&backend.store, &user) {
                log::warn!(target: "nons::account", "session_store_failed reason={error}");
                return Ok(Some(NonsAccountSession {
                    user: cached_user(&backend.store).unwrap_or(user),
                }));
            }
            Ok(Some(NonsAccountSession { user }))
        }
        Ok(None) => {
            delete_token();
            if let Err(error) = backend.store.remove_setting(USER_KEY) {
                log::warn!(target: "nons::account", "cached_user_cleanup_failed reason={error}");
            }
            Ok(None)
        }
        Err(error) => {
            log::warn!(target: "nons::account", "session_verify_unavailable reason={error}");
            Ok(cached_user(&backend.store).map(|user| NonsAccountSession { user }))
        }
    }
}

#[tauri::command]
pub(crate) fn nons_custom_server_url(backend: State<'_, Backend>) -> AppResult<String> {
    Ok(saved_custom_server_url(&backend.store))
}

#[tauri::command]
pub(crate) async fn nons_custom_login(
    server_url: String,
    token: String,
    app: AppHandle,
    backend: State<'_, Backend>,
) -> AppResult<NonsAccountSession> {
    let base_url = validate_custom_server_url(&server_url)?;
    let device = device_id(&backend.store)?;
    let response = backend
        .cover_client
        .post(format!("{base_url}/v1/auth/custom/login"))
        .json(&serde_json::json!({
            "token": token.trim(),
            "deviceId": device,
        }))
        .send()
        .await
        .map_err(|error| {
            crate::infrastructure::diagnostics::warn_error("nons_account.custom_login", &error);
            "无法连接自定义服务器，请检查地址与网络".to_owned()
        })?;
    let status = response.status();
    let body = response.text().await.map_err(|error| {
        crate::infrastructure::diagnostics::warn_error("nons_account.custom_login_body", &error);
        "读取自定义服务器响应失败".to_owned()
    })?;
    if status == reqwest::StatusCode::NOT_FOUND {
        return Err("该服务器暂不支持 Nons 账号同步协议，请先升级服务端".into());
    }
    if !status.is_success() {
        log::warn!(target: "nons::account", "custom_login_rejected status={}", status.as_u16());
        return Err(api_error(status, &body));
    }
    let result: CustomLoginResponse = serde_json::from_str(&body).map_err(|error| {
        log::warn!(target: "nons::account", "custom_login_decode_failed reason={error}");
        "自定义服务器登录响应无效".to_owned()
    })?;
    if result.token.trim().is_empty() {
        return Err("自定义服务器未返回有效登录凭证".into());
    }
    let user = build_user(result.user, Some(NonsAccountProvider::Custom))
        .ok_or("自定义服务器账号资料无效")?;
    save_token(&result.token)?;
    if let Err(error) = backend.store.set_setting(CUSTOM_SERVER_URL_KEY, &base_url) {
        delete_token();
        return Err(error);
    }
    if let Err(error) = store_user(&backend.store, &user) {
        delete_token();
        return Err(error);
    }
    let session = NonsAccountSession { user };
    emit_result(
        &app,
        AuthResult {
            session: Some(session.clone()),
            error: None,
        },
    );
    Ok(session)
}

#[tauri::command]
pub(crate) async fn nons_custom_update_profile(
    display_name: String,
    avatar: Option<String>,
    app: AppHandle,
    backend: State<'_, Backend>,
) -> AppResult<NonsAccountSession> {
    let is_custom = cached_user(&backend.store)
        .is_some_and(|user| user.provider == NonsAccountProvider::Custom);
    if !is_custom {
        return Err("仅自定义服务器账号支持修改资料".into());
    }
    let trimmed_name = display_name.trim().chars().take(80).collect::<String>();
    if trimmed_name.is_empty() {
        return Err("昵称不能为空".into());
    }
    let normalized_avatar = avatar
        .map(|v| v.trim().to_owned())
        .filter(|v| !v.is_empty());
    if let Some(ref value) = normalized_avatar {
        let valid_url =
            value.len() <= 2048 && (value.starts_with("https://") || value.starts_with("http://"));
        if !valid_url && !is_safe_data_image(value) {
            return Err("头像仅支持 HTTP(S) 链接或不超过 256KB 的常见图片".into());
        }
    }
    let base_url = active_api_base_url(&backend.store)?;
    let token = required_token()?;
    let response = backend
        .cover_client
        .post(format!("{base_url}/v1/auth/profile"))
        .bearer_auth(token)
        .json(&serde_json::json!({
            "displayName": trimmed_name,
            "avatar": normalized_avatar,
        }))
        .send()
        .await
        .map_err(|error| {
            crate::infrastructure::diagnostics::warn_error("nons_account.custom_profile", &error);
            "无法连接自定义服务器，请稍后重试".to_owned()
        })?;
    let status = response.status();
    let body = response.text().await.map_err(|error| {
        crate::infrastructure::diagnostics::warn_error("nons_account.custom_profile_body", &error);
        "读取资料更新响应失败".to_owned()
    })?;
    if !status.is_success() {
        log::warn!(target: "nons::account", "custom_profile_rejected status={}", status.as_u16());
        return Err(api_error(status, &body));
    }
    let envelope: UserEnvelope = serde_json::from_str(&body).map_err(|error| {
        log::warn!(target: "nons::account", "custom_profile_decode_failed reason={error}");
        "资料更新响应无效".to_owned()
    })?;
    let user = build_user(envelope.user, Some(NonsAccountProvider::Custom))
        .ok_or("自定义服务器账号资料无效")?;
    store_user(&backend.store, &user)?;
    let session = NonsAccountSession { user };
    emit_result(
        &app,
        AuthResult {
            session: Some(session.clone()),
            error: None,
        },
    );
    Ok(session)
}

#[tauri::command]
pub(crate) async fn nons_auth_logout(
    app: AppHandle,
    backend: State<'_, Backend>,
) -> AppResult<()> {
    let is_custom = cached_user(&backend.store)
        .is_some_and(|user| user.provider == NonsAccountProvider::Custom);
    if is_custom {
        if let (Ok(base_url), Ok(Some(token))) =
            (active_api_base_url(&backend.store), read_token())
        {
            if let Err(error) = backend
                .cover_client
                .post(format!("{base_url}/v1/auth/logout"))
                .bearer_auth(token)
                .send()
                .await
            {
                crate::infrastructure::diagnostics::warn_error("nons_account.custom_logout", &error);
            }
        }
    }
    delete_token();
    if let Err(error) = backend.store.remove_setting(USER_KEY) {
        log::warn!(target: "nons::account", "cached_user_cleanup_failed reason={error}");
    }
    if let Err(error) = backend.store.remove_setting(PENDING_PROVIDER_KEY) {
        log::warn!(target: "nons::account", "pending_provider_cleanup_failed reason={error}");
    }
    emit_result(
        &app,
        AuthResult {
            session: None,
            error: None,
        },
    );
    Ok(())
}

#[tauri::command]
pub(crate) async fn nons_custom_unbind(
    app: AppHandle,
    backend: State<'_, Backend>,
) -> AppResult<()> {
    let is_custom = cached_user(&backend.store)
        .is_some_and(|user| user.provider == NonsAccountProvider::Custom);
    if is_custom {
        if let (Ok(base_url), Ok(Some(token))) =
            (active_api_base_url(&backend.store), read_token())
        {
            if let Err(error) = backend
                .cover_client
                .post(format!("{base_url}/v1/auth/logout"))
                .bearer_auth(token)
                .send()
                .await
            {
                crate::infrastructure::diagnostics::warn_error(
                    "nons_account.custom_unbind_logout",
                    &error,
                );
            }
        }
    }
    delete_token();
    {
        let mut db = backend.store.0.lock().map_err(|_| "曲库锁不可用")?;
        let tx = db.transaction().map_err(|e| e.to_string())?;
        tx.execute(
            "DELETE FROM local_playlist_tracks WHERE playlist_id IN (SELECT id FROM local_playlists WHERE playlist_type='aggregate')",
            [],
        )
        .map_err(|e| e.to_string())?;
        tx.execute(
            "DELETE FROM aggregate_links WHERE playlist_id IN (SELECT id FROM local_playlists WHERE playlist_type='aggregate')",
            [],
        )
        .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM local_playlists WHERE playlist_type='aggregate'", [])
            .map_err(|e| e.to_string())?;
        tx.execute(
            "UPDATE account_sync_state SET playlists_modified_at=0,listening_modified_at=0,synced_playlists_at=0,synced_listening_at=0 WHERE id=1",
            [],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
    }
    for key in [USER_KEY, PENDING_PROVIDER_KEY, CUSTOM_SERVER_URL_KEY] {
        if let Err(error) = backend.store.remove_setting(key) {
            log::warn!(target: "nons::account", "unbind_setting_cleanup_failed key={key} reason={error}");
        }
    }
    if let Err(error) = app.emit("aggregate-playlist-updated", ()) {
        crate::infrastructure::diagnostics::warn("nons_account.unbind_aggregate_emit", error);
    }
    emit_result(
        &app,
        AuthResult {
            session: None,
            error: None,
        },
    );
    Ok(())
}

#[tauri::command]
pub(crate) async fn nons_auth_start(
    provider: NonsAccountProvider,
    app: AppHandle,
    backend: State<'_, Backend>,
) -> AppResult<()> {
    if provider == NonsAccountProvider::Custom {
        return Err("请使用自定义服务器表单登录".into());
    }
    let url = validate_browser_url(&format!(
        "{API_BASE_URL}/v1/auth/oauth/start/{}",
        provider.as_str()
    ))?;
    backend
        .store
        .set_setting(PENDING_PROVIDER_KEY, provider.as_str())?;
    open_browser(&app, &url)
}

#[tauri::command]
pub(crate) async fn nons_auth_bind_start(
    provider: NonsAccountProvider,
    app: AppHandle,
    backend: State<'_, Backend>,
) -> AppResult<()> {
    if provider == NonsAccountProvider::Custom
        || cached_user(&backend.store)
            .is_some_and(|user| user.provider == NonsAccountProvider::Custom)
    {
        return Err("自定义服务器账号不支持绑定第三方平台".into());
    }
    let token = required_token()?;
    let response = backend
        .cover_client
        .post(format!("{API_BASE_URL}/v1/auth/bind/start"))
        .bearer_auth(token)
        .json(&serde_json::json!({ "provider": provider.as_str() }))
        .send()
        .await
        .map_err(|error| {
            crate::infrastructure::diagnostics::warn_error("nons_account.bind", &error);
            "无法连接 Nons 账号服务，请稍后重试".to_owned()
        })?;
    let status = response.status();
    let body = response.text().await.map_err(|error| {
        crate::infrastructure::diagnostics::warn_error("nons_account.bind_body", &error);
        "读取绑定服务响应失败".to_owned()
    })?;
    if !status.is_success() {
        log::warn!(target: "nons::account", "bind_rejected status={}", status.as_u16());
        return Err(api_error(status, &body));
    }
    let result: UrlResponse = serde_json::from_str(&body).map_err(|error| {
        log::warn!(target: "nons::account", "bind_decode_failed reason={error}");
        "绑定服务响应无效".to_owned()
    })?;
    let url = validate_browser_url(&result.url)?;
    backend
        .store
        .set_setting(PENDING_PROVIDER_KEY, provider.as_str())?;
    open_browser(&app, &url)
}

#[tauri::command]
pub(crate) async fn nons_auth_set_display_provider(
    provider: NonsAccountProvider,
    backend: State<'_, Backend>,
) -> AppResult<NonsAccountSession> {
    if provider == NonsAccountProvider::Custom
        || cached_user(&backend.store)
            .is_some_and(|user| user.provider == NonsAccountProvider::Custom)
    {
        return Err("自定义服务器账号不支持切换显示平台".into());
    }
    let token = required_token()?;
    let response = backend
        .cover_client
        .patch(format!("{API_BASE_URL}/v1/auth/account/preferred-provider"))
        .bearer_auth(&token)
        .json(&serde_json::json!({ "provider": provider.as_str() }))
        .send()
        .await
        .map_err(|error| {
            crate::infrastructure::diagnostics::warn_error("nons_account.preferred", &error);
            "无法连接 Nons 账号服务，请稍后重试".to_owned()
        })?;
    let status = response.status();
    let body = response.text().await.map_err(|error| {
        crate::infrastructure::diagnostics::warn_error("nons_account.preferred_body", &error);
        "读取账号资料响应失败".to_owned()
    })?;
    if !status.is_success() {
        log::warn!(target: "nons::account", "preferred_rejected status={}", status.as_u16());
        return Err(api_error(status, &body));
    }
    let envelope: UserEnvelope = serde_json::from_str(&body).map_err(|error| {
        log::warn!(target: "nons::account", "preferred_decode_failed reason={error}");
        "账号资料响应无效".to_owned()
    })?;
    let user = build_user(envelope.user, Some(provider)).ok_or("Nons 账号资料无效")?;
    store_user(&backend.store, &user)?;
    Ok(NonsAccountSession { user })
}

pub(crate) fn setup(app: &tauri::App) -> AppResult<()> {
    use tauri_plugin_deep_link::DeepLinkExt;

    let handle = app.handle().clone();
    app.deep_link().on_open_url(move |event| {
        for url in event.urls() {
            dispatch_url(&handle, url);
        }
    });
    #[cfg(any(windows, target_os = "linux"))]
    if let Err(error) = app.deep_link().register_all() {
        log::warn!(target: "nons::account", "deep_link_register_failed reason={error}");
    }
    match app.deep_link().get_current() {
        Ok(Some(urls)) => {
            for url in urls {
                dispatch_url(app.handle(), url);
            }
        }
        Ok(None) => {}
        Err(error) => {
            log::warn!(target: "nons::account", "deep_link_initial_read_failed reason={error}");
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn callback_accepts_only_the_nons_auth_callback_shape() {
        let token = "a".repeat(64);
        assert!(matches!(
            callback_result(&Url::parse(&format!("nons://auth/callback?token={token}")).unwrap()),
            CallbackResult::Token(value) if value == token
        ));
        assert!(matches!(
            callback_result(&Url::parse("nons://auth/callback?error=denied").unwrap()),
            CallbackResult::Failure(_)
        ));
        assert!(matches!(
            callback_result(&Url::parse("nons://auth/other?token=value").unwrap()),
            CallbackResult::Ignore
        ));
        assert!(matches!(
            callback_result(&Url::parse("https://auth/callback?token=value").unwrap()),
            CallbackResult::Ignore
        ));
        assert!(matches!(
            callback_result(&Url::parse("nons://auth/callback?token=").unwrap()),
            CallbackResult::Failure(_)
        ));
    }

    #[test]
    fn custom_server_url_allows_https_and_local_http_only() {
        assert_eq!(
            validate_custom_server_url("https://sync.example.com/").unwrap(),
            "https://sync.example.com"
        );
        assert_eq!(
            validate_custom_server_url("http://192.168.1.1:17777/").unwrap(),
            "http://192.168.1.1:17777"
        );
        assert_eq!(
            validate_custom_server_url("http://127.0.0.1:17777").unwrap(),
            "http://127.0.0.1:17777"
        );
        assert!(validate_custom_server_url("http://sync.example.com").is_err());
        assert!(validate_custom_server_url("https://user:pass@sync.example.com").is_err());
        assert!(validate_custom_server_url("").is_err());
    }

    #[test]
    fn remote_user_metadata_supports_bound_providers_and_safe_avatars() {
        let remote = RemoteUser {
            name: Some("  猫猫  ".into()),
            display_name: None,
            email: Some("owner@example.com".into()),
            image: Some("https://example.com/avatar.png".into()),
            avatar: None,
            provider: Some(NonsAccountProvider::Google),
            providers: vec![NonsAccountProvider::Google, NonsAccountProvider::Github],
        };
        let user = build_user(remote, None).unwrap();
        assert_eq!(user.display_name, "猫猫");
        assert_eq!(
            user.avatar.as_deref(),
            Some("https://example.com/avatar.png")
        );
        assert_eq!(user.provider, NonsAccountProvider::Google);
        assert_eq!(
            user.providers,
            vec![NonsAccountProvider::Google, NonsAccountProvider::Github]
        );

        let unsafe_avatar = RemoteUser {
            name: None,
            display_name: Some("Fallback".into()),
            email: None,
            image: Some("javascript:alert(1)".into()),
            avatar: None,
            provider: None,
            providers: vec![],
        };
        assert_eq!(safe_avatar(&unsafe_avatar), None);
        assert_eq!(display_name(&unsafe_avatar), "Fallback");
    }
}
