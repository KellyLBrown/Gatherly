# Gatherly

Gatherly is an AI-powered event planner for personal gatherings and work events in the United States. An organizer plans an event through chat or an editable brief, researches venues and activities, invites guests, collects RSVPs and optional votes, and shares the finalized event with participants.

The MVP runs on Cloudflare. Organizers handle reservations and payments directly with venues.

## Features

- Conversational intake for occasion, location, budget, preferred activity or atmosphere, and group size, with optional scheduling and accessibility or dietary requirements.
- Venue discovery with source links, pricing qualifications, reservation guidance, and suggestions for narrowing a search.
- Passwordless email verification for organizers and guests.
- Private planning workspace, individual and group invitation links, optional multi-select activity polling, RSVP deadlines, and reminders.
- Shared event page with confirmed details, calendar downloads, and a threaded message board.
- Organizer updates for guest activity, response closure, and final selection.

## Getting started

Requirements are Node.js 22.19 or later and npm. The Cloudflare CLI (`cf`) is installed as a project dependency.

```sh
npm ci
npm run db:local
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The local preview supports a sample organizer account and passwordless sign-in with synthetic email addresses, such as `organizer@example.com` and `guest@example.com`.

- Verification codes appear in the local UI for testing. Use a separate browser profile or sign out to try the guest flow.
- Research returns three clearly labeled illustrative activity ideas.
- Invitation, reminder, and notification messages appear in the local email outbox on the Guests tab.
- Local D1 and Durable Object data persists in `.cloudflare/state`. Git ignores that directory and the rest of `.cloudflare/`.

The development configuration is restricted to localhost and omits the live AI and email bindings. Local development requires no Cloudflare account credentials.

## Architecture

The application is written in TypeScript with React, Vite, Zod, the Cloudflare Agents SDK, and the AI SDK. One Worker serves the SPA and its HTTP API, with one SQLite-backed Durable Object per event.

```mermaid
flowchart TD
    O[Organizer browser] --> W[Cloudflare Worker]
    G[Guest browser] --> W
    W --> S[Workers Static Assets / React SPA]
    W --> T[Turnstile verification]
    W --> D[(D1 database)]
    W --> A[EventAgent / Durable Object]
    A --> Q[(Per-event SQLite storage)]
    A --> P[Planner and research pipeline]
    P --> GW[AI Gateway]
    GW --> AI[Workers AI]
    GW --> WS[Cloudflare Web Search]
    P --> WF[Web fetch / evidence]
    W --> E[Cloudflare Email Sending]
    A --> E
    A --> R[Agents scheduled callbacks]
