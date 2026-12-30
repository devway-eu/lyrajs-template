# Changelog

All notable changes to `create-lyrajs` (lyrajs-template) will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.7.0]

### Added
- `config/database.yaml`: `socket_path`, `ssl` and `allow_public_key_retrieval` (`@lyra-js/core` 2.7.0, F31), with
  `DB_SOCKET_PATH`, `DB_SSL`, `DB_ALLOW_PUBLIC_KEY_RETRIEVAL` empty in `.env.example`: MySQL 8 needs one of them
  (mysql2 3.26+ refuses its default authentication over plain TCP until the server has cached the password).

### Changed
- `@lyra-js/core` dependency `^2.7.0` (nodemailer 10, mysql2 3.27).

## [2.6.2] - 2026-12-30

### Added
- `config/database.yaml`: `pool_size: "%env(DB_POOL_SIZE)%"`, and `DB_POOL_SIZE=10` in `.env.example`
  (`@lyra-js/core` 2.6.2; 10 when empty).

### Changed
- `ErrorController`: the 4xx routes answer the thrown error's message (`this.req.error`, `@lyra-js/core` 2.6.2, I15),
  their old text when requested directly; the 500 route keeps its fixed text.
- `ErrorController`: the 7 routes are declared `: Response` (they return `this.res.status(...).json(...)`, which returns
  the response since `@lyra-js/core` 2.6.2, I17: `: void` no longer type-checks). `UserController.list()` loses its
  `Promise<void>` annotation, like the other methods. Projects made from an older template: same change in their
  `ErrorController` when upgrading to `@lyra-js/core` 2.6.2.

## [2.6.1] - 2026-12-29

### Added
- `config/database.yaml`: commented `entity_dir` setting (`@lyra-js/core` 2.6.1, F30).

## [2.6.0] - 2026-12-28

### Security
- **No mass assignment in the user controllers** - With `@lyra-js/core` 2.6, `save()` writes plain objects (it saved
  nothing before), which made the controllers' `save(data)` calls open: `PATCH /user/:user` and
  `PATCH /auth/update-account` would have saved any column sent (`role`, `is_verified`, `email`...) and, without an
  `id` in the body, inserted a new user; `POST /user` saved the body instead of the user it built (password not
  hashed, role from the client). They now copy the allowed fields (username, firstname, lastname; password hashed on
  `update-account`), keep the user's `id`, and only a user whose role is higher may change a role, never above its
  own. `POST /user` throws its validation errors (they were created and never thrown). Needs `@lyra-js/core`
  ^2.6.0 (`AccessControl.hasRole`).

### Changed
- **`config/parameters.yaml`: `di_discovery`** (commented) - the dependency injection rule, read by the app and by
  `fixtures:load`.
- **`config/redis.yaml`: `command_timeout`** (commented) - the cache's time limit per operation.
- **`npm run dev` sees new files** - `tsx watch --include "src/**/*" --include "config/**/*"`: controllers, services,
  repositories and jobs are discovered with dynamic imports, so a new file wasn't watched until a manual restart.
- **`GET /auth/refresh-token`** - Uses `AccessControl.authenticateRefreshToken()` (`@lyra-js/core` 2.6): the app's
  checks (`app.useAuthChecks`) apply, so an ended session or a deleted account can't mint new access tokens; the new
  access token keeps the refresh token's claims (e.g. `sessionId`); a 503 (checks unavailable) is answered as such
  instead of signing the user out. Also fixes the sign-out redirect on errors, which threw (`securityConfig` was
  declared inside the `try`).
- **src/server.ts CORS** - `cors()` now really answers preflights (placed before `optionsHandler` by
  `@lyra-js/core` 2.6; before, the built-in answer with `*` won and the configured origin and credentials were lost);
  `origin` is a list, the allowed headers are `Content-Type, Authorization`, and the rate-limit headers are exposed.
- **src/server.ts** - Comments the `trust proxy` / `client ip header` settings to set behind a proxy (client IPs and
  rate limits, `@lyra-js/core` 2.6).
- **config/redis.yaml** - Lists the new optional settings of `@lyra-js/core`'s cache manager, commented out: `path`
  (Unix socket), `db`, `tls`, `cache_prefix`, `on_reconnect`, `replay_queue_size`.

## [2.0.0] - 2026-01-16

### Added

