# ALZÉRA automation architecture

- **EventBus:** an in-process `SharedFlow<AppEvent>`. Events: RecordCreated, RecordDue, EmailMatched (from read-only Gmail), DocumentExpiring, TaskOverdue, AgentStepDone. Repositories publish after successful writes.
- **Automation:** `{id, trigger(eventType, filter), conditions, actions[], approval, enabled, history}`, stored on the phone (later per space).
- **Runner:**
  - In the foreground: subscribes to the bus.
  - In the background: a periodic WorkManager job (at least 15 minutes, as Android allows) checks due triggers.
  - Never promises exact timing.
- **Actions:** only registered tools, run through `ActionGateway`, so approvals, permissions, audit and the emergency stop all apply.
- **Safety:**
  - Duplicate prevention by (automation, event id).
  - At most N runs an hour.
  - No loops: an action's own events do not trigger the same automation.
- **Templates:**
  - bill email → reminder (asks before creating the expense)
  - document expiry → reminder
  - subscription renewal → notify
  - overdue task → nudge