```

### Cloudflare services

| Service                        | Responsibility                                                                                                                                  |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Workers and Static Assets      | Host the React application, serve API routes, authenticate sessions, validate requests, and dispatch event operations.                          |
| Agents SDK and Durable Objects | Manage event-specific state and operations through a named `EventAgent`; persist the event document and run scheduled RSVP and email callbacks. |
| D1                             | Store users, sign-in challenges, hashed session tokens, the organizer's event directory, and AI usage counters.                                 |
| Workers AI and AI Gateway      | Classify planning requests, extract event details, generate planning guidance, and evaluate sourced venue evidence.                             |
| Cloudflare Web Search          | Discover relevant source pages through the Agents SDK's web search integration.                                                                 |
| Turnstile                      | Validate production email-code requests against the configured hostname.                                                                        |
| Email Sending                  | Deliver verification codes, invitations, reminders, event updates, and completion notifications.                                                |

### Source structure

| Path                              | Purpose                                                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `src/client/main.tsx`             | React landing page, authentication, organizer dashboard, planning chat, event editor, venue cards, guest management, and guest page. |
| `src/client/api.ts`               | HTTP client and request error handling.                                                                                              |
| `src/client/styles.css`           | Responsive application styling and component layouts.                                                                                |
| `src/shared.ts`                   | Shared domain types, brief completeness, RSVP counts, and pricing helpers.                                                           |
| `src/server/index.ts`             | Worker entry point, route dispatch, session checks, and request validation.                                                          |
| `src/server/auth.ts`              | Passwordless email challenges, session lifecycle, Turnstile verification, and transactional email delivery.                          |
| `src/server/event-agent.ts`       | Durable Object event document, event lifecycle, invitation access, RSVPs, votes, message board, notifications, and scheduling.       |
| `src/server/planner.ts`           | AI scope classification, conversational intake, published-event guidance, venue research, and local simulation.                      |
| `src/server/intake.ts`            | Reconciliation and evidence validation for model-proposed updates to the current event brief.                                        |
| `src/server/planning-logic.ts`    | Deterministic follow-up questions, search query construction, and evidence normalization.                                            |
| `src/server/research-evidence.ts` | Venue candidate validation, source attribution, and verification of documented prices and venue facts.                               |
| `src/server/scope-policy.ts`      | Event-planning scope rules, prompt override detection, and allowed research terms.                                                   |
| `src/server/schedule.ts`          | Time-zone inference and event/RSVP deadline validation.                                                                              |
| `src/server/usage.ts`             | Atomic D1 reservations for per-user and application-wide AI usage.                                                                   |
| `src/server/validation.ts`        | Shared validation schemas, token generation, and URL handling.                                                                       |
| `migrations/`                     | Versioned D1 schema for authentication, event directory, and AI usage.                                                               |
| `cloudflare.config.ts`            | Worker entry point, static assets, Durable Object export, and environment-specific bindings.                                         |
| `tests/`                          | Unit, simulated production-path, and local HTTP integration tests.                                                                   |

### Data and API boundaries

D1 provides shared authentication and event lookup. Each `EventAgent` keeps the complete event document in its own SQLite storage. That document includes the brief, shortlist, invitations, RSVP and vote records, conversation, posts, notices, and email outbox. The Worker resolves the event by UUID and checks the authenticated caller before invoking an agent action. The agent also enforces event ownership and guest membership for its operations.

API routes are grouped into the following areas.

| Routes                                                                                           | Behavior                                                                        |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `GET /api/config`, `GET /api/session`                                                            | Client configuration and current session.                                       |
| `POST /api/auth/request`, `/verify`, `/logout`                                                   | Request a verification code, exchange it for a session, and sign out.           |
| `GET /api/events`, `POST /api/events`                                                            | List an organizer's events and create a new draft.                              |
| `GET /api/events/:id`                                                                            | Read the private organizer event document.                                      |
| `POST /api/events/:id/brief`, `/chat`, `/research`, `/select`                                    | Update the brief, converse with the agent, find venues, and select activities.  |
| `POST /api/events/:id/add-guests`, `/remove-guest`, `/publish`, `/remind`, `/close`, `/finalize` | Manage invitations and the response lifecycle.                                  |
| `POST /api/events/:id/update-details`, `/reservation`, `/cancel`                                 | Maintain or cancel a published event.                                           |
| `POST /api/events/:id/join`, `/rsvp` and `GET /api/events/:id/guest`                             | Verify invitation membership, submit responses, and read the guest-facing view. |
| `POST /api/events/:id/post`, `/guest-post`                                                       | Post messages and replies, with access checked against the caller's role.       |

In the table, abbreviated action paths share the prefix shown in the first path of the row. JSON request bodies are schema-validated server-side. The guest-facing representation exposes event details, selected activities, the caller's RSVP, aggregate counts, and posts. The organizer's planning conversation, budget, private notes, requirements, and invitation tokens stay in the private organizer workspace.

## Planning and event lifecycle

1. **Draft.** The organizer enters the initial brief through conversation or the form. Research can start with a meaningful location, even when other details are still undecided. The current saved brief is authoritative, and the planner asks about missing information.
2. **Research.** The planner validates the request's scope, prepares location-aware search terms, retrieves web search results, fetches leading pages when available, and asks Workers AI to produce structured candidates. Venue names and factual claims are checked against the numbered evidence. Pricing is marked as published, estimated, or requiring direct confirmation. An unsuccessful search returns source links and refinement suggestions when available.
3. **Publish.** The organizer selects a single activity or multiple options for a poll, adds guests or uses a share link, and sets an expected response count and RSVP deadline. Invitation emails are queued for named recipients with email addresses.
4. **Collect responses.** Guests verify their email, join using a valid link, RSVP, and optionally vote for every acceptable activity. Organizer updates reflect guest joins, responses, and votes. Scheduled reminders are eligible at 72 and 24 hours before the deadline for outstanding responses, subject to the event's reminder settings and publication timing.
5. **Close and finalize.** Responses close when the expected guests have joined and responded (and attending guests have voted when polling is enabled), at the RSVP deadline, or when the organizer closes responses. A single-activity event finalizes automatically. A poll moves to the decision stage until the organizer confirms the final activity.
6. **Share updates.** Guests can read the event details and post on the message board. Organizers can update published scheduling information and track reservation completion.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Collecting: Publish invitations
    Collecting --> Finalized: Single activity / responses closed
    Collecting --> Decision: Poll / responses closed
    Decision --> Finalized: Organizer confirms activity
    Draft --> Cancelled: Cancel
    Collecting --> Cancelled: Cancel
    Decision --> Cancelled: Cancel
    Finalized --> Cancelled: Cancel
```

