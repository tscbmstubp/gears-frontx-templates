---
status: proposed
version: 1
date: 2026-11-14
decision-makers: FrontX templates maintainers
description: "Decision record for how the templates in this repository take part in FrontX telemetry: telemetry is a template of its own that a project adds with the CLI, the shell template carries none, and microfrontends report through the shell's telemetry and stay silent in a shell without it."
---

# ADR-0001: How the templates take part in FrontX telemetry

**ID**: `cpt-templates-adr-telemetry-in-templates`

<!-- toc -->

- [Context and Problem Statement](#context-and-problem-statement)
- [Decision Drivers](#decision-drivers)
- [Considered Options](#considered-options)
- [Decision Outcome](#decision-outcome)
  - [Consequences](#consequences)
  - [Confirmation](#confirmation)
- [Pros and Cons of the Options](#pros-and-cons-of-the-options)
  - [Telemetry is a template of its own](#telemetry-is-a-template-of-its-own)
  - [The shell template carries telemetry](#the-shell-template-carries-telemetry)
  - [Every template sets up its own telemetry](#every-template-sets-up-its-own-telemetry)
  - [Templates carry no telemetry](#templates-carry-no-telemetry)
- [More Information](#more-information)
- [Traceability](#traceability)

<!-- /toc -->

## Context and Problem Statement

The FrontX telemetry package is being extended with connectors an application supplies, declared events, flow events for forms and multi-step flows, a consent gate and reporting from microfrontends ([gears-frontx#764](https://github.com/constructorfabric/gears-frontx/pull/764)). The package stays standalone: it imports no UI framework and no other FrontX package, and it knows no analytics backend. The decision record in that pull request therefore leaves to the templates the wiring of telemetry into a shell, the UI-framework bindings such as an error boundary and a form binding, the lint rules shipped to projects, and the report of flows and dialogs that are not instrumented.

No template in this repository uses telemetry today. A project is assembled from several templates that are authored and released independently, and the FrontX CLI adds a template to an existing repository without knowing what the template produces. How does a project get telemetry, and which template carries which part, so that the assembled application has one telemetry setup and not one per template?

## Decision Drivers

* Connectors, consent and user identity must live in one place in the application.
* The shell of a project that does not want telemetry must carry none of it.
* Getting telemetry must be one step a developer or an agent can take on an existing project, with no change to the CLI.
* A microfrontend is built separately and cannot know whether the shell it runs in has telemetry.
* No template may name an analytics backend; the project chooses one and supplies the connector.
* Two templates cannot own the same file.

## Considered Options

* Telemetry is a template of its own
* The shell template carries telemetry
* Every template sets up its own telemetry
* Templates carry no telemetry

## Decision Outcome

Chosen option: **Telemetry is a template of its own**, because it is the only option where the shell of a project without telemetry carries none of it, a project with telemetry has one connector, one consent state and one set of event names, and installing it is the CLI's existing operation of adding a template.

What each template carries:

| Template | What it carries |
|---|---|
| `template-telemetry` (new) | Added to an existing project with the CLI. It installs a workspace package with the telemetry client setup, the one place where the project supplies its connector and connects its consent choice, and the React bindings. The setup creates the client with the telemetry package's shipped collector delivery switched off, so a project whose connector place is empty sends nothing. The setup also switches off the telemetry package's automatic capture of page interaction, which records the text of a clicked link, button or label and a link's address with no instrumentation, so a project with a connector sends only what its code declares. A project that wants automatic capture turns it on in the setup, and its records then go through the connector as well. The setup also keeps the shell's one shared telemetry value current (see `template-shell` below): the setup sets the value from the telemetry client's report-context callback, which the client calls when it starts and whenever its generation or page reference changes. The setup sets the value to none when the client takes no reports, and again after the client is destroyed. The setup also tells the telemetry client what a page is, through the client's page key option: the shell's path together with the screen the screen domain shows. The shell's router keeps the screen in the query string and the telemetry client counts a page by the path alone, so without the page key a switch of screens would record no page view. The bindings are: a flow binding, and an error boundary that reports a render error by kind only, with no message and no stack trace. It also installs the lint rules below, as a package under `src-app/verify_packages/`, where the shell already takes a package as a workspace and loads its lint fragment, and an AI bundle with the instructions for the shell side: supplying a connector, connecting consent, what an agent instruments and when: every flow (a form included), every dialog and every primary or destructive action under a stable identity, in the same change that adds or alters it, with lists and tabs optional, no user-typed content, no user identifier in event data, and no analytics backend named outside the connector, and how to do that in shell code. It ships no connector and owns only its own subtree. |
| `template-shell` | No telemetry code. Its base domains declare one shared value for telemetry: the shell's report context, or none. The report context is what the shell's telemetry client tells a microfrontend's reporter when the reporter makes a record: the client's current generation, and the reference of the current page view or none. The shell sets the value to none where it registers its base domains, so the value is none in a project without telemetry, and a microfrontend there gets an answer, drops what it holds and stays silent. It keeps one place where an added template's setup is started with the application (see More Information). |
| `template-mfe` | Microfrontend packages that report flow, dialog, key-action and error events, and the events they declare, to the shell's telemetry. A package reports through the standalone telemetry package and builds in a project that never added `template-telemetry`. A package declares one event namespace. A package's wiring reads the shell's one shared telemetry value and gives the package's reporter two things from that value: whether the shell accepts reports, which is whether the value is a report context, and the report context the reporter stamps on each record when the reporter makes the record. A package reads the value and does not declare the value as a property the package requires of its domain. It holds no connector and no backend client, and it cannot identify the user or change consent. In a shell without telemetry it sends nothing and prints nothing. The template's AI bundle, which every project with `template-mfe` already has, carries the instructions for a microfrontend package: what an agent instruments and when: every flow (a form included), every dialog and every primary or destructive action under a stable identity, in the same change that adds or alters it, with lists and tabs optional, no user-typed content, no user identifier in event data, and no analytics backend named outside the connector, and how to do that with React. They are present in a project that never added `template-telemetry`. |

The three states of the telemetry package map to the project as follows:

| State | Project |
|---|---|
| No telemetry | `template-telemetry` is not applied |
| Telemetry without a connector | `template-telemetry` is applied and the connector place is empty. The telemetry client takes no reports there in a production build, so the shared value is none; in a development build the client takes reports for inspection, and the shared value is a report context |
| Telemetry with a connector | The developer has written a connector into that place |

Lint rules the telemetry template ships to the project:

* The first segment of the name of an event a microfrontend declares is the namespace that microfrontend declared. Events the telemetry package defines, such as flow events, are exempt: they carry the same names in every microfrontend and in the shell.
* An event name is not built at runtime.
* No analytics backend client is imported outside the connector's module.

Feature flags and experiments are outside this template's scope. Telemetry only sends data out, and a flag is read from the backend. A project whose backend client also serves flags reads them through what the connector's module exports, which the third rule allows. How flag values reach a microfrontend package is the shell's to decide and is not decided here.

A feature template that is not a microfrontend gets no telemetry requirement from this record.

### Consequences

* Good, because a project without the telemetry template has no telemetry code in its shell, and the shell template does not grow. What remains is the small reporting part in each instrumented microfrontend package, which stays silent.
* Good, because installing telemetry is one existing CLI operation, and upgrading it is the CLI's per-template upgrade.
* Good, because the React bindings and the lint rules have one home, released on their own cadence.
* Good, because a microfrontend package works unchanged in a shell with telemetry and in a shell without it.
* Good, because no template names an analytics backend, so a project is free to choose one.
* Bad, because the shell template owns its application subtree exclusively, so the telemetry template cannot write the line that starts it; how the shell picks it up is not settled (see More Information).
* Bad, because a microfrontend package must build without the telemetry template, so it cannot import the React flow binding from the package that template installs; where the binding lives for microfrontend packages is not settled (see More Information).
* Bad, because a shared value is set by the shell and read later by the microfrontend, so a microfrontend can stamp a record with a report context that is one change behind the shell's. The shell drops a record stamped with an older generation, so such a record is lost and never passes under another user; a record stamped with an older page reference is credited to the page before.
* Bad, because the runtime admits a microfrontend into a domain only when the domain provides every shared property the microfrontend requires (FrontX ADR-0010). A package that required the shared telemetry value could mount only in a domain that declares it, so a package does not require it. In a domain that does not declare the value, such as a product's own domain, a package reads no value and stays silent, in a shell with telemetry as well.
* Bad, because the runtime refuses a domain whose shared property has no registered schema, so every place that registers a base domain registers the telemetry property's schema first: the shell, the shell's own tests, and a product that registers these domains itself. For such a product the added property is a breaking change of `template-shell`.
* Bad, because `template-shell` makes a screen package by copying `template-mfe`'s blank package, and a copy would carry the blank package's event namespace and entry identity. The shell's telemetry client refuses a second entry identity under one namespace, so the scaffold has to substitute the namespace, the event names and the entry identity as the scaffold substitutes the package's other names.
* Bad, because the reporter is one more shared unit a microfrontend package loads, about 1.5 kB compressed, and `template-mfe`'s size gate allows a shared package it has not seen before no bytes, so the gate needs an entry for the telemetry package.
* Bad, because the runtime checks each value against the property's schema and keeps the earlier value when the check fails. A schema that differs from the report context the telemetry client gives would leave the shared value at an old generation, and the shell would drop every later record of every microfrontend, with nothing printed in a production build.
* Bad, because which microfrontend sent a record is declared by that microfrontend and is not verified: the runtime gives a handler no authenticated sender identity, so the shell cannot check it.
* Bad, because what an agent instruments is stated in two AI bundles, `template-telemetry`'s and `template-mfe`'s, and the two must be kept in step.
* Bad, because the CLI has no operation that removes a template, so a project that applied the telemetry template and no longer wants it removes it by hand.

### Confirmation

* A project built from `template-shell` alone contains no telemetry code.
* A project built from `template-shell` and `template-mfe`, without `template-telemetry`, builds, and its shell bundle contains no telemetry capture code.
* The same project after `template-telemetry` is added, with the connector place empty, makes zero telemetry requests.
* The same project with a connector written and nothing instrumented passes the connector no record of a click, a change or a submit on the page.
* A microfrontend package from `template-mfe`, instrumented, makes zero requests and writes nothing to the console in a shell without telemetry.
* A flow in a microfrontend package and a flow in the shell produce events with the same names.
* A switch of screens in the shell records one page view, a change of another query parameter records none, and a record a microfrontend package makes after the switch carries the reference of that page view.
* A record a microfrontend package makes before the shell's user is signed out, and hands over after, reaches no connector.
* The base domains of `template-shell` declare exactly one shared value for telemetry.
* A microfrontend package from `template-mfe`, instrumented, mounts in a domain that does not declare the shared value and makes zero requests there.
* After the shell's telemetry client is destroyed, a microfrontend package sends nothing.
* Two screen packages made by the scaffold declare two namespaces, and records of both reach the connector.
* A search of this repository finds no analytics backend named in any template.

## Pros and Cons of the Options

### Telemetry is a template of its own

* Good, because it follows `template-design-guardrails`, which already adds a workspace package and an AI bundle to an existing project and owns no application code.
* Good, because consent and identity are set once and hold for every microfrontend.
* Bad, because it needs a pick-up point in the shell, which is one more thing two templates release in step with.

### The shell template carries telemetry

* Good, because the wiring sits in the subtree the shell already owns, with no pick-up point to agree on.
* Bad, because every project carries telemetry code whether it wants telemetry or not, or the shell template grows a switch for it.
* Bad, because the React bindings and the lint rules would be released with the shell, and a microfrontend package using them would depend on the shell's territory.

### Every template sets up its own telemetry

* Good, because a template needs nothing from the shell.
* Bad, because each microfrontend would hold a connector or a backend client, and consent would have to be given to each.
* Bad, because event names and user identity would differ from one part of the application to another.

### Templates carry no telemetry

* Good, because the templates stay smaller.
* Bad, because every project would wire telemetry by hand and differently, and an agent assembling a project would have no pattern to follow.
* Bad, because flows written into microfrontend packages would have no agreed way to report.

## More Information

* This record is proposed and nothing is implemented from it yet. The requirements it builds on are merged ([gears-frontx#764](https://github.com/constructorfabric/gears-frontx/pull/764)). It builds on the telemetry package's design of connectors and microfrontend reporting ([DESIGN](https://github.com/constructorfabric/gears-frontx/blob/main/packages/telemetry/architecture/DESIGN.md)), which defines the report context and requires the wiring to give each reporter a function that returns it.
* Open: how the shell starts an added template's telemetry setup. `template-shell` owns `src-app/app/` exclusively. Either the shell exposes a place an added template registers with, or the telemetry template's instructions tell the developer or the agent which line to add to the shell, which is how `template-design-guardrails` handles its theme id stamp. The pick-up is more than a start-up line, and it has two parts. The first is the shared value. A microfrontend can learn whether its shell has telemetry, and read the shell's report context, only from a property shared by the domain it is mounted in. The base domains are declared in `template-shell/src/gts/instances/domains/` with fixed shared properties, and `template-telemetry` cannot edit them, so the base domains carry that one value whether or not telemetry is present, and the value is none until a telemetry setup sets it. The second is the transport, and it needs no change to the base domains. The runtime routes an action by its target and type and does not check which domain the sender is mounted in. So `template-telemetry` registers a receiving domain of its own, lists the telemetry action there and registers the handler, and every microfrontend package targets that domain. The runtime refuses a domain that has no mount strategy, so the receiving domain also declares a strategy and the mount action with a handler, although nothing is meant to mount there. This was tried against the shipped runtime: a microfrontend mounted in one domain sent its report to a second domain that holds no extensions, and the record reached the shell's connector ([test](https://github.com/tscbmstubp/gears-frontx/blob/fb7fcc89/scripts/telemetry-mfe-forwarding.test.ts)). It has two limits. The runtime cannot close a domain to extensions, so that nothing mounts in the receiving domain is a convention. And microfrontend packages are built on their own and import nothing from the telemetry template, so the identifiers of the shared property, the report action and the receiving domain are fixed constants of this decision, and each microfrontend package carries its own copy of them. A receiver in the runtime that is not a place where UI mounts would be the cleaner model and can replace the receiving domain later; the telemetry package never names a target, so the switch stays inside the wiring.
* The shared value is one and not two. A reporter needs two answers from the shell: whether the shell accepts reports, and the report context for each record. A shell that accepts reports always has a report context, and a shell that accepts none has no use for one, so one value that is a report context or none gives both answers, and the base domains declare one property. Two shared values, a true-or-false signal beside the report context, would give the same answers with a second property in the base domains and a moment in which the two disagree. A function published on the page's global object under a registry symbol, which the microfrontend wiring calls, would always return the current report context and would need no property at all; that function was not chosen because calling it passes around the runtime's contracts between a shell and a microfrontend, and a microfrontend mounted outside the shell's page could not reach it.
* The setup learns of a change of the report context from the telemetry client. The client's `onReportContextChange` option, which [gears-frontx#925](https://github.com/constructorfabric/gears-frontx/pull/925) adds, is called with the report context when the client starts and at every change of the generation or the page reference, including a denial or a sign-out of another tab that the client applies with no call from the application. The setup writes each value it is given to the shared property and reads nothing else.
* The arrangement was tried against the shipped runtime and type system ([test](https://github.com/tscbmstubp/gears-frontx/blob/fa8243d4/scripts/telemetry-mfe-forwarding.test.ts)): one shared property that only the callback writes, read by a microfrontend's reporter through the microfrontend's bridge alone. A record reached the shell's connector with the generation the property held, the property held the next generation when the reset call returned, and a record stamped before a reset and handed over after it reached no connector. The trial fixes what the wiring has to do:
  * The value for none is `null`. The property's schema allows a report context or `null` and nothing else.
  * The order in the shell is: register the property's schema, register the domains, start the telemetry client. The runtime sets a value only on domains registered by then and the client does not give the same value twice, so a domain registered later holds no value until the next change. The runtime tells nobody that a domain was registered, so the setup cannot set the value again for such a domain. The shell registers two of its four base domains, the screen domain and the popup domain, both before the setup starts; a domain a product registers later reads no value until the report context next changes.
  * A telemetry client that takes no reports still has a report context, and a destroyed client's last value stays in the property. The setup sets `null` in both cases, as the table above says.
  * The runtime delivers a new value to a mounted microfrontend before the call that sets it returns, and tells nothing again on a later subscription or mount. A package's wiring therefore reads the current value when it creates the reporter, and passes an accepts-reports answer on to the reporter only when the answer differs from the last one, because the reporter hands over what it holds at each yes.
  * A microfrontend that mounts before the first value is set reads no value, and the reporter drops a record it cannot stamp. The shell drops a record made before its client started in any case, so nothing more is lost.
  * A microfrontend in a domain that declares the property reads the value whether or not the microfrontend's entry lists the property, and every microfrontend in such a domain reads it. The value holds a generation number and the identifier of a page view record, and neither identifies a user.
* The arrangement was also built into the templates as a prototype, in a production build in a browser ([branch](https://github.com/tscbmstubp/gears-frontx-templates/tree/ffe0a6c3)): the base domains with the shared property, a telemetry setup as an added template, and the blank microfrontend package reporting through its bridge. A shell without the setup built with no telemetry capture code in its bundle; a microfrontend package there sent nothing and printed nothing; with the setup, the package's declared event and a key-action event reached the connector with the package's namespace, a record made before a reset did not, and records pending at unmount did. The prototype adds these points:
  * How the shell starts the setup. The shell's bootstrap ran every setup found by a build-time search of the workspace packages for one agreed entry file, and the search finds nothing in a project without the telemetry template. The setup has to start inside the shell's microfrontend bootstrap, after the base domains are registered and the shared value is set to none, and before extensions are registered: a setup started earlier loses its first value. Telemetry therefore starts when the shell's screen container mounts, and a shell event made before that reaches no connector.
  * One entry identity for one namespace. The telemetry client keeps one entry identity for each namespace, so a package with several entries reports under one identity for all of them.
  * The flush at unmount. A package built with React hands over what its reporter holds after the React root has unmounted, inside the package's unmount, so that a record made while the root unmounts is handed over too.
  * The version pin. A microfrontend package pins the telemetry package at an exact version as it pins every ecosystem package, and that version has to be on the registry before the pin is merged.
* Open: where the workspace package with the client setup and the bindings goes. `template-shell` owns `package.json` and `eslint.config.js`; its workspaces are `packages/*`, `src-app/mfe_packages/*` and `src-app/verify_packages/*`, and its lint config loads fragments only from `src-app/verify_packages/*/eslint.config.mjs`. The lint rules fit that last convention. The client setup and the bindings are application code and not verification, and anywhere outside those three places the package is not a workspace and no lint fragment of its own is loaded, although the shell's `eslint .` still lints its files under the base configuration. In the prototype the setup package sat under `src-app/verify_packages/`, where install, lint, type-check and tests all worked with no change to the shell; a place of its own for setup packages needs a change to the shell's workspaces, its lint discovery and its type-check script. The prototype's setup took the domain classes from `@gears-frontx/react`, which the family's requirement on cross-member imports does not allow an added template; the setup package of the real template takes them from the microfrontend runtime package.
* Open: where the React flow binding lives for `template-mfe`'s packages. They must build without `template-telemetry`, so they cannot import a binding that only that template installs. Those packages already depend on `@gears-frontx/react`, published from `template-shell`'s territory, which the workspace template family's PRD records as a known conflict. The flow binding meets the same question. The family's requirement [No cross-member build-time import](../workspace-templates/PRD.md) leaves two places for the binding these packages use: a framework-level React binding library in gears-frontx beside the standalone telemetry package, or code `template-mfe` carries itself.
* Open: the report of flows and dialogs that are not instrumented. It belongs with the telemetry template's lint rules and is a later phase.
* `template-dashboard`'s PRD states that monitoring and telemetry are not applicable at template level and belong to the host and the product. That stays true: the dashboard template sets up no telemetry of its own.
* What an AI agent must instrument is this repository's to state, and not the AI Tooling Framework's: the base AI kit carries no solution-specific content, and a solution's AI content lives in its template's AI bundle. The rules and the React-specific instructions therefore arrive together: for shell code in `template-telemetry`'s bundle, for microfrontend packages in `template-mfe`'s. Each bundle states the rules in full, so either is complete in a project that has only one of them. What the latter says about flows waits on where the flow binding lives, above. For a microfrontend package the condition is the package, not the project: an agent instruments what it adds to a package that declares an event namespace, whether or not the project added `template-telemetry`. Outside such a package and outside a project with `template-telemetry`, nothing in a bundle leads an agent to add telemetry.

## Traceability

`template-telemetry` does not exist yet, and neither `template-shell` nor `template-mfe` has a PRD or a DESIGN, so this decision traces to no requirement in this repository. When those documents are written they take it as an input.
