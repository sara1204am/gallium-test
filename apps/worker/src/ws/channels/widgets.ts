// Widgets channel — server-push only.
// The ToadScheduler (or a BullMQ job) calls hub.emit(`office:<id>`, 'widget:update', ...)
// to refresh dashboard widgets for all connected users in an office.
// Tier 1: no scheduler job wired yet. Hub is ready to receive external pushes.
export {};