### AI behavior and reliability

- The AI pipeline uses Workers AI models `@cf/openai/gpt-oss-20b` for scope classification and `@cf/openai/gpt-oss-120b` for structured intake, research synthesis, and open-ended planning guidance. Model requests use the configured AI Gateway.
- Explicit off-topic requests and attempts to override the planner's instructions are redirected. Contextual classification checks ambiguous and mixed-purpose requests. Planner requests stop when scope classification is unavailable.
- Model-proposed brief updates require supporting evidence from the latest organizer message. Deterministic application logic reconciles those proposals with the current brief and acknowledges recorded changes. Independent manual edits can merge; conflicting concurrent edits require review.
- Search queries are filtered to event discovery terms and the supplied location. Evidence validation independently checks candidates, venue website links, prices, and available contact or reservation details. Web text is treated as untrusted evidence.
- Chat and research operations use request IDs to prevent repeated successful requests from duplicating work. Failed chat attempts can be retried against the stored request. Event state and published response counts come from the stored document.
- Application AI quotas reserve 2 usage units per chat and 6 per research operation, with limits of 60 units per user per UTC day, 150 application units per UTC day, and 1,500 application units per UTC month. Each event also has limits of 60 completed chat turns and 8 research operations. These are application guardrails; actual Cloudflare charges depend on platform usage and plan settings.

### Authentication and privacy

Production email verification is protected by Turnstile and rate limits. Verification codes expire after 10 minutes, with one-time redemption and a capped number of attempts. Session cookies are HttpOnly, SameSite=Lax, and Secure in production; D1 stores session token digests and HMAC-protected verification codes. Mutation requests undergo origin checks. Individual invitation links are bound to their intended email address when one was supplied.

AI processing receives relevant event brief and conversation data. The web search stage uses filtered discovery phrases and the supplied location. Guest access uses a separate, role-filtered view. Transactional emails are generated by the application, persisted in the event outbox, and retried by scheduled callbacks when delivery fails.

## Testing

Run the type check and isolated unit/production-path tests with the following commands.

```sh
npm run check
node --experimental-strip-types --test tests/planning-logic.test.ts tests/scope-policy.test.ts tests/planner-production.test.ts
```

With the local development server running in a separate terminal, run the complete suite.

```sh
npm test
```

