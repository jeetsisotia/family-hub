package com.familyhub.app.ui.modules

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*

/** Records added with the super-app phase. All start as "Only me"; you can share any of them with the family. */

val MeetingNotesModule = ModuleDef(
    route = "meeting_notes", title = "Meeting Notes", icon = Icons.Rounded.Groups,
    collection = "items", typeValue = "meeting_note",
    subtitleKeys = listOf("attendees", "actions"),
    fields = listOf(
        FieldDef("title", "Meeting", required = true),
        FieldDef("dateMillis", "Date", FieldType.DATE, required = true),
        FieldDef("time", "Time", FieldType.TIME),
        FieldDef("attendees", "Who was there"),
        FieldDef("notes", "Notes", FieldType.MULTILINE),
        FieldDef("actions", "Action items (one per line)", FieldType.MULTILINE),
        FieldDef("followUpMillis", "Follow up on", FieldType.DATE)
    ),
    dateKeys = listOf(DateKey("followUpMillis", "Follow up")), newestFirst = true, alertDays = 3,
    privateByDefault = true,
    emptyText = "Write what was decided and who does what. Add a follow-up date to be reminded."
)

val PlacesModule = ModuleDef(
    route = "places", title = "Saved Places", icon = Icons.Rounded.Place,
    collection = "items", typeValue = "place",
    subtitleKeys = listOf("category", "address"),
    fields = listOf(
        FieldDef("title", "Name (for example Home, Office, School)", required = true),
        FieldDef("category", "Kind", FieldType.CHOICE, listOf("Home", "Work", "School", "Family", "Doctor", "Shop", "Restaurant", "Travel", "Other")),
        FieldDef("address", "Address", FieldType.MULTILINE, required = true),
        FieldDef("phone", "Phone"),
        FieldDef("notes", "Notes (gate code, floor, parking)", FieldType.MULTILINE)
    ),
    phoneKey = "phone", alerts = false, privateByDefault = true,
    emptyText = "Save addresses once and use them for cabs, directions and sharing."
)

val WishlistModule = ModuleDef(
    route = "wishlist", title = "Saved Products", icon = Icons.Rounded.FavoriteBorder,
    collection = "items", typeValue = "product",
    subtitleKeys = listOf("store", "priceText"),
    fields = listOf(
        FieldDef("title", "Product", required = true),
        FieldDef("store", "Store", FieldType.CHOICE, listOf("Amazon", "Flipkart", "Myntra", "Ajio", "Blinkit", "Zepto", "Local shop", "Other")),
        FieldDef("price", "Price seen (₹)", FieldType.NUMBER),
        FieldDef("targetPrice", "Buy if it drops to (₹)", FieldType.NUMBER),
        FieldDef("link", "Link"),
        FieldDef("memberName", "For", FieldType.MEMBER),
        FieldDef("notes", "Notes", FieldType.MULTILINE)
    ),
    alerts = false, privateByDefault = true, newestFirst = true, autoCreatedAt = true,
    postProcess = { m, _, _ ->
        val p = (m["price"] as? Number)?.toDouble()
        m["priceText"] = if (p != null) "₹" + "%,.0f".format(p) else ""
    },
    emptyText = "Keep products you are thinking of buying, with the price you saw. Family Hub does not track prices online."
)

val OrdersModule = ModuleDef(
    route = "orders", title = "Orders & Returns", icon = Icons.Rounded.LocalShipping,
    collection = "items", typeValue = "order",
    subtitleKeys = listOf("store", "status"),
    amountKey = "amount",
    fields = listOf(
        FieldDef("title", "What you ordered", required = true),
        FieldDef("store", "Store", FieldType.CHOICE, listOf("Amazon", "Flipkart", "Myntra", "Ajio", "Swiggy", "Zomato", "Blinkit", "Zepto", "BigBasket", "Other")),
        FieldDef("amount", "Amount (₹)", FieldType.NUMBER),
        FieldDef("orderedMillis", "Ordered on", FieldType.DATE, required = true),
        FieldDef("status", "Status", FieldType.CHOICE, listOf("Ordered", "Shipped", "Delivered", "Return requested", "Returned", "Refunded", "Cancelled")),
        FieldDef("deliveryMillis", "Expected delivery", FieldType.DATE),
        FieldDef("returnByMillis", "Return by", FieldType.DATE),
        FieldDef("orderId", "Order number"),
        FieldDef("notes", "Notes", FieldType.MULTILINE)
    ),
    dateKeys = listOf(DateKey("returnByMillis", "Return by"), DateKey("deliveryMillis", "Delivery")),
    alertDays = 3, privateByDefault = true, newestFirst = true,
    emptyText = "Add orders by hand to keep delivery and return dates in one place. Family Hub does not read your shopping accounts."
)

val SuperModules: List<ModuleDef> = listOf(MeetingNotesModule, PlacesModule, WishlistModule, OrdersModule)
