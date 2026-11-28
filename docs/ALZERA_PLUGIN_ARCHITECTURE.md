# ALZÉRA plugin architecture

Android and Google Play forbid downloading and running code, and running untrusted code would break the security model. ALZÉRA plugins are therefore **declarative**, shipped inside the signed app or described by signed JSON.

```kotlin
data class PluginManifest(
    val id: String, val name: String, val developer: String, val version: String,
    val kind: Kind,                // MODULE, CONNECTOR, AI_PROVIDER, AGENT_TOOL, SMART_HOME
    val permissions: List<Perm>,   // read:finance, write:calendar, network:api.example.com …
    val spaces: Set<SpaceKind>,    // PERSONAL, FAMILY
    val tools: List<ToolDecl>,     // name, input schema, sensitive flag
    val enabledByDefault: Boolean = false
)
```

- **Registry:** `PluginRegistry` lists the built-in manifests (each existing connector becomes one). The catalogue screen shows enable or disable, the permissions asked for, and activity.
- **Enforcement:** a plugin's tools run only through `ActionGateway`, checked against its declared permissions and the person's own permissions.
- **Third parties:** signed JSON manifests that call allow-listed HTTPS APIs only. This is deferred to Phase K; no marketplace in the first release.
- **Cost:** a manifest declares any paid API it uses; nothing paid is ever enabled silently.