| Test file                    | Coverage                                                                                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `planning-logic.test.ts`     | Brief completeness, intake logic, search queries, source matching, and pricing.                                                                                        |
| `scope-policy.test.ts`       | Off-topic and override requests, contextual planning inputs, and web search constraints.                                                                               |
| `planner-production.test.ts` | Production code paths with mocked AI and web search, in-memory SQLite, evidence validation, quotas, retries, concurrent editing, deadline handling, and guest privacy. |
| `event-flow.test.ts`         | Local HTTP integration through sign-in, authorization, invitation links, polling, reminders, RSVP closure, notifications, published edits, and the message board.      |

Tests use synthetic accounts and event fixtures, reserved example domains, and locally generated verification codes. The integration tests require the local preview and default to `http://127.0.0.1:5173`. `GATHERLY_TEST_URL` may point to another local development server. Production model responses and real email delivery require separate approved live testing.

## Cloudflare production setup

The private-test MVP targets Workers Free. The following resources must be configured in the intended Cloudflare account before deployment.

| Resource or setting       | Required configuration                                                                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker                    | `gatherly`, with static assets and the SQLite-backed `EventAgent` Durable Object export.                                                                          |
| D1                        | A `gatherly-db` database with both migrations in `migrations/` applied.                                                                                           |
| Workers AI and AI Gateway | Workers AI binding and an AI Gateway named `gatherly`, configured for the intended billing and Web Search access.                                                 |
| Email Sending             | A verified sending domain and sender address. Private testing on Workers Free uses Cloudflare-verified destination addresses.                                     |
| Turnstile                 | Managed widget for the deployed public hostname.                                                                                                                  |
| Worker secrets            | `AUTH_SECRET` for HMAC-protected authentication challenges and `TURNSTILE_SECRET` for server-side verification. Supply secret values directly through Cloudflare. |

### Deployment configuration

Copy the committed template to a Git-ignored local file and supply the deployment's values.

```sh
cp .env.example .env.production.local
```

| Environment variable          | Value                                                                                    |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| `GATHERLY_D1_ID`              | Existing production D1 database UUID.                                                    |
| `GATHERLY_PUBLIC_URL`         | HTTPS origin of the Worker, used for invitation links and Turnstile hostname validation. |
| `GATHERLY_EMAIL_FROM`         | Verified sender address for transactional email.                                         |
| `GATHERLY_TURNSTILE_SITE_KEY` | Public site key for the production Turnstile widget.                                     |

The production config loads `.env.production.local` when present. The same variables can be provided through the build environment. Local development uses a separate emulator database ID. Keep account-specific configuration in ignored files and API tokens and secret values in secure credential or secret storage.

Create a production build for review with the configured environment.

```sh
npm run build
```

This compiles the application and Worker assets locally. The Cloudflare configuration lives in `cloudflare.config.ts`. Provisioning, applying remote migrations, altering resource settings or secrets, uploading versions, and deploying require the owner's explicit approval.

After the required resources are in place and the owner approves deployment, use the project's pinned CLI to upload the reviewed build.

```sh
npm exec -- cf deploy --mode production --prebuilt --no-provision
```

Consult the [Cloudflare CLI documentation](https://developers.cloudflare.com/cf/) for resource management and deployment commands.

## MVP limitations

- Live venue research can find relevant sources while returning an empty evaluated shortlist. Dietary requirements can also bias initial searches toward restaurants. These are known research limitations for the private beta.
- The dashboard's summary-card RSVP denominator can differ from the organizer's configured expected response count. The event's Guests and Updates views reflect recorded responses and completion.
- Venue availability and rates require direct confirmation. Reservations, payments, and any vendor contact are managed by the organizer.
- Email delivery during private testing is limited to verified recipients. A public beta requires reviewing the email plan, quotas, billing and operational readiness before expanding access.

For platform details, see the [Cloudflare Workers documentation](https://developers.cloudflare.com/workers/) and [Agents SDK documentation](https://developers.cloudflare.com/agents/).