#### New Directories
- **src/jobs/** - Directory for scheduled job classes
  - Includes `ExampleJob.ts` demonstrating scheduler usage
  - Auto-discovered by the scheduler system
- **src/templates/** - Directory for SSR templates
  - Includes `ExampleRender.tsx` showing JSX template usage
  - Contains `layout/` subdirectory for layout templates
  - Includes README.md with template documentation
- **public/** - Directory for static assets
  - Contains `assets/` subdirectory for images, CSS, fonts, etc.
  - Served via static file middleware

#### New Template Files
- **ExampleJob.ts** - Demonstrates job scheduling with @Job and @Schedule decorators
- **ExampleRender.tsx** - Example JSX/TSX template for SSR
- **Layout Templates** - Base layout templates for consistent page structure

#### Enhanced Server Configuration
- **SSR Configuration** - Template engine settings in server.ts
  - Engine selection (jsx/tsx)
  - Templates directory path
  - Engine-specific options
- **Scheduler Configuration** - Optional scheduler enablement
  - Timezone configuration
  - Job auto-discovery setup
- **Static File Serving** - Configuration for serving static assets
  - Public directory mapping
  - Asset path configuration
- **Dependency Injection Setup** - Registration of third-party libraries
  - bcrypt registration for DI
  - jwt registration for DI

#### New Features in Generated Projects
- **Server-Side Rendering** - Full SSR support out of the box
- **Job Scheduling** - Pre-configured scheduler with example job
- **Static Assets** - Ready-to-use public assets directory
- **Enhanced DI** - Dependency injection configured and ready to use

### Changed

#### Server Setup (src/server.ts)
- **Server Creation** - Now uses `createServer()` from @lyra-js/core
  - Replaces manual Express setup
  - Built-in middleware and configuration
- **Server Settings** - New `setSetting()` API for configuration
  - Trust proxy settings
  - Request size limits
  - SSR engine configuration
- **Third-party Registration** - Libraries registered for DI
  - bcrypt available for injection
  - jwt available for injection
- **Controller Discovery** - Controllers now auto-discovered from src/controller
  - No manual registration needed for decorated controllers
  - Decorator-based route definition

#### Controller System
- **Route Definition** - Controllers now use decorators for routes
  - @Route, @Get, @Post, @Put, @Delete decorators
  - @Param decorators for parameters
  - No separate route files needed
- **Dependency Injection** - Controllers support constructor injection
  - Repositories auto-injected
  - Services auto-injected
  - Third-party libraries injectable

#### Project Structure
- **Template Organization** - Better organization of template components
  - Separation of concerns (jobs, templates, public)
  - Clear directory purposes
  - Improved discoverability

#### Configuration Files
- **Enhanced Security Config** - Additional security settings
  - Request size limits
  - Rate limiting configuration
- **Server Configuration** - New server-specific settings
  - SSR configuration
  - Static file serving
  - Scheduler settings

### Enhanced

#### Authentication System
- **Controller Decorators** - AuthController uses new decorator system
- **Service Injection** - Auth services properly injected via DI
- **Type Safety** - Better type safety with parameter decorators

#### User Management
- **Controller Decorators** - UserController uses new decorator system
- **Repository Injection** - UserRepository auto-injected
- **Route Definition** - Routes defined with decorators

#### Development Experience
- **Hot Reload** - Still available via `npm run dev`
- **Type Safety** - Enhanced TypeScript support with decorators
- **Auto-discovery** - No manual registration of components
- **Better Defaults** - More sensible default configurations

#### Testing
- **Test Structure** - Updated test examples for new decorator system
- **Type Safety** - Better typed test utilities

### Removed

#### Manual Configuration
- **Route Files** - No longer need separate route definition files
  - Routes now defined in controllers with decorators
- **Manual Controller Registration** - Decorated controllers auto-discovered
  - No manual import and registration needed
- **Manual Express Setup** - Server setup simplified
  - ExpressJS replaced by LyraServer through `createServer()`

### Migration Guide

#### From v1 to v2

See our [migration guide](https://lyrajs.dev/migration-guide/v1-to-v2).

### Breaking Changes

1. **Server Initialization**: Must use `createServer()` instead of raw Express
2. **Controller Routes**: Routes must be defined with decorators, not in separate route files
3. **Controller Registration**: Controllers are auto-discovered, manual registration removed
4. **Dependency Injection**: Services and repositories must use constructor injection

### New Project Structure

```
my-lyrajs-project/
├── src/
│   ├── controller/          # HTTP controllers with route decorators
│   ├── entity/              # Database entities
│   ├── repository/          # Data access repositories
│   ├── services/            # Business logic services
│   ├── middleware/          # Custom middleware
│   ├── jobs/                # 🆕 Scheduled jobs
│   ├── templates/           # 🆕 SSR templates (JSX/TSX)
│   ├── router/              # ⚠️ Deprecated (use decorators)
│   ├── fixtures/            # Database seed data
│   ├── tests/               # Test files
│   ├── types/               # TypeScript type definitions
│   └── server.ts            # 🔄 Updated server entry point
├── public/                  # 🆕 Static assets
│   └── assets/              # Images, CSS, fonts, etc.
├── config/                  # YAML configuration files
├── migrations/              # Database migrations
├── backups/                 # Database backups
├── logs/                    # Application logs
└── package.json
```

## [1.1.3] - 2025-12-31

### Previous Version Features

- Project scaffolding with best practices
- Pre-built authentication system (registration, login, JWT)
- User management (CRUD operations)
- MySQL/MariaDB database configuration
- Migration system with example User entity
- Fixture system for seed data
- Hot-reload development mode
- TypeScript, ESLint, and Prettier pre-configured
- Path aliases and organized folder structure

---

For detailed documentation and upgrade guides, visit [lyrajs.dev](https://lyrajs.dev).
