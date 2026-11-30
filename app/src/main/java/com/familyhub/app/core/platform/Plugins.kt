package com.familyhub.app.core.platform

import android.content.Context

/**
 * ALZÉRA plugins: declarative manifests for parts of the app that reach outside it or act for you. They ship inside
 * the signed app (no downloaded code). Each one says what it may touch; turning one off stops it everywhere, and
 * every action it takes still goes through [PermissionEngine] with its declared sections as the limit.
 */
object Plugins {
    enum class Kind { CONNECTOR, AI_PROVIDER, AGENT, AUTOMATION, TOOL }

    data class Manifest(
        val id: String, val name: String, val kind: Kind, val version: String,
        val developer: String = "Sarah AI (built in)",
        val permissions: List<String>, val network: List<String>, val sections: Set<String>,
        val about: String, val cost: String = "Free"
    )

    val ALL: List<Manifest> = listOf(
        Manifest("google_read", "Google (read)", Kind.CONNECTOR, "1.0", permissions = listOf("Read Gmail", "Read Drive", "Read Calendar"),
            network = listOf("gmail.googleapis.com", "www.googleapis.com"), sections = emptySet(), about = "Lets the assistant search your mail, files and calendar when you ask."),
        Manifest("google_write", "Google (add events, save files)", Kind.CONNECTOR, "1.0", permissions = listOf("Add Calendar events you confirm", "Save files you choose to Drive"),
            network = listOf("www.googleapis.com"), sections = setOf("calendar", "documents"), about = "Each write is confirmed by you."),
        Manifest("microsoft365", "Microsoft 365", Kind.CONNECTOR, "1.0", permissions = listOf("Read Outlook mail", "Read calendar", "Read OneDrive file names"),
            network = listOf("login.microsoftonline.com", "graph.microsoft.com"), sections = emptySet(), about = "Needs your own Azure app registration."),
        Manifest("openrouter", "OpenRouter (free)", Kind.AI_PROVIDER, "1.0", permissions = listOf("Send your chat messages"), network = listOf("openrouter.ai"), sections = emptySet(),
            about = "Free models with your own free key.", cost = "Free (daily limits)"),
        Manifest("groq", "Groq (free)", Kind.AI_PROVIDER, "1.0", permissions = listOf("Send your chat messages"), network = listOf("api.groq.com"), sections = emptySet(),
            about = "Fast free Llama models with your own free key.", cost = "Free (daily limits)"),
        Manifest("openai", "OpenAI", Kind.AI_PROVIDER, "1.0", permissions = listOf("Send your chat messages"), network = listOf("api.openai.com"), sections = emptySet(),
            about = "Uses your own API key.", cost = "Billed by OpenAI to your key"),
        Manifest("anthropic", "Anthropic Claude", Kind.AI_PROVIDER, "1.0", permissions = listOf("Send your chat messages"), network = listOf("api.anthropic.com"), sections = emptySet(),
            about = "Uses your own API key.", cost = "Billed by Anthropic to your key"),
        Manifest("cab_agent", "Cab agent", Kind.AGENT, "1.0", permissions = listOf("Open Uber, Ola or Rapido with your trip"), network = listOf("m.uber.com"), sections = emptySet(),
            about = "You tap Book yourself."),
        Manifest("job_agent", "Job agent", Kind.AGENT, "1.0", permissions = listOf("Read your career profile", "Open job sites"), network = listOf("linkedin.com"), sections = emptySet(),
            about = "You apply yourself; nothing is invented."),
        Manifest("trip_agent", "Trip planner (travel, calendar, finance and document agents)", Kind.AGENT, "1.0",
            permissions = listOf("Add the trip to the calendar", "Create a budget reminder", "Create a packing list"), network = listOf("google.com/travel"),
            sections = setOf("calendar", "tasks"), about = "Saves wait for your approval in Approval mode."),
        Manifest("browser_agent", "Assistant on web pages", Kind.AGENT, "1.0", permissions = listOf("Read the page when you tap Read", "Fill fields you approve"),
            network = emptyList(), sections = emptySet(), about = "Never reads or fills passwords, codes or card details; never submits."),
        Manifest("automations", "Automations", Kind.AUTOMATION, "1.0", permissions = listOf("Create reminders and tasks you approve", "Notify you"),
            network = emptyList(), sections = setOf("tasks"), about = "Runs while the app is open.")
    )

    private fun p(ctx: Context) = ctx.applicationContext.getSharedPreferences("fh_plugins", Context.MODE_PRIVATE)
    fun enabled(ctx: Context, id: String): Boolean = p(ctx).getBoolean("on_$id", true)
    fun setEnabled(ctx: Context, id: String, on: Boolean) {
        p(ctx).edit().putBoolean("on_$id", on).apply()
        AuditLog.add(ctx, "You", (if (on) "Turned on " else "Turned off ") + (ALL.firstOrNull { it.id == id }?.name ?: id), "Done")
    }

    /** The plugin as an actor for the permission engine: limited to the sections it declared. */
    fun actor(base: PermissionEngine.Actor, id: String): PermissionEngine.Actor =
        base.copy(kind = PermissionEngine.ActorKind.PLUGIN, pluginScopes = ALL.firstOrNull { it.id == id }?.sections ?: emptySet())
}
