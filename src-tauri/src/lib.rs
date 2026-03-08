use chrono::Utc;
use dirs::home_dir;
use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;
use std::{
    env, fs,
    path::{Path, PathBuf},
};
use toml::Value as TomlValue;
use walkdir::WalkDir;

#[derive(Clone, Copy)]
enum ScanKind {
    SkillDirectories,
    MarkdownCommands,
}

#[derive(Clone, Copy)]
enum ConfigFormat {
    Json,
    Toml,
}

#[derive(Clone)]
struct ScanRoot {
    label: &'static str,
    scope: &'static str,
    path: PathBuf,
    kind: ScanKind,
    enabled_state: &'static str,
    note: Option<&'static str>,
}

#[derive(Clone)]
struct McpConfigSpec {
    label: &'static str,
    scope: &'static str,
    path: PathBuf,
    format: ConfigFormat,
}

#[derive(Clone)]
struct CliSpec {
    key: &'static str,
    display_name: &'static str,
    toggle_model: &'static str,
    supported_kinds: Vec<&'static str>,
    binary_names: Vec<&'static str>,
    global_roots: Vec<ScanRoot>,
    project_roots: Vec<&'static str>,
    mcp_configs: Vec<McpConfigSpec>,
    notes: Vec<&'static str>,
    native_commands: Vec<&'static str>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct InventorySnapshot {
    platform: String,
    generated_at: String,
    runtime_mode: String,
    clis: Vec<CliInstallation>,
    skills: Vec<SkillRecord>,
    mcp_configs: Vec<McpConfigRecord>,
    mcp_servers: Vec<McpServerRecord>,
    adapter_capabilities: Vec<AdapterDescriptor>,
    recommendations: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct CliInstallation {
    cli: String,
    display_name: String,
    detected: bool,
    runtime_detected: bool,
    installed_count: usize,
    toggle_model: String,
    scope_roots: Vec<ScopeRoot>,
    native_commands: Vec<String>,
    notes: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ScopeRoot {
    label: String,
    path: String,
    scope: String,
    exists: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AdapterDescriptor {
    cli: String,
    display_name: String,
    supported_kinds: Vec<String>,
    toggle_mode: String,
    default_roots: Vec<String>,
    notes: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SkillRecord {
    id: String,
    cli: String,
    kind: String,
    display_name: String,
    description: String,
    enabled_state: String,
    health: String,
    source: String,
    location: String,
    manifest_path: Option<String>,
    notes: Vec<String>,
    tags: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct McpConfigRecord {
    id: String,
    cli: String,
    label: String,
    path: String,
    scope: String,
    format: String,
    exists: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct McpServerRecord {
    id: String,
    cli: String,
    display_name: String,
    transport: String,
    source: String,
    config_path: String,
    enabled_state: String,
    health: String,
    command: Option<String>,
    endpoint: Option<String>,
    args_count: usize,
    notes: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ToggleSkillRequest {
    id: String,
    cli: String,
    kind: String,
    enabled_state: String,
    location: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ToggleSkillResult {
    skill_id: String,
    enabled_state: String,
    location: String,
    message: String,
}

#[tauri::command]
fn get_inventory_snapshot() -> Result<InventorySnapshot, String> {
    build_inventory_snapshot()
}

#[tauri::command]
fn toggle_claude_skill(request: ToggleSkillRequest) -> Result<ToggleSkillResult, String> {
    toggle_claude_skill_impl(request)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_inventory_snapshot,
            toggle_claude_skill
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

fn build_inventory_snapshot() -> Result<InventorySnapshot, String> {
    let home = home_dir().ok_or_else(|| "Unable to resolve the current home directory.".to_string())?;
    let specs = build_specs(&home);
    let adapter_capabilities = specs
        .iter()
        .map(|spec| AdapterDescriptor {
            cli: spec.key.to_string(),
            display_name: spec.display_name.to_string(),
            supported_kinds: spec
                .supported_kinds
                .iter()
                .map(|value| value.to_string())
                .collect(),
            toggle_mode: spec.toggle_model.to_string(),
            default_roots: spec
                .global_roots
                .iter()
                .map(|root| root.path.display().to_string())
                .chain(spec.project_roots.iter().map(|root| root.to_string()))
                .chain(spec.mcp_configs.iter().map(|config| config.path.display().to_string()))
                .collect(),
            notes: spec.notes.iter().map(|value| value.to_string()).collect(),
        })
        .collect();

    let mut clis = Vec::new();
    let mut skills = Vec::new();
    let mut mcp_configs = Vec::new();
    let mut mcp_servers = Vec::new();

    for spec in &specs {
        let runtime_detected = spec.binary_names.iter().any(|binary| is_command_available(binary));
        let mut installed_count = 0usize;
        let mut scope_roots = Vec::new();
        let mut mcp_detected = false;

        for root in &spec.global_roots {
            let exists = root.path.exists();

            if exists {
                let mut scanned = scan_root(spec.key, root)?;
                installed_count += scanned.len();
                skills.append(&mut scanned);
            }

            scope_roots.push(ScopeRoot {
                label: root.label.to_string(),
                path: root.path.display().to_string(),
                scope: root.scope.to_string(),
                exists,
            });
        }

        for project_root in &spec.project_roots {
            scope_roots.push(ScopeRoot {
                label: "Project convention".to_string(),
                path: project_root.to_string(),
                scope: "project".to_string(),
                exists: false,
            });
        }

        for config in &spec.mcp_configs {
            let exists = config.path.exists();
            mcp_detected |= exists;

            mcp_configs.push(McpConfigRecord {
                id: format!("{}::mcp-config::{}", spec.key, slugify(&config.path.display().to_string())),
                cli: spec.key.to_string(),
                label: config.label.to_string(),
                path: config.path.display().to_string(),
                scope: config.scope.to_string(),
                format: config_format_label(config.format).to_string(),
                exists,
            });

            if exists {
                let mut scanned = scan_mcp_config(spec.key, config)?;
                mcp_servers.append(&mut scanned);
            }
        }

        clis.push(CliInstallation {
            cli: spec.key.to_string(),
            display_name: spec.display_name.to_string(),
            detected: runtime_detected || installed_count > 0 || mcp_detected,
            runtime_detected,
            installed_count,
            toggle_model: spec.toggle_model.to_string(),
            scope_roots,
            native_commands: spec.native_commands.iter().map(|value| value.to_string()).collect(),
            notes: spec.notes.iter().map(|value| value.to_string()).collect(),
        });
    }

    skills.sort_by(|left, right| left.display_name.cmp(&right.display_name));
    mcp_configs.sort_by(|left, right| left.path.cmp(&right.path));
    mcp_servers.sort_by(|left, right| {
        left.cli
            .cmp(&right.cli)
            .then(left.display_name.cmp(&right.display_name))
    });

    let mut recommendations = vec![
        "Add workspace folder management so repo-local skills and commands can be scanned alongside personal roots.".to_string(),
        "Claude toggle is now available for global commands and skills; next add install and toggle flows for Copilot and Codex.".to_string(),
        "Persist inventory snapshots, settings, and operation history in SQLite once the mutation layer is in place.".to_string(),
    ];

    if skills.is_empty() {
        recommendations.insert(
            0,
            "No personal skills were discovered yet. Use the scaffold builder to create your first asset and then refresh the inventory.".to_string(),
        );
    }

    if mcp_servers.is_empty() {
        recommendations.push(
            "No MCP servers were discovered yet. Add user-level MCP config files or extend the app with workspace MCP discovery.".to_string(),
        );
    }

    Ok(InventorySnapshot {
        platform: format!("{}-{}", env::consts::OS, env::consts::ARCH),
        generated_at: Utc::now().to_rfc3339(),
        runtime_mode: "tauri".to_string(),
        clis,
        skills,
        mcp_configs,
        mcp_servers,
        adapter_capabilities,
        recommendations,
    })
}

fn claude_disabled_root(home: &Path, kind: &str) -> PathBuf {
    home.join(".claude")
        .join(".ai-skill-manager")
        .join("disabled")
        .join(kind)
}

fn claude_asset_roots(home: &Path, kind: &str) -> Result<(PathBuf, PathBuf), String> {
    match kind {
        "command" => Ok((
            home.join(".claude").join("commands"),
            claude_disabled_root(home, "commands"),
        )),
        "skill" => Ok((
            home.join(".claude").join("skills"),
            claude_disabled_root(home, "skills"),
        )),
        _ => Err(format!(
            "Claude toggle currently supports only command and skill assets, not '{kind}'."
        )),
    }
}

fn build_specs(home: &Path) -> Vec<CliSpec> {
    vec![
        CliSpec {
            key: "copilot",
            display_name: "GitHub Copilot CLI",
            toggle_model: "native",
            supported_kinds: vec!["skill"],
            binary_names: vec!["copilot"],
            global_roots: vec![ScanRoot {
                label: "Personal skills",
                scope: "global",
                path: home.join(".copilot").join("skills"),
                kind: ScanKind::SkillDirectories,
                enabled_state: "enabled",
                note: None,
            }],
            project_roots: vec!["<workspace>/.github/skills"],
            mcp_configs: vec![McpConfigSpec {
                label: "Global MCP config",
                scope: "global",
                path: home.join(".copilot").join("mcp-config.json"),
                format: ConfigFormat::Json,
            }],
            notes: vec![
                "Uses GitHub's SKILL.md frontmatter format.",
                "Native CLI commands can list and toggle skills interactively.",
                "Copilot MCP servers usually live in ~/.copilot/mcp-config.json.",
            ],
            native_commands: vec!["/skills list", "/skills", "/skills info"],
        },
        CliSpec {
            key: "codex",
            display_name: "OpenAI Codex",
            toggle_model: "filesystem",
            supported_kinds: vec!["skill", "prompt"],
            binary_names: vec!["codex"],
            global_roots: vec![ScanRoot {
                label: "Personal skills",
                scope: "global",
                path: home.join(".codex").join("skills"),
                kind: ScanKind::SkillDirectories,
                enabled_state: "enabled",
                note: None,
            }],
            project_roots: vec!["<workspace>/.codex/skills"],
            mcp_configs: vec![McpConfigSpec {
                label: "Global Codex config",
                scope: "global",
                path: home.join(".codex").join("config.toml"),
                format: ConfigFormat::Toml,
            }],
            notes: vec![
                "Codex uses folder-based skill assets with SKILL.md manifests.",
                "Windows support is experimental; Linux and WSL remain the best targets today.",
                "Codex MCP servers are configured in config.toml under [mcp_servers.<name>].",
            ],
            native_commands: vec!["codex", "codex exec"],
        },
        CliSpec {
            key: "claude",
            display_name: "Claude Code",
            toggle_model: "filesystem",
            supported_kinds: vec!["command", "skill"],
            binary_names: vec!["claude"],
            global_roots: vec![
                ScanRoot {
                    label: "Personal commands",
                    scope: "global",
                    path: home.join(".claude").join("commands"),
                    kind: ScanKind::MarkdownCommands,
                    enabled_state: "enabled",
                    note: None,
                },
                ScanRoot {
                    label: "Personal skills",
                    scope: "global",
                    path: home.join(".claude").join("skills"),
                    kind: ScanKind::SkillDirectories,
                    enabled_state: "enabled",
                    note: None,
                },
                ScanRoot {
                    label: "Managed disabled commands",
                    scope: "global",
                    path: claude_disabled_root(home, "commands"),
                    kind: ScanKind::MarkdownCommands,
                    enabled_state: "disabled",
                    note: Some(
                        "Disabled Claude commands are stored here by AI Skill Manager so they can be re-enabled later.",
                    ),
                },
                ScanRoot {
                    label: "Managed disabled skills",
                    scope: "global",
                    path: claude_disabled_root(home, "skills"),
                    kind: ScanKind::SkillDirectories,
                    enabled_state: "disabled",
                    note: Some(
                        "Disabled Claude skills are stored here by AI Skill Manager so they can be re-enabled later.",
                    ),
                },
            ],
            project_roots: vec!["<workspace>/.claude/commands", "<workspace>/.claude/skills"],
            mcp_configs: vec![
                McpConfigSpec {
                    label: "Global Claude MCP config",
                    scope: "global",
                    path: home.join(".claude").join(".mcp.json"),
                    format: ConfigFormat::Json,
                },
                McpConfigSpec {
                    label: "Legacy Claude MCP config",
                    scope: "global",
                    path: home.join(".claude").join("mcp.json"),
                    format: ConfigFormat::Json,
                },
                McpConfigSpec {
                    label: "Claude user config",
                    scope: "global",
                    path: home.join(".claude.json"),
                    format: ConfigFormat::Json,
                },
            ],
            notes: vec![
                "This adapter normalizes custom commands and skill folders into a shared inventory model.",
                "Global Claude commands and skills can now be toggled by moving them into or out of ~/.claude/.ai-skill-manager/disabled.",
                "Claude MCP servers commonly live in .claude/.mcp.json or .claude.json.",
            ],
            native_commands: vec!["/reload"],
        },
    ]
}

fn scan_root(cli: &str, root: &ScanRoot) -> Result<Vec<SkillRecord>, String> {
    match root.kind {
        ScanKind::SkillDirectories => scan_skill_directories(cli, root),
        ScanKind::MarkdownCommands => scan_markdown_commands(cli, root),
    }
}

fn scan_skill_directories(cli: &str, root: &ScanRoot) -> Result<Vec<SkillRecord>, String> {
    let mut records = Vec::new();
    let entries = fs::read_dir(&root.path)
        .map_err(|error| format!("Failed to read {}: {error}", root.path.display()))?;

    for entry in entries {
        let entry = entry.map_err(|error| format!("Failed to read directory entry: {error}"))?;
        let file_type = entry
            .file_type()
            .map_err(|error| format!("Failed to inspect directory entry: {error}"))?;

        if !file_type.is_dir() {
            continue;
        }

        let directory = entry.path();
        let manifest = directory.join("SKILL.md");

        if !manifest.is_file() {
            continue;
        }

        let directory_name = directory
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("unknown-skill");
        let (name, description) = parse_skill_markdown(&manifest, directory_name)?;
        let description_missing = description == "No description provided.";
        let identity = relative_identity(&root.path, &directory)
            .unwrap_or_else(|| directory_name.to_string());
        let mut notes = vec![format!("Discovered from {}", root.label)];
        if let Some(note) = root.note {
            notes.push(note.to_string());
        }
        let mut tags = vec![root.scope.to_string()];
        if root.enabled_state == "disabled" {
            tags.push("disabled".to_string());
        }

        records.push(SkillRecord {
            id: build_skill_id(cli, "skill", root.scope, &identity),
            cli: cli.to_string(),
            kind: "skill".to_string(),
            display_name: name,
            description,
            enabled_state: root.enabled_state.to_string(),
            health: if description_missing {
                "missing-meta".to_string()
            } else {
                "healthy".to_string()
            },
            source: root.scope.to_string(),
            location: directory.display().to_string(),
            manifest_path: Some(manifest.display().to_string()),
            notes,
            tags,
        });
    }

    Ok(records)
}

fn scan_markdown_commands(cli: &str, root: &ScanRoot) -> Result<Vec<SkillRecord>, String> {
    let mut records = Vec::new();

    for entry in WalkDir::new(&root.path).min_depth(1).max_depth(2) {
        let entry =
            entry.map_err(|error| format!("Failed to walk {}: {error}", root.path.display()))?;

        if !entry.file_type().is_file() {
            continue;
        }

        let path = entry.into_path();
        let extension = path.extension().and_then(|value| value.to_str());
        if extension != Some("md") {
            continue;
        }

        let command_name = path
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("command");
        let description = parse_command_markdown(&path)?;
        let description_missing = description == "No description provided.";
        let identity = relative_identity(&root.path, &path)
            .unwrap_or_else(|| path.display().to_string());
        let mut notes = vec![format!("Normalized from {} markdown.", root.label)];
        if let Some(note) = root.note {
            notes.push(note.to_string());
        }
        let mut tags = vec!["command".to_string(), root.scope.to_string()];
        if root.enabled_state == "disabled" {
            tags.push("disabled".to_string());
        }

        records.push(SkillRecord {
            id: build_skill_id(cli, "command", root.scope, &identity),
            cli: cli.to_string(),
            kind: "command".to_string(),
            display_name: humanize_slug(command_name),
            description,
            enabled_state: root.enabled_state.to_string(),
            health: if description_missing {
                "warning".to_string()
            } else {
                "healthy".to_string()
            },
            source: root.scope.to_string(),
            location: path.display().to_string(),
            manifest_path: Some(path.display().to_string()),
            notes,
            tags,
        });
    }

    Ok(records)
}

fn scan_mcp_config(cli: &str, config: &McpConfigSpec) -> Result<Vec<McpServerRecord>, String> {
    match config.format {
        ConfigFormat::Json => scan_json_mcp_config(cli, config),
        ConfigFormat::Toml => scan_toml_mcp_config(cli, config),
    }
}

fn scan_json_mcp_config(cli: &str, config: &McpConfigSpec) -> Result<Vec<McpServerRecord>, String> {
    let content = fs::read_to_string(&config.path)
        .map_err(|error| format!("Failed to read {}: {error}", config.path.display()))?;
    let value: JsonValue = serde_json::from_str(&content)
        .map_err(|error| format!("Failed to parse {}: {error}", config.path.display()))?;
    let Some(servers) = value.get("mcpServers").and_then(JsonValue::as_object) else {
        return Ok(Vec::new());
    };

    let mut records = Vec::new();

    for (name, server) in servers {
        let object = server.as_object().ok_or_else(|| {
            format!(
                "MCP server '{name}' in {} must be a JSON object.",
                config.path.display()
            )
        })?;
        let command = object
            .get("command")
            .and_then(JsonValue::as_str)
            .map(|value| value.to_string());
        let endpoint = object
            .get("url")
            .and_then(JsonValue::as_str)
            .map(sanitize_endpoint);
        let transport_hint = object
            .get("transport")
            .or_else(|| object.get("type"))
            .and_then(JsonValue::as_str);
        let args_count = object
            .get("args")
            .and_then(JsonValue::as_array)
            .map_or(0, |values| values.len());
        let enabled = object
            .get("enabled")
            .and_then(JsonValue::as_bool)
            .unwrap_or(true);

        let mut notes = vec![format!("Loaded from {}", config.label)];
        if object.contains_key("tools") {
            notes.push("Tool allowlist or wildcard is configured.".to_string());
        }

        records.push(build_mcp_record(
            cli,
            name,
            config,
            enabled,
            determine_transport(transport_hint, command.is_some(), endpoint.as_deref()),
            command,
            endpoint,
            args_count,
            notes,
        ));
    }

    Ok(records)
}

fn scan_toml_mcp_config(cli: &str, config: &McpConfigSpec) -> Result<Vec<McpServerRecord>, String> {
    let content = fs::read_to_string(&config.path)
        .map_err(|error| format!("Failed to read {}: {error}", config.path.display()))?;
    let value: TomlValue = toml::from_str(&content)
        .map_err(|error| format!("Failed to parse {}: {error}", config.path.display()))?;
    let Some(servers) = value.get("mcp_servers").and_then(TomlValue::as_table) else {
        return Ok(Vec::new());
    };

    let mut records = Vec::new();

    for (name, server) in servers {
        let table = server.as_table().ok_or_else(|| {
            format!(
                "MCP server '{name}' in {} must be a TOML table.",
                config.path.display()
            )
        })?;
        let command = table
            .get("command")
            .and_then(TomlValue::as_str)
            .map(|value| value.to_string());
        let endpoint = table
            .get("url")
            .and_then(TomlValue::as_str)
            .map(sanitize_endpoint);
        let transport_hint = table
            .get("transport")
            .or_else(|| table.get("type"))
            .and_then(TomlValue::as_str);
        let args_count = table
            .get("args")
            .and_then(TomlValue::as_array)
            .map_or(0, |values| values.len());
        let enabled = table
            .get("enabled")
            .and_then(TomlValue::as_bool)
            .unwrap_or(true);

        records.push(build_mcp_record(
            cli,
            name,
            config,
            enabled,
            determine_transport(transport_hint, command.is_some(), endpoint.as_deref()),
            command,
            endpoint,
            args_count,
            vec![format!("Loaded from {}", config.label)],
        ));
    }

    Ok(records)
}

fn build_mcp_record(
    cli: &str,
    name: &str,
    config: &McpConfigSpec,
    enabled: bool,
    transport: &str,
    command: Option<String>,
    endpoint: Option<String>,
    args_count: usize,
    notes: Vec<String>,
) -> McpServerRecord {
    let healthy = command.is_some() || endpoint.is_some();

    McpServerRecord {
        id: format!(
            "{}::mcp::{}::{}",
            cli,
            slugify(name),
            slugify(&config.path.display().to_string())
        ),
        cli: cli.to_string(),
        display_name: humanize_slug(name),
        transport: transport.to_string(),
        source: config.scope.to_string(),
        config_path: config.path.display().to_string(),
        enabled_state: if enabled {
            "enabled".to_string()
        } else {
            "disabled".to_string()
        },
        health: if healthy {
            "healthy".to_string()
        } else {
            "warning".to_string()
        },
        command,
        endpoint,
        args_count,
        notes,
    }
}

fn toggle_claude_skill_impl(request: ToggleSkillRequest) -> Result<ToggleSkillResult, String> {
    if request.cli != "claude" {
        return Err("Only Claude Code assets can be toggled right now.".to_string());
    }

    let home =
        home_dir().ok_or_else(|| "Unable to resolve the current home directory.".to_string())?;
    let current_path = PathBuf::from(&request.location);
    let (active_root, disabled_root) = claude_asset_roots(&home, &request.kind)?;

    let (source_root, target_root, next_state, action_verb) = match request.enabled_state.as_str() {
        "enabled" => (&active_root, &disabled_root, "disabled", "disable"),
        "disabled" => (&disabled_root, &active_root, "enabled", "enable"),
        "unknown" => {
            if current_path.starts_with(&active_root) {
                (&active_root, &disabled_root, "disabled", "disable")
            } else if current_path.starts_with(&disabled_root) {
                (&disabled_root, &active_root, "enabled", "enable")
            } else {
                return Err(
                    "Unable to infer whether this Claude asset is currently enabled or disabled."
                        .to_string(),
                );
            }
        }
        other => {
            return Err(format!(
                "Unsupported enabled state '{other}' for Claude toggle."
            ))
        }
    };

    if !current_path.exists() {
        return Err(format!(
            "The selected Claude asset no longer exists at {}. Refresh the inventory and try again.",
            current_path.display()
        ));
    }

    match request.kind.as_str() {
        "command" if !current_path.is_file() => {
            return Err(format!(
                "Claude command toggle expected a markdown file at {}, but it was not found.",
                current_path.display()
            ))
        }
        "skill" if !current_path.is_dir() => {
            return Err(format!(
                "Claude skill toggle expected a directory at {}, but it was not found.",
                current_path.display()
            ))
        }
        "command" | "skill" => {}
        other => {
            return Err(format!(
                "Claude toggle currently supports only command and skill assets, not '{other}'."
            ))
        }
    }

    let relative_path = current_path.strip_prefix(source_root).map_err(|_| {
        format!(
            "Only Claude assets under {} can be toggled right now.",
            source_root.display()
        )
    })?;

    if relative_path.as_os_str().is_empty() {
        return Err("Refusing to toggle the Claude root directory itself.".to_string());
    }

    let target_path = target_root.join(relative_path);

    if target_path.exists() {
        return Err(format!(
            "Cannot {action_verb} this Claude {} because the target path already exists: {}.",
            request.kind,
            target_path.display()
        ));
    }

    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to prepare {}: {error}", parent.display()))?;
    }

    fs::rename(&current_path, &target_path).map_err(|error| {
        format!(
            "Failed to {action_verb} Claude {} at {}: {error}",
            request.kind,
            current_path.display()
        )
    })?;

    prune_empty_directories(current_path.parent(), source_root)?;

    let message = if next_state == "disabled" {
        format!(
            "Disabled the Claude {} and moved it to {}.",
            request.kind,
            target_path.display()
        )
    } else {
        format!(
            "Enabled the Claude {} and restored it to {}.",
            request.kind,
            target_path.display()
        )
    };

    Ok(ToggleSkillResult {
        skill_id: request.id,
        enabled_state: next_state.to_string(),
        location: target_path.display().to_string(),
        message,
    })
}

fn prune_empty_directories(mut current: Option<&Path>, stop_root: &Path) -> Result<(), String> {
    while let Some(directory) = current {
        if directory == stop_root {
            break;
        }

        let mut entries = fs::read_dir(directory)
            .map_err(|error| format!("Failed to inspect {}: {error}", directory.display()))?;
        if entries.next().is_some() {
            break;
        }

        fs::remove_dir(directory)
            .map_err(|error| format!("Failed to clean up {}: {error}", directory.display()))?;
        current = directory.parent();
    }

    Ok(())
}

fn relative_identity(root: &Path, path: &Path) -> Option<String> {
    path.strip_prefix(root)
        .ok()
        .map(|value| value.display().to_string())
        .filter(|value| !value.is_empty())
}

fn build_skill_id(cli: &str, kind: &str, scope: &str, identity: &str) -> String {
    format!("{}::{}::{}::{}", cli, kind, scope, slugify(identity))
}

fn parse_skill_markdown(path: &Path, fallback_name: &str) -> Result<(String, String), String> {
    let content = fs::read_to_string(path)
        .map_err(|error| format!("Failed to read {}: {error}", path.display()))?;
    let mut name = fallback_name.to_string();
    let mut description = String::new();

    let mut lines = content.lines();
    if matches!(lines.next(), Some("---")) {
        for line in &mut lines {
            let trimmed = line.trim();
            if trimmed == "---" {
                break;
            }

            if let Some(value) = trimmed.strip_prefix("name:") {
                name = humanize_slug(value.trim());
            }

            if let Some(value) = trimmed.strip_prefix("description:") {
                description = value.trim().to_string();
            }
        }
    }

    if description.is_empty() {
        description = content
            .lines()
            .map(str::trim)
            .find(|line| !line.is_empty() && !line.starts_with('#') && !line.starts_with("---"))
            .unwrap_or("No description provided.")
            .to_string();
    }

    Ok((name, description))
}

fn parse_command_markdown(path: &Path) -> Result<String, String> {
    let content = fs::read_to_string(path)
        .map_err(|error| format!("Failed to read {}: {error}", path.display()))?;

    let description = content
        .lines()
        .map(str::trim)
        .find_map(|line| {
            if line.is_empty() {
                return None;
            }

            if let Some(heading) = line.strip_prefix('#') {
                let value = heading.trim();
                return (!value.is_empty()).then(|| value.to_string());
            }

            Some(line.to_string())
        })
        .unwrap_or_else(|| "No description provided.".to_string());

    Ok(description)
}

fn determine_transport(
    transport_hint: Option<&str>,
    has_command: bool,
    endpoint: Option<&str>,
) -> &'static str {
    match transport_hint.unwrap_or_default().to_ascii_lowercase().as_str() {
        "http" => "http",
        "sse" => "sse",
        "stdio" => "stdio",
        "local" => "local",
        _ if endpoint.is_some() => "http",
        _ if has_command => "local",
        _ => "unknown",
    }
}

fn sanitize_endpoint(endpoint: &str) -> String {
    endpoint
        .split('#')
        .next()
        .unwrap_or(endpoint)
        .split('?')
        .next()
        .unwrap_or(endpoint)
        .to_string()
}

fn config_format_label(format: ConfigFormat) -> &'static str {
    match format {
        ConfigFormat::Json => "json",
        ConfigFormat::Toml => "toml",
    }
}

fn is_command_available(binary: &str) -> bool {
    let Some(path_var) = env::var_os("PATH") else {
        return false;
    };

    let extensions: Vec<String> = if cfg!(windows) {
        env::var("PATHEXT")
            .unwrap_or_else(|_| ".EXE;.CMD;.BAT;.COM".to_string())
            .split(';')
            .map(|value| value.trim().to_string())
            .collect()
    } else {
        vec![String::new()]
    };

    for directory in env::split_paths(&path_var) {
        let candidate = directory.join(binary);
        if candidate.is_file() {
            return true;
        }

        if cfg!(windows) {
            for extension in &extensions {
                if extension.is_empty() {
                    continue;
                }

                if directory.join(format!("{}{}", binary, extension)).is_file() {
                    return true;
                }
            }
        }
    }

    false
}

fn slugify(value: &str) -> String {
    let mut slug = String::new();
    let mut previous_dash = false;

    for ch in value.trim().to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            slug.push(ch);
            previous_dash = false;
        } else if !previous_dash {
            slug.push('-');
            previous_dash = true;
        }
    }

    slug.trim_matches('-').to_string()
}

fn humanize_slug(value: &str) -> String {
    value
        .split(|ch| ch == '-' || ch == '_')
        .filter(|segment| !segment.is_empty())
        .map(|segment| {
            let mut chars = segment.chars();
            match chars.next() {
                Some(first) => format!("{}{}", first.to_ascii_uppercase(), chars.as_str()),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}
