# CampusCare

CampusCare is a college issue-reporting and staff-management app. The existing browser app is at [`index.html`](./index.html); the Capacitor project is kept separately in [`mobile/`](./mobile/).

## Database

For a new Supabase project, follow [`database/setup/README.md`](./database/setup/README.md) and run [`database/setup.sql`](./database/setup.sql). The numbered modules are the source of truth; regenerate the combined SQL after module edits with:

```powershell
node database\setup\build-master.mjs
```

The full install is designed for a new project. Back up and compare an existing database before applying its core schema or RLS policies.

## Mobile APK

See [`mobile/README.md`](./mobile/README.md). The mobile project copies the current `static/` assets before building and uses Capacitor plugins for Google OAuth deep links, camera/photo capture, network state, and native push notifications.

## Backend portability

The current provider is Supabase. The database module boundaries and current domain operations are documented in [`database/README.md`](./database/README.md); Supabase-specific Auth, RLS, RPC, and Storage behavior must be implemented for any replacement provider.
