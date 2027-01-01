/** Shared with Android's sorted two-person IDs and Firestore rules. */
export function privateChatId(myUid, otherUid) {
  if (typeof myUid !== "string" || typeof otherUid !== "string" || !myUid ||
      !otherUid || myUid === otherUid || myUid.includes("/") || otherUid.includes("/")) {
    throw new Error("Two different signed-in family members are required");
  }
  return "dm_" + [myUid, otherUid].sort().join("_");
}
export function availablePrivateChats(myUid, members) {
  return (members || []).filter(m => m && m.status === "ACTIVE" &&
    typeof m.uid === "string" && m.uid !== myUid && !!myUid)
    .map(m => ({ id: privateChatId(myUid, m.uid), uid: m.uid, name: String(m.name || "Family member").slice(0,100) }));
}
export function memberForPrivateChat(myUid, chatId, members) {
  return availablePrivateChats(myUid, members).find(m => m.id === chatId) || null;
}
