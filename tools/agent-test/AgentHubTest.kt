import com.familyhub.app.core.agent.AgentHub
import com.familyhub.app.core.agent.AgentHub.Status
import java.io.File

fun main() {
    var n = 0
    fun ok(c: Boolean, what: String) { check(c) { "FAILED: $what" }; n++ }

    // Twelve groups from the master spec, each with at least one agent that works today.
    ok(AgentHub.GROUPS.size == 12, "twelve groups")
    ok(AgentHub.GROUPS.map { it.id }.toSet().size == 12, "unique group ids")
    AgentHub.GROUPS.forEach { g ->
        ok(AgentHub.inGroup(g.id).isNotEmpty(), "group ${g.id} has agents")
        ok(AgentHub.inGroup(g.id).any { it.canOpen }, "group ${g.id} has a working agent")
    }
    ok(AgentHub.AGENTS.map { it.id }.toSet().size == AgentHub.AGENTS.size, "unique agent ids")
    ok(AgentHub.AGENTS.all { AgentHub.group(it.group) != null }, "every agent is in a known group")

    // No fake controls: planned agents open nothing; working ones open a screen or a prompt; others explain why.
    AgentHub.AGENTS.forEach { a ->
        if (a.status == Status.PLANNED) ok(!a.canOpen && a.route == null && a.prompt == null, "${a.id}: planned agent has no action")
        else ok(a.canOpen, "${a.id}: non-planned agent can open")
        if (a.status != Status.AVAILABLE) ok(a.note.isNotBlank(), "${a.id}: limited/planned agent explains why")
        if (a.status == Status.AVAILABLE) ok(a.route != null, "${a.id}: available agent opens a real screen")
    }

    // Every route is one the app really has (special screens or record modules).
    val root = listOf("../../app", "app").map { File(it, "src/main/java/com/familyhub/app/ui") }.first { it.exists() }
    val extra = File(root, "ExtraRoutes.kt").readText()
    val modules = File(root, "modules/ModuleDefs.kt").readText()
    val known = Regex("\"([a-z_]+)\"").findAll(extra.substringAfter("val ExtraRouteIds").substringBefore(")\n")).map { it.groupValues[1] }.toSet() +
        Regex("route = \"([a-z_]+)\"").findAll(modules).map { it.groupValues[1] }.toSet()
    AgentHub.AGENTS.mapNotNull { it.route }.forEach { r -> ok(r in known, "route $r exists in the app") }

    // Search.
    ok(AgentHub.search("emi").first().id == "loans", "emi finds loans")
    ok(AgentHub.search("LinkedIn").any { it.id == "jobs" }, "linkedin finds the jobs agent")
    ok(AgentHub.search("dubai flight").any { it.id == "trip" }, "multi-word search")
    ok(AgentHub.search("jobs").first().id == "jobs", "name match ranks first")
    ok(AgentHub.search("finance").all { it.group == "finance" }, "group name matches")
    ok(AgentHub.search("").size == AgentHub.AGENTS.size, "blank shows all")
    ok(AgentHub.search("", "travel").all { it.group == "travel" }, "group filter")
    ok(AgentHub.search("zzzz").isEmpty(), "no match")
    val price = AgentHub.search("price")
    ok(price.isNotEmpty(), "price search finds something")

    // Favourites and recents.
    ok(AgentHub.toggleFavourite(emptyList(), "jobs") == listOf("jobs"), "add favourite")
    ok(AgentHub.toggleFavourite(listOf("jobs", "trip"), "jobs") == listOf("trip"), "remove favourite")
    ok(AgentHub.toggleFavourite(listOf("trip"), "nope") == listOf("trip"), "unknown id ignored")
    ok(AgentHub.pushRecent(listOf("trip", "jobs"), "jobs") == listOf("jobs", "trip"), "recent moves to front")
    ok(AgentHub.pushRecent(AgentHub.AGENTS.map { it.id }, "cab").size == 6, "recent capped at 6")
    ok(AgentHub.decode("jobs, trip,,ghost,jobs") == listOf("jobs", "trip"), "decode drops unknown and repeats")
    ok(AgentHub.decode(null).isEmpty(), "decode null")
    ok(AgentHub.decode(AgentHub.encode(listOf("cab", "gym"))) == listOf("cab", "gym"), "encode round trip")
    ok(AgentHub.counts().values.sum() == AgentHub.AGENTS.size, "status counts add up")

    println("ALL PASSED ($n): Agent Hub catalog, honest status, routes, search, favourites (D07)")
}
