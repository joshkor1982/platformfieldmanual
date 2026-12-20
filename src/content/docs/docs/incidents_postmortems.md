---
title: "Incidents, Root Cause Analysis and Postmortems Field Manual"
description: "Run an incident with clear roles and steady updates, keep a timeline, find contributing factors without blame, write a postmortem, and turn its action items into fixes that stop the failure from coming back."
sidebar:
  label: "Incidents and Postmortems"
  order: 104
---

Download the [Incidents and Postmortems PDF](/field-manuals/incidents_postmortems.pdf) for offline use, the [EPUB](/field-manuals/epub/incidents_postmortems.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#incidents-root-cause-analysis-and-postmortems-field-manual).

:::tip[An incident is happening now: do these five things]
1. **Declare it.** Say "this is an incident" in the team channel and give it a severity. If you are unsure of the severity, pick the higher one. See [Declare Early, Downgrade Later](#declare-early-downgrade-later).
2. **Name one incident commander.** One person leads and makes the decisions. That person does not also type the fixes. See [Name the Roles](#name-the-roles).
3. **Open one channel and one timeline document.** Every message about the incident goes in the channel. Every event, with its time in UTC, goes in the timeline. See [Keep a Timeline as It Happens](#keep-a-timeline-as-it-happens).
4. **Stabilize before you diagnose.** Roll back the last change, fail over, or turn off the new feature first. Find the cause after users are safe. See [Mitigate First, Fix Later](#mitigate-first-fix-later).
5. **Send the first status update.** Say what is affected, what you are doing, and when the next update comes. See [Send Status Updates on a Fixed Rhythm](#send-status-updates-on-a-fixed-rhythm).

For the technical diagnosis, open [the Platform Triage manual](/docs/platform_triage/) beside this one.
:::

## About This Manual

This manual covers the human side of a failure: how a team declares and runs an incident, keeps a timeline, finds the conditions that caused it, writes a postmortem, and makes sure the follow-up work gets done. It also covers blameless culture, the postmortem review meeting, and what incident numbers can and cannot tell you. It leaves the technical diagnosis to [the Platform Triage manual](/docs/platform_triage/), alert design to [the Observability manual](/docs/observability/), and rollback mechanics to [the Golden Path to Production manual](/docs/golden_path/#stage-10-roll-back) and [the Kubernetes manual](/docs/kubernetes/#roll-out-and-roll-back-a-change). It is for on-call engineers, team leads, and anyone asked to write or review a postmortem. If an incident is happening now, use the box above and then [Run an Incident](#run-an-incident). If you must write a postmortem today, go to [Write the Postmortem](#write-the-postmortem). If the same failure keeps coming back, start at [Failure Modes and Fixes](#failure-modes-and-fixes).

This manual describes a practice, not a piece of software, so there is no software version to pin. The roles, severity guidance and postmortem practices were checked against their published sources on 2026-12-13: the Google SRE book and workbook, the PagerDuty Incident Response and Howie guides, and the safety research listed in [Sources](#sources). The issue form in [Deploy the Incident Kit in a Repository](#deploy-the-incident-kit-in-a-repository) follows the GitHub issue forms syntax and was checked with check-jsonschema 0.40.0. Every example incident, system and name in this manual is invented.

## Common Failures Without an Incident Process

Teams without a practiced incident process fail in the same ways. Ten people join a call and nobody leads, so three of them change the system at once. Customers report the outage on social media before anyone inside sends an update. The service recovers, but nobody can say what fixed it. A week later, the review asks "who did this?", the engineer involved stops talking, and the report ends with "human error, retrain staff." The action items sit in a backlog until the same failure happens again. A practiced process replaces each of these with a habit: one leader, one channel, steady updates, a written timeline, a search for conditions instead of culprits, and tracked fixes.

## Incident and Postmortem Terminology

An **incident** is an unplanned event that hurts users or puts them at risk, and that needs a coordinated response. A failed deploy that is rolled back in two minutes by the person who made it is usually not an incident. A database that will stop accepting writes in a few hours is one, even if no user has noticed yet.

**Incident response** is the work of limiting the harm: coordinating people, communicating, and restoring service. A **postmortem** is the written review after the incident: what happened, what it cost, why it happened, and what will change. Other names for the same document are post-incident review, incident review, and learning review. **Root cause analysis (RCA)** is the part of the review that explains why the incident happened. As you will see in [Find Causes Honestly](#find-causes-honestly), the explanation is almost never one cause.

Here is a small example. At 14:02 UTC an alert reports that 30 percent of checkout requests fail. The on-call engineer declares an incident, becomes incident commander, and asks a second engineer to roll back the release that went out at 13:55. Errors stop at 14:11. The next day the team writes a postmortem. It finds that the release changed a connection timeout, that the test environment had no load to expose it, and that the canary step (the stage that sends a small share of traffic to a new version first) was skipped for configuration-only changes. The team files three action items, each with an owner and a date.

Every incident passes through the same stages:

| Stage | What Happens | Where This Manual Covers It |
| --- | --- | --- |
| Detect | An alert, a user report, or a person notices a problem | [The Observability manual](/docs/observability/#design-alerts-people-can-act-on) |
| Declare | Someone says "this is an incident" and sets a severity | [Declare Early, Downgrade Later](#declare-early-downgrade-later) |
| Respond | Roles, a channel, a timeline, and status updates | [Run an Incident](#run-an-incident) |
| Mitigate | Users stop being hurt, even if the cause is unknown | [Mitigate First, Fix Later](#mitigate-first-fix-later) |
| Resolve | The incident is closed and the system is stable | [Close the Incident](#close-the-incident) |
| Review | The team writes and discusses the postmortem | [Write the Postmortem](#write-the-postmortem) |
| Follow up | Action items are done and checked | [Make Action Items Get Done](#make-action-items-get-done) |

The figure shows the same stages as one path, with the timeline running beside the response and feeding the postmortem.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/incidents_postmortems-light.svg" alt="The path of one incident. 1: an alert or a user report is detected and someone declares an incident, naming one incident commander and a severity. 2: the response mitigates first, stopping the harm before the cause is known. 3: the incident is closed once the system is stable and the final update is out. 4: the team writes a blameless postmortem. 5: the postmortem produces action items, each with one owner, a due date and proof that it works. From detection on, the scribe records every event in a UTC timeline, and that timeline is the main input to the postmortem." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/incidents_postmortems-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Mitigation comes before the cause is known, and the work is not over at close: the postmortem reads the timeline and ends in action items that someone owns and proves.</figcaption>
</figure>

A few terms appear throughout:

| Term | Meaning |
| --- | --- |
| Severity | A level, such as SEV-1 to SEV-4, that says how serious an incident is and how large a response it gets |
| Incident commander (IC) | The one person who leads the response and makes the decisions |
| Mitigation | An action that stops or limits the harm, such as a rollback, without necessarily fixing the cause |
| Fix | A change that removes a cause, so the failure cannot happen the same way again |
| Contributing factor | One of the conditions that together made the incident possible |
| Action item | A tracked follow-up task from a postmortem, with one owner and a due date |
| Blameless | A review that looks for the conditions behind people's actions instead of someone to punish |
| UTC | Coordinated Universal Time, the one time zone every timeline uses |

## Run an Incident

The first stage after detection is a decision: is this an incident? This section covers that decision, then the roles, the updates, the first repair, handoffs, and how to close.

### Declare Early, Downgrade Later

Declaring an incident starts the process: a commander, a channel, a timeline and updates. Declaring costs a few minutes. Not declaring costs much more when a small problem grows and nobody is coordinating. The Google SRE workbook says to "declare incidents early and often."

Agree on a short test in advance. This one follows the Google SRE book. Declare an incident when any of these is true:

- The fix needs people from another team.
- Customers can see the effect.
- You have worked on it with full attention for an hour and it is still broken.

Add questions that fit your platform. For example: is data at risk, has a backup or a redundant copy stopped working, or does a security control appear to have failed?

Anyone on the team may declare an incident. Nobody needs permission. If it turns out to be small, lower the severity or close it, and write one line about why. A team that punishes false alarms teaches people to wait, and waiting is how a SEV-3 becomes a SEV-1.

### Set the Severity

Severity tells everyone how large a response to give: who is paged, how often updates go out, and whether customers are told. Define levels in terms people can check, such as the share of users affected, data at risk, or a broken recovery objective. Write the table before you need it.

This sample table is a starting point. Change the examples and the update intervals to fit your users:

| Level | Meaning | Examples | Response |
| --- | --- | --- | --- |
| SEV-1 | A core service is down or wrong for many users, data is being lost, or a security breach is in progress | Checkout fails for most users; a database is corrupted; credentials are leaked and in use | Page the incident commander and the owning team at once. Status updates every 30 minutes. Customer-facing status page updated. Postmortem required. |
| SEV-2 | Many users are degraded, a few are fully blocked, or a SEV-1 is likely within hours | One region is slow; backups or replication have stopped; a disk fills within a day | Page the incident commander and the owning team. Updates every 60 minutes. Customer update if users notice. Postmortem required. |
| SEV-3 | Minor or partial impact with a workaround | One internal tool is down; a batch job runs late but completes | The owning team handles it in working hours. Updates at start, at major changes, and at close. Postmortem if it teaches something. |
| SEV-4 | No user impact now; a near miss or reduced safety margin | One of three replicas failed and the other two carry the load | A ticket for the owning team. A short note in the next review. |

Two rules keep severity useful. First, when you are unsure between two levels, choose the higher one; the PagerDuty severity guide gives the same advice. You can lower it later, and nobody blames you for over-preparing. Second, do not argue about the level during the incident. Pick one, respond, and discuss the choice in the postmortem.

### Name the Roles

Roles exist so that every job has exactly one owner and nobody does two jobs badly. In a small incident one person can hold several roles. As the incident grows, the commander hands roles to other people. The Google SRE book and workbook and the PagerDuty guide use similar roles:

| Role | Job | Does Not |
| --- | --- | --- |
| Incident commander (IC) | Leads. Sets priorities, assigns work, approves every change to production, decides when to escalate and when to close. Holds any role not yet given to someone else. | Type commands, read logs or debug |
| Operations lead | Directs the people who change the system. Proposes each change to the IC, then makes it or assigns it. The only group that changes production during the incident. | Make changes that the IC has not heard about |
| Communications lead | Writes and sends status updates to the organization and to customers. Answers questions from outside the response so responders are not interrupted. | Guess at causes or promise fix times in updates |
| Scribe | Keeps the timeline: times, observations, decisions, changes, and who made them | Filter out events that seem unimportant |
| Subject matter experts | Engineers who know a part of the system. They investigate and report to the operations lead. | Change production without the operations lead |

Announce each assignment in the channel, for example "Engineer B is operations lead, Engineer C is scribe." A role nobody announced is a role nobody holds.

### The Commander Leads and Does Not Fix

The incident commander should not also fix the problem. The PagerDuty commander guide says it directly: "You should not be performing any actions or remediations, checking graphs, or investigating logs."

The reason is attention. Debugging takes all of a person's focus. A commander who is reading a stack trace stops noticing that the communications lead needs an answer, that two engineers are about to change the same service, or that the incident has lasted three hours and the team needs fresh people. [The Platform Triage manual](/docs/platform_triage/#several-people-changed-things-and-nobody-knows-what-fixed-it) shows what happens when nobody owns changes.

If you are the only person available, you hold every role. As soon as a second person joins, give them the hands-on work and keep command.

### Send Status Updates on a Fixed Rhythm

People who are not in the response want to know three things: is it fixed, does it affect me, and when will I hear more. A steady rhythm of updates answers them and stops the stream of direct messages to responders. Send an update at the interval your severity table sets, and always say when the next one comes. Send one early if the status changes. Keep each update short and factual.

Use this template for updates inside the organization:

```text
[SEV-2] <short description of what users see>
Update <n> at <HH:MM> UTC

Status:   investigating | identified | mitigating | monitoring | resolved
Impact:   <who is affected and how, with numbers if known>
Since:    <HH:MM> UTC
Now:      <what responders are doing>
Need:     <decisions or people the response needs, or "nothing">
Next update by <HH:MM> UTC, or sooner if the status changes.

Incident commander: <name>   Channel: <channel>   Timeline: <link>
```

Use this template for customers. It says what customers see and what they can do. It leaves out internal names, guesses about causes, and promised fix times:

```text
<Service>: <degraded performance | partial outage | major outage>

<HH:MM> UTC - We are investigating reports that <what customers see,
in their words>. <Who is affected, for example "customers in one
region" or "about 1 in 10 requests">.

<Workaround, if there is one.>

We will post the next update by <HH:MM> UTC.
```

Post the customer update on a status page that does not run on the platform that is failing. A status page hosted inside the broken system goes down with it.

### Mitigate First, Fix Later

**Mitigation** stops the harm. A **fix** removes the cause. During an incident, mitigation comes first, even when you do not yet understand the cause. Users care that the service works again; the investigation can continue once it does.

Most incidents follow a change, so the first mitigation to consider is undoing the most recent change:

- **Roll back the deploy.** With a GitOps workflow, revert the promotion commit; [Stage 10: Roll Back](/docs/golden_path/#stage-10-roll-back) in the Golden Path manual shows how and lists what a rollback does not undo. On a plain Kubernetes Deployment, [Roll Out and Roll Back a Change](/docs/kubernetes/#roll-out-and-roll-back-a-change) shows `kubectl rollout undo`.
- **Turn off the feature flag.** A feature flag is a setting that turns a feature on or off without a deploy. [The Software Teams manual](/docs/software_teams/#feature-flags-separate-deploy-from-release) covers them.
- **Fail over or shift traffic** to a healthy replica, zone or region.
- **Add capacity or shed load** if the system is overloaded.

Before any mitigation, check two things. First, does the rollback touch data? A database migration that the old version cannot read turns a rollback into a second outage. Second, will the action destroy evidence? Save the logs, the events and the exact error before a restart replaces them, as [Make One Repair and Verify Recovery](/docs/platform_triage/#make-one-repair-and-verify-recovery) describes.

Record every mitigation as a mitigation in the timeline. "Rolled back at 14:09; errors stopped at 14:11" is a mitigation. It is not a root cause. [Incident Reviews Keep Ending With "We Restarted It and It Came Back"](/docs/platform_engineering/#incident-reviews-keep-ending-with-we-restarted-it-and-it-came-back) in the Platform Engineering manual describes what happens when the two are confused.

### Hand Off a Long Incident

People make worse decisions when they are tired. Plan shifts before the incident is long, for example a handoff every four hours for the commander and the operations lead. The Google SRE book says the outgoing commander must transfer command explicitly and wait until the new commander confirms.

A handoff has four steps:

1. The outgoing commander writes a short handoff note in the timeline: current status, what has been tried, what is running now, open decisions, and who holds each role.
2. The two commanders talk through the note, by voice if possible.
3. The outgoing commander says in the channel: "At 18:00 UTC, command passes to Engineer D. Engineer D, please confirm." The new commander confirms.
4. The outgoing commander stays reachable for 30 minutes, then goes off duty.

### Close the Incident

Close an incident when users are no longer hurt and the system is stable, not when the first graph turns green. Use this checklist:

1. The original failing operation works for affected users, and you have watched long enough to cover any retry, cache refresh or token expiry.
2. Every temporary change is listed in the timeline, with an owner to remove or keep it.
3. The final status update has gone out, internally and to customers.
4. A postmortem owner and a due date are assigned.
5. The timeline document is frozen, and the channel is archived, not deleted.

If you closed too early and the failure returns, reopen the same incident instead of starting a new one. One incident with one timeline is easier to review.

## Keep a Timeline as It Happens

The timeline is the record of the incident: every observation, action, decision and change, each with its time in UTC. It is the main input to the postmortem. During the incident the scribe keeps it. If there is no scribe, the commander keeps it. The running note in [Write the Incident Note Before Context Disappears](/docs/platform_triage/#write-the-incident-note-before-context-disappears) is the same habit for one engineer.

### Write Each Entry the Same Way

Each entry answers four questions: when, what was seen or done, by whom, and with what result. Write the facts first. Mark interpretations as interpretations.

```text
03:20 UTC  ALERT  Disk on edge-db-3 WAL volume above 80 percent. Paged on-call.
03:27 UTC  DECIDE Declared SEV-2. On-call engineer is IC.
03:40 UTC  SEEN   pg_stat_archiver: failed_count rising; last archived WAL is from Day 0 09:10.
03:41 UTC  THINK  Hypothesis: archiving broken since the host rebuild on Day 0.
04:18 UTC  CHANGE Restored backup agent config on edge-db-3 (ops lead). Archiving resumed.
```

Rules for the timeline:

- **Use UTC everywhere.** Teams in two time zones and servers in a third produce three clocks. One zone removes the conversion errors.
- **Copy exact output.** Paste the error message, not a summary of it.
- **Record what was tried and failed.** A test that ruled something out saves the next responder an hour.
- **Record every change,** including restarts, scaling, configuration edits and feature flag changes, with the person who made it.
- **Record decisions and their reasons.** "Did not delete WAL files: they are the only copy of unarchived changes" explains a choice the postmortem will ask about.

### Hindsight Bias in Incident Memory

After a stressful night, people remember the order of events poorly. They also fill gaps with what makes sense now that they know the outcome. Richard Cook's "How Complex Systems Fail" calls this hindsight bias: knowing how it ended changes how people judge what responders should have seen. Within a day, "the alert fired and we found the problem" replaces "the alert fired, we looked at the wrong service for 40 minutes, and then a log line pointed us at the database." The second version is the one the postmortem needs. Write it down while it happens.

### Rebuild a Timeline After the Fact

Some incidents have no scribe. Rebuild the timeline from records that kept their own timestamps, and note where each entry came from:

| Source | What It Shows |
| --- | --- |
| Chat history in the incident channel | Who said what, and when the response started |
| Alert and paging history | When each alert fired, who was paged, and when they acknowledged |
| Deploy records, GitOps sync history and the environment repository's Git history | Candidate changes (commits), and when each one actually rolled out (sync and deploy events) |
| Audit logs (Kubernetes API audit logs, cloud provider audit logs, identity provider logs) | Who changed what, including manual changes nobody announced |
| Metrics and dashboards | When the symptom started and ended |
| System and application logs | Errors, restarts and recoveries |

For a GitOps environment repository, list the candidate configuration commits in the incident window. Add `UTC` to both times; without it, Git reads them in your local time zone. `TZ=UTC` with `--date=iso-strict-local` prints each commit date in UTC too; the plain `%ci` format keeps each commit's own time zone:

```console
$ TZ=UTC git log --since='<YYYY-MM-DD HH:MM> UTC' --until='<YYYY-MM-DD HH:MM> UTC' --date=iso-strict-local --format='%h %cd %an %s' -- envs/prod/
```

A commit time is not a deployment time. For each commit, find when it merged, when the GitOps controller synced it, and when the rollout finished, in the controller's sync history and the audit logs. Keep those four times separate in the timeline.

Rebuild the timeline soon. Kubernetes events expire after one hour by default, as [Keep Events in Their Time Window](/docs/platform_triage/#keep-events-in-their-time-window) explains, and chat and log retention may be short. Check that each source's clock was correct before you merge entries from several sources.

## Find Causes Honestly

With a timeline in hand, the review asks why the incident happened. This is the part most teams get wrong. The methods below help, and each has a failure mode you need to know.

### Contributing Factors Over a Single Root Cause

The phrase "root cause" suggests that one event caused the incident and that removing it prevents a repeat. In modern systems this is rarely true. Richard Cook's "How Complex Systems Fail" states it plainly: "Post-accident attribution to a 'root cause' is fundamentally wrong." An incident needs several conditions at the same time. Each one alone was harmless or was handled.

For example, a disk filled because a backup agent lost its configuration. That needed all of these: the configuration lived only on the host; a rebuild did not restore it; the pipeline's check after the rebuild did not test backups; no alert watched archiving; and the backup dashboard showed only weekly backups. Remove any one condition and the incident is smaller or does not happen.

So look for **contributing factors**: the set of conditions that together allowed the incident. Each one is a place where a fix can go. Many teams keep the word "RCA" for the review as a whole. That is fine, as long as the document lists several factors instead of one.

### Use the 5 Whys Without Stopping at a Person

The **5 Whys** is a method from the Toyota Production System: ask "why?" about the problem, then ask "why?" about the answer, and repeat until you reach something you can change. The number five is a rule of thumb, not a requirement. It is quick and needs no tools.

Here is the 5 Whys used badly on the disk example:

```text
Why did the WAL volume fill?        WAL was not archived.
Why was WAL not archived?           The backup agent had no configuration.
Why did it have no configuration?   The host rebuild did not restore it.
Why did the rebuild not restore it? The engineer skipped the step.
Why did the engineer skip the step? They were not careful.
```

It went wrong in two ways. First, it followed one line of reasoning, so it never asked why monitoring did not notice for three days. Second, it stopped at a person. "Not careful" suggests no fix except "be more careful," which changes nothing.

Use it well:

- **Branch.** When an answer has more than one reason, follow each one. Most incidents produce a tree, not a line.
- **Ask about detection and response too,** not only about the trigger. "Why did nobody know for three days?" is often the most useful question.
- **Never stop at a person.** When an answer names a person's action, ask what made that action reasonable. In the example: the runbook said "restore host-specific files" but listed no files, and five of the six nodes needed none.
- **Stop at conditions you can change in the system,** such as a missing check, a missing alert, or configuration kept outside version control.

John Allspaw's essay "The Infinite Hows" explains why "why" questions drift toward blame, and suggests asking "how" instead. The next sections build on that.

### Draw a Fishbone Diagram to Widen the Search

A **fishbone diagram**, also called an Ishikawa or cause-and-effect diagram, puts the problem at the head and groups possible causes along branches. Its purpose is to make the team look in several directions before it agrees on one. The classic categories are materials, methods, equipment, environment and people. For a platform, categories such as these work better:

```text
Effect: WAL volume reached 80 percent; no off-host backup for 67 hours

Change         - Routine OS patching rebuilt the host from the base image
Configuration  - Backup agent config placed by hand at first install
               - Config not in the configuration repository
Automation     - Post-rebuild check tested only "database accepts connections"
Detection      - No alert on archive failures
               - Backup dashboard showed the weekly full backup only
               - Edge node logs not shipped to the central log store
Knowledge      - Runbook step "restore host-specific files" listed no files
Environment    - Only this node was installed before configuration was templated
```

Fill each branch by asking the team, then check each item against the timeline. An item with no evidence stays on the diagram as a question, not as a finding.

### Draw a Fault Tree to Test What Had to Be True

A **fault tree** starts from the bad outcome at the top and works down. Each level asks what had to be true for the level above to happen. Two kinds of joins connect the levels. An **AND** gate means all the conditions below were needed. An **OR** gate means any one of them was enough. The method comes from safety engineering; NASA's Fault Tree Handbook is a standard reference.

The tree is useful in a review because AND gates show where one fix breaks the whole chain. OR gates show other ways the same outcome could happen next time, which a fix for this incident alone does not cover.

```text
Changes not recoverable from off the host for 67 hours
AND
+-- Archiving stopped
|   OR
|   +-- Backup agent configuration missing         <- happened
|   +-- Archive storage unreachable                <- could happen
|   +-- Archive credentials expired                <- could happen
+-- Nobody noticed within the recovery objective
    AND
    +-- No alert on archive failure or archive age <- happened
    +-- Dashboard showed weekly full backups only  <- happened
```

Read it this way. An alert on archive failures and archive backlog breaks the lower AND branch for every cause of a stopped archive, including the two that did not happen this time. Templating the configuration fixes only one OR branch. Both are worth doing, and the tree shows why the alert removes more risk.

### Ask How and What Made Sense, Not Who

People act on what they can see, what they know, and what they are trying to achieve at that moment. An action that looks wrong afterward usually made sense at the time. Safety researchers call this **local rationality**. Your job in the review is to find out what made the action sensible, because the same conditions will lead the next person to the same action.

Replace "who" and "why did you" questions with these:

- What did you see at that point? Which dashboard, alert or message?
- What did you expect to happen when you took that action?
- What else were you working on, or being asked about, at the time?
- What did the runbook, the tool or the error message tell you?
- How did you decide between the options you had?
- What would have helped you notice sooner?

Ask them in private interviews before the review meeting as well as in the meeting. People say more in a small conversation. The Howie guide, listed in [Sources](#sources), describes how to prepare and run these interviews.

### Treat "Human Error" as the Start of the Questions

"Human error" describes an outcome, not a cause. Sidney Dekker's *The Field Guide to Understanding 'Human Error'* puts it this way: human error is a symptom of trouble deeper in the system, so it is where the investigation starts, not where it ends. When a postmortem says "human error," ask:

- What in the tools, procedures or environment made the error easy to make?
- What made it hard to notice?
- Why did nothing catch it before it reached users?
- Have other people done the same thing without harm?

The answers turn the **first story**, the obvious explanation that ends with a person ("the engineer forgot to copy the file"), into the **second story**: the conditions that made the outcome likely, which you can change. Allspaw's "The Infinite Hows" uses this distinction, which comes from safety research. If a person typed the wrong command, the second story is that the command had no confirmation step, the production and test hosts had similar names, or the person had been working for fourteen hours. A person's carefulness is not something you can change. [A Worked Example: Backups Stopped After a Host Rebuild](#a-worked-example-backups-stopped-after-a-host-rebuild) tells a full second story. A postmortem is finished when it tells the second story.

### Find the Latent Conditions

James Reason's work on human error in safety-critical fields separates two kinds of failure. **Active failures** are the actions of people at the moment of the incident, such as running a command. **Latent conditions** are weaknesses built into the system earlier by design, process or management decisions, such as a missing check. Latent conditions can wait unnoticed for months or years until an active failure meets them.

Reason's **Swiss cheese model** describes this. Picture each defense in a system (code review, tests, monitoring, backups, runbooks) as a slice of cheese with holes in it. The holes are weaknesses, and they move as the system changes. Most of the time a hole in one slice does not matter, because the next slice stops the problem. An incident happens when the holes in several slices line up, so a problem passes through every defense.

The model gives the review a clear task: for each defense that the problem passed through, name the hole and close it. Latent conditions are the holes you can find before the next incident, so they are where action items do the most good.

## Keep the Culture Blameless and Accountable

The methods above work only if people tell the truth about what they saw and did. That depends on what happens to them after they do.

### Scope and Limits of Blameless Reviews

A **blameless** review assumes, in the words of the Google SRE book, that "everyone involved in an incident had good intentions and did the right thing with the information they had." It looks for the conditions behind actions instead of a person to punish.

Blameless does not mean:

- **Nobody is named.** The timeline says who did what, because the review needs to talk to them. It does not use names as conclusions.
- **Nothing changes.** A blameless review that produces no action items has failed in a different way.
- **Anything goes.** Deliberate harm, such as sabotage or a knowing violation that puts people at risk, is a matter for a different process. It is very rare. Treat it separately from the learning review.

Blameful language has a cost. The Google SRE workbook notes that it makes engineers risk-averse and more likely to hide facts. The next incident then starts with less information.

### Build Psychological Safety

**Psychological safety** is, in Amy Edmondson's definition, "a shared belief held by members of a team that the team is safe for interpersonal risk taking." In her 1999 study of work teams, psychological safety was associated with learning behavior, such as asking for help, admitting mistakes and discussing problems. A review depends on exactly those behaviors.

You can see whether a team has it. Do people say "I ran that command" in the review, or do they wait to be asked? Does the person closest to the incident speak, or only the senior engineers? Do people report near misses that nobody else saw?

### Leadership Actions That Sustain Blameless Reviews

Blameless culture is set by what leaders do in the hour after an incident, not by a policy page. If you lead a team:

- **Speak last in the review.** A leader's opinion early in the meeting ends the discussion.
- **Thank people for reporting,** including near misses and their own mistakes. The Google SRE book lists "visibly reward people for doing the right thing" as a postmortem practice.
- **Redirect blame when you hear it.** When someone says "they should have known," ask "what would have told them?"
- **Keep postmortems out of performance reviews.** If a postmortem can affect someone's rating, people will shape what they say.
- **Fund the action items.** Give follow-up work real time in planning. Promising time and then removing it teaches the team that reviews are for show.

### Hold People Accountable Through Follow-Through

Accountability in a blameless culture means owning the follow-up, not accepting punishment. The person closest to an incident is often the best person to help fix the conditions behind it, because they know them best. A team is accountable when its postmortems are written on time, its action items are done, and the same failure does not return for the same reasons. [Make Action Items Get Done](#make-action-items-get-done) shows how to make that measurable.

## Write the Postmortem

With the timeline and the contributing factors in hand, write the postmortem. Write it while memory is fresh: a first draft within a few working days, reviewed within two weeks.

### Decide Which Incidents Get a Postmortem

Decide in advance which incidents get a postmortem, so the decision is not made under pressure or by the person who wants to avoid one. These triggers are based on the Google SRE book:

- Users lost service, or had slow or faulty service, for longer than the limit you set.
- Any data was lost, however little.
- The person on call had to step in, for example to roll back a release or move traffic elsewhere.
- The repair took longer than your target.
- Monitoring missed it, and a person noticed first.

Add your own: every SEV-1 and SEV-2, every near miss that a team member asks to review, and every failure that has happened before. Anyone may request a postmortem for any incident.

### Fill In the Template

The template below covers every section a reviewer will ask about. Save it as a Markdown file and copy it for each postmortem. The front matter at the top (the block between the `---` lines) holds fields that a search tool can index; [Publish Postmortems Where People Can Search Them](#publish-postmortems-where-people-can-search-them) uses them.

```markdown
---
id: PM-<number>
title: "<what users saw, in a few words>"
severity: SEV-<n>
status: draft
services: [<service>, <service>]
started_utc: "<YYYY-MM-DD HH:MM>"
mitigated_utc: "<YYYY-MM-DD HH:MM>"
resolved_utc: "<YYYY-MM-DD HH:MM>"
authors: [<name>]
reviewers: [<name>]
tags: [<tag>, <tag>]
---

# PM-<number>: <title>

## Summary

<Three to five sentences: what happened, who was affected, how long,
how it was mitigated, and the most important change that follows.
Someone who reads only this section should understand the incident.>

## Impact

- Users affected: <number or share, and which users>
- Duration of user impact: <start to end, UTC, and total minutes>
- Failed requests or operations: <number>
- Data lost or at risk: <amount, or "none">
- Recovery objectives: <RPO and RTO targets against what happened>
- Cost to the team: <people and hours in the response>
- Customer communication: <what was sent, when, where>

## Timeline

All times UTC.

| Time | Event |
| --- | --- |
| <HH:MM> | <what happened or was done, and by whom> |

## Contributing Factors

<A numbered list. Each factor is a condition in the system, not a
person's failing. For each one, say how it contributed and what
evidence supports it.>

1. <factor>: <how it contributed>. Evidence: <link or quote>.

## Detection and Response

- How it was detected: <alert, user report, a person noticed>
- Time from start to detection: <minutes>
- Time from detection to mitigation: <minutes>
- What helped and what slowed the response: <notes>

## What Went Well

- <things to keep doing>

## What Was Hard

- <confusing tools, missing access, unclear runbooks, unclear roles>

## Where We Were Lucky

- <conditions that limited the harm this time but cannot be relied on>

## Action Items

| ID | Action | Kind | Owner | Due | Done When | Issue |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | <verb + what changes> | Prevent / Detect / Mitigate / Repair / Investigate | <one person> | <YYYY-MM-DD> | <checkable result> | <link> |

## Lessons

<What this incident teaches beyond its own fixes: patterns other teams
should know, assumptions that turned out to be false.>

## Supporting Information

<Links to dashboards, logs, the incident channel, related postmortems.>
```

A few rules for filling it in:

- **Impact uses numbers.** "Some users had problems" cannot be compared with the next incident. "About 12,000 checkout requests failed over 38 minutes" can.
- **Contributing factors are conditions, not people.** If a factor names a person, rewrite it as the condition that made their action reasonable.
- **"Where we were lucky" is required.** It finds the risks that did not cause harm this time and will next time.
- **Keep the summary short.** Most readers read only the summary and the action items.

### A Worked Example: Backups Stopped After a Host Rebuild

The example below is invented. It shows a complete postmortem for a common platform failure. It uses PostgreSQL's write-ahead log (WAL): the file stream where the database records every change before it applies the change. Continuous archiving copies each finished WAL file to backup storage. If archiving fails, PostgreSQL keeps the WAL file and retries, so WAL builds up on the local disk. [Continuous WAL Archiving](/docs/backup_recovery/#continuous-wal-archiving) in the Backup and Recovery manual explains the mechanism, and [The Primary's Disk Fills With WAL](/docs/databases/#the-primarys-disk-fills-with-wal) in the Databases manual covers the failure.

```markdown
---
id: PM-0042
title: "Edge database backups stopped for 67 hours after a host rebuild"
severity: SEV-2
status: final
services: [orders-db-edge]
started_utc: "Day 0 09:12"
mitigated_utc: "Day 3 04:18"
resolved_utc: "Day 3 08:45"
authors: [Engineer A]
reviewers: [Engineer B, Engineer C]
tags: [backup, wal, provisioning, monitoring, edge]
---

# PM-0042: Edge database backups stopped for 67 hours after a host rebuild

## Summary

Routine OS patching rebuilt the edge node edge-db-3 from the base image.
The rebuild did not restore the backup agent's configuration file, so
WAL archiving failed from Day 0 09:12 UTC. PostgreSQL kept the unarchived
WAL locally, and the WAL volume filled at about 0.6 GiB per hour. A disk
alert paged the on-call engineer at Day 3 03:20 UTC, about 16 hours
before the database would have stopped accepting writes. The team
restored the configuration and archiving caught up. A restore test from
the last pre-incident base backup replayed the archived WAL across the
67-hour gap, which confirmed the recovery chain. No data was lost and no user saw
an error. The main change: rebuilt hosts now fail provisioning if
backups do not work, and alerts watch archive failures and archive backlog on every node.

## Impact

- Users affected: none. No failed requests.
- Data lost: none.
- Recovery objectives: RPO target 5 minutes. For 67 hours, the newest
  off-host recovery point was Day 0 09:10. Losing the node in that
  window would have lost up to 67 hours of orders at this site.
- Disk: WAL volume reached 40 GiB of 50 GiB (80 percent), about 2,500
  WAL files held locally.
- Cost to the team: 2 people, about 5.5 hours, overnight.
- Customer communication: none needed.

## Timeline

All times UTC. Day 0 is the day of the rebuild.

| Time | Event |
| --- | --- |
| Day 0 09:05 | Patching pipeline rebuilds edge-db-3 from the base image. Post-build check passes: PostgreSQL accepts connections. |
| Day 0 09:12 | First archive failure in the PostgreSQL log on edge-db-3: backup agent cannot find its configuration file. PostgreSQL keeps the WAL file and retries. |
| Day 0 09:12 to Day 3 03:20 | Archive failures repeat. Logs stay on the node. The backup dashboard stays green: it shows the last weekly full backup, taken two days before the rebuild. |
| Day 3 03:20 | Alert: WAL volume on edge-db-3 above 80 percent. On-call engineer paged. |
| Day 3 03:27 | On-call engineer declares SEV-2 (backups stopped; disk full in about 16 hours) and becomes incident commander. Opens the channel and the timeline. |
| Day 3 03:31 | First internal status update. |
| Day 3 03:40 | pg_stat_archiver shows failed_count rising and last_archived_wal from Day 0 09:10. Hypothesis: archiving broken since the rebuild. |
| Day 3 03:52 | IC pages a database engineer as operations lead and stops running commands. |
| Day 3 04:05 | Operations lead finds the backup agent configuration file missing on edge-db-3. The other five edge nodes have it. Decision: do not delete WAL files; they are the only copy of 67 hours of changes. |
| Day 3 04:18 | Operations lead writes the configuration from another node's copy, with this node's values. The agent's own check passes. Archiving resumes. Mitigated. |
| Day 3 06:35 | Archive has caught up. WAL volume back to 3 GiB. |
| Day 3 06:50 to 07:40 | Fresh full backup taken, as a separate recovery asset. |
| Day 3 08:30 | Restore test into an isolated instance from the last weekly full backup before the rebuild, replaying archived WAL through the 67-hour gap. It recovers to 08:00 with matching row counts. |
| Day 3 08:45 | Incident closed. Final update sent. Postmortem owner assigned. |

## Contributing Factors

1. The backup agent's configuration on edge-db-3 was placed by hand at
   first install. This node was installed before configuration was
   templated, and the file was never moved into the configuration
   repository. A rebuild from the base image removed it. Evidence:
   the configuration repository has no file for edge-db-3; the other
   five nodes render theirs from a template.
2. The rebuild pipeline's post-build check tested that PostgreSQL
   accepted connections. It did not test that backups or archiving
   worked, so the rebuild reported success.
3. No alert watched archiving. PostgreSQL recorded every failure in
   pg_stat_archiver and in its log for 67 hours, and nothing read them.
4. The backup dashboard showed the time since the last weekly full
   backup. It does not show the age of the newest point the team can
   actually restore, so it stayed green.
5. The rebuild runbook said "restore host-specific files" without a
   list. Five of six nodes need no such file, so the step usually
   meant nothing, and the engineer had no way to know it mattered here.
6. PostgreSQL logs on edge nodes are not shipped to the central log
   store, so the errors were visible only on the node itself.

## Detection and Response

- Detected by: disk usage alert on the WAL volume.
- Start to detection: 66 hours. Detection to mitigation: 58 minutes.
- Helped: the disk alert left about 16 hours of headroom. The
  responders did not delete WAL files to free space.
- Slowed: finding which file the agent needed took 13 minutes,
  because no list of required files existed.

## What Went Well

- The incident was declared at SEV-2 with no user impact, because
  backups had stopped. Nobody argued about the level.
- The IC handed hands-on work to an operations lead after 25 minutes.
- The team proved recovery with a restore test before closing.

## What Was Hard

- The archive errors were only on the node. Rebuilding the timeline
  needed a login to the node and the patching pipeline's log.
- Nobody knew which host-specific files the backup agent needed.

## Where We Were Lucky

- The node was not lost during the 67 hours.
- The write rate was normal. A heavy batch import would have filled
  the volume before anyone was paged.

## Action Items

| ID | Action | Kind | Owner | Due | Done When |
| --- | --- | --- | --- | --- | --- |
| 1 | Render the backup agent configuration for every edge node from the configuration repository | Prevent | Engineer A | Day 14 | All six nodes render the file from the repository; a CI diff check passes |
| 2 | Add a post-provisioning check that runs the backup agent's check and archives one WAL file; fail the pipeline if it fails | Prevent | Engineer B | Day 14 | A test rebuild with the file removed fails the pipeline |
| 3 | Alert on any failed archive attempt, and when a completed WAL segment has waited more than 5 minutes to be archived; set `archive_timeout` to 5 minutes so a quiet database still completes a segment that often | Detect | Engineer C | Day 7 | A forced archive failure in staging pages on-call within 5 minutes |
| 4 | Show the age of the newest restorable point per database on the backup dashboard | Detect | Engineer C | Day 21 | The dashboard shows the value for all six nodes |
| 5 | Ship PostgreSQL logs from edge nodes to the central log store | Detect | Engineer D | Day 30 | Archive errors from every edge node are searchable centrally |
| 6 | Remove the "restore host-specific files" step from the rebuild runbook | Prevent | Engineer A | After item 1 | The runbook has no manual file steps |

Considered and not chosen: "Remind engineers to copy the configuration
during rebuilds." It depends on memory, and items 1 and 2 remove the
need for it.

## Lessons

- A check that a service starts is not a check that it is protected.
  Every provisioning check should include backups.
- Watch the age of the newest restorable point, not the time since a
  backup job last succeeded.
- Hand-placed configuration on one node in a fleet will be lost at the
  next rebuild. Find the other hand-placed files before the next rebuild.
```

Notice three things in the example. The severity reflects risk, not only user impact. (The archive alert in item 3 watches failures and backlog rather than the age of the newest archived file: PostgreSQL archives only completed segments, so on a quiet database an old archive timestamp is normal, and a 15-minute age threshold could not protect a 5-minute RPO.) Every contributing factor is a condition that can be changed. And action items 2 and 3 remove a class of failure (any rebuild that breaks backups, and any cause of stopped archiving), not only this one cause. [Testing Restores on a Schedule](/docs/backup_recovery/#testing-restores-on-a-schedule) explains why the restore test before closing matters.

## Make Action Items Get Done

A postmortem changes nothing by itself. The action items are the part that changes the system. Many teams write good postmortems and then let the action items sit in a backlog until the same incident happens again.

### Write Action Items Someone Can Finish

Each action item needs five things. The good example in the Google SRE workbook gives each item an owner, a priority, a tracking bug and a measurable end state; add a due date to those:

- **One owner.** One person, not a team. The owner may hand the work to someone else, but one name stays on it.
- **A due date** the owner agreed to.
- **A testable end state.** "Done when" describes a result a reviewer can check, such as "a test rebuild with the file removed fails the pipeline."
- **A priority** based on how much risk it removes.
- **A tracking issue** in the team's normal backlog, not in a separate list nobody opens.

Compare these:

| Bad | Good |
| --- | --- |
| Improve monitoring | Alert on any failed WAL archive attempt or a 5-minute archive backlog; done when a forced failure in staging pages within 5 minutes |
| Be more careful during rebuilds | Fail the rebuild pipeline if the backup agent's check fails |
| Investigate the database | Find why connections leak under load; done when a written explanation and a reproduction exist |
| Team to review runbooks | Remove the three manual steps from the rebuild runbook that item 1 automates |
| Add training on backups | Show the age of the newest restorable point on the dashboard the on-call engineer already watches |

### Prefer Fixes That Remove a Class of Failure

Fixes differ in how much risk they remove. Rank them, and prefer the ones near the top:

1. **Remove the condition.** Make the failure impossible: template the configuration, delete the manual step, make the unsafe option unavailable.
2. **Add a guardrail.** An automated check that stops the bad change: a pipeline check, a policy, a required review.
3. **Detect it fast.** An alert that fires within minutes for every cause of the failure, not only this one.
4. **Make recovery faster.** Automate the repair, or make the rollback one command.
5. **Change documentation or training.** A runbook step or a training session.

The last level is the weakest, because it depends on a person remembering at the right moment. [A Written Rule Is a Request](/docs/executable_standards/#a-written-rule-is-a-request) in the Executable Engineering Standards manual explains why, and [The Enforcement Ladder](/docs/executable_standards/#the-enforcement-ladder) shows how to turn a rule into a check. Use documentation as an action item only alongside a stronger fix, or when the postmortem explains why no stronger fix is possible.

The fault tree from [Draw a Fault Tree to Test What Had to Be True](#draw-a-fault-tree-to-test-what-had-to-be-true) helps rank fixes. A fix on an AND branch that covers every OR beneath it removes more risk than a fix for one leaf.

### Review Open Items on a Fixed Schedule

Action items are forgotten when nobody looks at them. Review every open postmortem action item at a fixed rhythm, for example every two weeks in an existing team meeting:

- List open items, oldest first.
- For each overdue item, the owner gives a new date or explains what blocks it.
- Escalate items that are blocked by another team or by missing time.
- Report the counts upward: open, overdue, and closed this period.

When a new incident has the same contributing factor as an open action item, raise the item's priority at once and say so in the new postmortem. [Track Open Action Items From the Command Line](#track-open-action-items-from-the-command-line) shows the queries.

### Close an Action Item Only When It Is Proven

Close an item when its "done when" result has been checked, not when the code merged. A merged alert rule that has never fired in a test is not done. A deployed check that has never failed on a bad input is not done.

Close an item without doing it only with a written reason, for example because another change removed the condition or the system was retired. Record who agreed. A quietly closed item looks the same as a finished one in next year's report, and it is not.

## Share What You Learned

A postmortem that only its authors read teaches only its authors. The steps below spread the lesson to the people who will meet the same conditions next.

### Run the Postmortem Review in 30 to 45 Minutes

The review meeting checks the draft, adds what the authors missed, and agrees on action items. The Google SRE book's rule is "no postmortem left unreviewed." Invite the responders, the owners of the affected systems, and anyone who wants to learn. Send the draft a day ahead and ask people to read it before the meeting.

A 45-minute agenda:

| Minutes | Item |
| --- | --- |
| 0 to 5 | The facilitator states the purpose: learning, not blame. They name the incident and the impact in one sentence each. |
| 5 to 15 | Walk the timeline. Responders correct and add entries. Ask "what did you see?" and "what did you expect?" at the key decision points. |
| 15 to 30 | Discuss contributing factors. Look for second stories and latent conditions. Add factors the draft missed. |
| 30 to 40 | Review action items: owner, date, "done when", and kind. Replace any "be more careful" item with a system change. |
| 40 to 45 | Confirm who finishes the document and when it is published. |

The facilitator should be someone who was not in the response, so they can ask questions without defending a decision. Write down topics that need their own meeting, and move on. For a 30-minute review, shorten the timeline walk and send timeline corrections in writing before the meeting.

### Publish Postmortems Where People Can Search Them

Publish finished postmortems where the whole engineering organization can read them, in one place. A shared archive lets the next team find "has this happened before?" in minutes. Keep each postmortem as a file in a repository or a wiki section, with the front matter from [Fill In the Template](#fill-in-the-template), so people can filter by service, severity and tag.

When postmortems live as Markdown files in a repository, a plain text search answers the most common question. Find every postmortem that mentions WAL archiving:

```console
$ grep -ril 'archiv' docs/incidents/postmortems/
```

Find every SEV-1 by its front matter:

```console
$ grep -l '^severity: SEV-1' docs/incidents/postmortems/*.md
```

Remove customer data, credentials and personal details before you publish. Write so a reader from another team can follow: expand abbreviations and link to the systems you name.

### Learn From Near Misses

A **near miss** is an event that could have caused an incident and did not, often by luck. A replica failed and the other two held the load. A bad change was caught by a reviewer on the last day. Near misses show the same holes as incidents at much lower cost.

Aviation built a system for this. NASA's Aviation Safety Reporting System collects reports from pilots, controllers and others; it describes itself as confidential, voluntary and non-punitive. People report because they are protected when they do. The same rule works for a platform team: make near-miss reports short, easy to file, and never used against the person who files them. Review them in the same archive, and write a short postmortem for any near miss that reveals a latent condition. The "Where We Were Lucky" section of every postmortem is a near-miss report too.

### Read Incident Trends With Care

Incident numbers are tempting to report. Each one tells you something narrow, and each one misleads when you read it alone:

| Number | What It Tells You | How It Misleads |
| --- | --- | --- |
| Incident count | How many incidents were declared | It rises when people declare early, which is good. A falling count can mean people stopped declaring. |
| MTTR (mean time to recover, restore or resolve; teams use all three) | Average duration of incidents | One long incident moves the average more than many short ones. A Google report, "Incident Metrics in SRE," found MTTR poorly suited for spotting trends or deciding whether reliability improved. |
| Time to detect | How long a failure ran before anyone knew | Only counts incidents you detected |
| Repeat incidents | How often the same contributing factor returns | Needs consistent tagging in the archive |
| Action items open and overdue | Whether the team follows through | Counts easy items and hard items the same |

The DORA delivery metrics include **failed deployment recovery time**, which measures recovery only from failures caused by deployments, not all incidents. [The DORA Metrics](/docs/software_teams/#the-dora-metrics) in the Software Teams manual explains the difference and the older name, "time to restore service." For service health over time, use the SLO error budget from [Define SLIs and SLOs](/docs/observability/#define-slis-and-slos): it measures what users felt, not how many incidents someone declared.

Use incident data to find patterns, such as the same service, the same kind of change, or the same missing alert. Do not use it as a target for teams or people. [Use the Metrics Without Turning Them Into Targets](/docs/software_teams/#use-the-metrics-without-turning-them-into-targets) explains why a measure stops working once people are judged on it.

## Deploy the Incident Kit in a Repository

This manual describes a practice, not software, so Helm, Kubernetes manifests and Docker Compose do not apply. What you deploy is a small set of files in a repository your team already uses: the postmortem template, the severity table, the status update templates, an incident channel checklist, and a GitHub issue form that turns each action item into a tracked issue. Keep them under version control so changes to the process are reviewed like code.

You need Git, the GitHub CLI `gh` signed in to the repository's host, Python 3 with PyYAML, and pipx for the schema check.

### Lay Out the Files

Each file has one job:

| Path | Contents |
| --- | --- |
| `docs/incidents/severity.md` | The table from [Set the Severity](#set-the-severity), with your own examples and intervals |
| `docs/incidents/status_update_templates.md` | Both templates from [Send Status Updates on a Fixed Rhythm](#send-status-updates-on-a-fixed-rhythm) |
| `docs/incidents/channel_checklist.md` | The checklist in the next section |
| `docs/incidents/postmortem_template.md` | The template from [Fill In the Template](#fill-in-the-template) |
| `docs/incidents/postmortems/` | One file per finished postmortem, named by ID, such as `pm-0042.md` |
| `.github/ISSUE_TEMPLATE/postmortem.yml` | The action item issue form |

Create the directories from the repository root:

```console
$ mkdir -p docs/incidents/postmortems .github/ISSUE_TEMPLATE
```

### Add the Incident Channel Checklist

The channel checklist is what the incident commander follows in the first minutes, so it must be short. Save this as `docs/incidents/channel_checklist.md`:

```markdown
# Incident Channel Checklist

Follow these steps in order when you declare an incident.

- [ ] Create the channel. Name: inc-<YYYYMMDD>-<short-name>, for example
      inc-20270110-checkout-errors.
- [ ] Set the channel topic: severity, one-line impact, incident commander.
- [ ] Post: "I am incident commander. This is SEV-<n>. Updates every <n> minutes."
- [ ] Create the timeline document from the template. Pin its link.
- [ ] Pin the links to the main dashboard and the runbook for the affected service.
- [ ] Assign roles out loud: operations lead, communications lead, scribe.
- [ ] Page the owning team if they are not already here.
- [ ] Send the first status update (docs/incidents/status_update_templates.md).
- [ ] Post the customer update on the status page if users can see the problem.
- [ ] Set a reminder for the next update.

When you close:

- [ ] Send the final update, internally and on the status page.
- [ ] Assign the postmortem owner and due date in the channel.
- [ ] Freeze the timeline document.
- [ ] Archive the channel. Do not delete it.
```

### Add the Action Item Issue Form

A GitHub issue form is a YAML file that turns the "new issue" page into a form with required fields. This form makes every action item carry a postmortem link, a kind, a priority, a due date and a "done when" result. Save it as `.github/ISSUE_TEMPLATE/postmortem.yml`:

```yaml
# .github/ISSUE_TEMPLATE/postmortem.yml
# One issue per postmortem action item. The labels must already exist.
name: Postmortem action item
description: A follow-up task from a postmortem, with one owner, a due date and a testable end state.
title: "[PM-<number>] <verb> <what changes>"
labels: ["postmortem-action"]
body:
  - type: markdown
    attributes:
      value: |
        File one issue per action item and set one assignee as the owner.
        Write the action as a change to the system with a result someone can check.
        "Alert when WAL archiving fails for 15 minutes" is an action item.
        "Improve monitoring" and "be more careful" are not.
  - type: input
    id: postmortem
    attributes:
      label: Postmortem
      description: Link to the published postmortem this action comes from.
      placeholder: https://wiki.example.com/postmortems/pm-0042
    validations:
      required: true
  - type: dropdown
    id: kind
    attributes:
      label: Kind of action
      description: Prevent and detect actions usually remove the most risk.
      options:
        - Prevent (removes a cause or a whole class of failure)
        - Detect (finds this failure sooner next time)
        - Mitigate (limits the impact when it happens again)
        - Repair (fixes damage left by this incident)
        - Investigate (answers an open question from the postmortem)
    validations:
      required: true
  - type: dropdown
    id: priority
    attributes:
      label: Priority
      description: Rank by how much risk the action removes, not by how easy it is.
      options:
        - P1 (start now; due within 2 weeks)
        - P2 (due this quarter)
        - P3 (review at the monthly action item review)
    validations:
      required: true
  - type: input
    id: due
    attributes:
      label: Due date
      description: The date the owner agreed to, in YYYY-MM-DD form.
      placeholder: "2027-01-31"
    validations:
      required: true
  - type: textarea
    id: done_when
    attributes:
      label: Done when
      description: The observable result that proves the action worked. A reviewer must be able to check it.
      placeholder: A rebuilt host with no backup configuration fails the provisioning check, and the pipeline stops.
    validations:
      required: true
  - type: textarea
    id: risk
    attributes:
      label: Risk removed
      description: Which contributing factor this addresses, and what could still happen after it is done.
  - type: checkboxes
    id: checks
    attributes:
      label: Before you file
      options:
        - label: The action changes the system (code, configuration, automation or an alert), or the issue says why that is not possible.
        - label: One person is set as the assignee.
```

Two limits of issue forms matter here. The `required` validation is enforced only in public repositories, so in a private repository the review meeting must check that every field is filled. And the form adds a label only if it already exists in the repository, which the next step handles. Issue forms are in public preview on GitHub, so check the syntax page in [Sources](#sources) when you change the form.

### Create the Label the Form Uses

Create the `postmortem-action` label once per repository:

```console
$ gh label create postmortem-action --color D93F0B --description "Action item from a postmortem"
```

### Validate the Form Before You Commit

A YAML error or an unknown key makes GitHub ignore the form, and nobody notices until someone needs it. Check both before you commit.

Parse the file as YAML. The command prints `ok` when the file parses:

```console
$ python3 -c "import yaml,sys; yaml.safe_load(open(sys.argv[1])); print('ok')" .github/ISSUE_TEMPLATE/postmortem.yml
```

Check it against the GitHub issue forms schema that check-jsonschema includes. `pipx run` downloads the pinned version into a temporary environment. A valid form prints `ok -- validation done`:

```console
$ pipx run --spec check-jsonschema==0.40.0 check-jsonschema --builtin-schema vendor.github-issue-forms .github/ISSUE_TEMPLATE/postmortem.yml
```

A broken form fails with the path to the problem. For example, a misspelled `label` key under the priority dropdown produces:

```text
Schema validation errors were encountered.
  .github/ISSUE_TEMPLATE/postmortem.yml::$.body[3].attributes: 'label' is a required property
  .github/ISSUE_TEMPLATE/postmortem.yml::$.body[3].attributes: Additional properties are not allowed ('labell' was unexpected)
```

Check that the postmortem template's front matter parses, so search and indexing tools can read it:

```console
$ python3 -c "import yaml,sys; print(yaml.safe_load(open(sys.argv[1]).read().split('---')[1]))" docs/incidents/postmortem_template.md
```

To run these checks on every pull request, add them to the repository's checks as [Run the Same Checks as a Required CI Gate](/docs/executable_standards/#run-the-same-checks-as-a-required-ci-gate) in the Executable Engineering Standards manual shows.

### Track Open Action Items From the Command Line

The fixed review from [Review Open Items on a Fixed Schedule](#review-open-items-on-a-fixed-schedule) starts with a list. List open action items, oldest first, with their owners. `--limit 1000` replaces the CLI's default of 30 results:

```console
$ gh issue list --label postmortem-action --state open --limit 1000 --search "sort:created-asc" --json number,title,assignees,createdAt
```

List open action items that have no owner:

```console
$ gh issue list --label postmortem-action --state open --limit 1000 --search "no:assignee"
```

An item with no assignee has no owner, so assign one in the review or close it with a reason.

### Choose Tools by Category

The files above are enough for a small team. Larger teams add tools in these categories. Choose by the job, and test each one during a drill before you rely on it:

| Category | What It Does | What to Check |
| --- | --- | --- |
| Paging and on-call scheduling | Routes alerts to the person on call and escalates when nobody acknowledges | Works when your main platform is down; [Prometheus Alertmanager](/docs/prometheus/#test-routes-and-manage-silences) can route to it |
| Incident chat bots | Create the channel, assign roles, record the timeline from chat, and send reminders for updates | Exports the timeline in a format you keep |
| Status pages | Publish customer updates | Hosted outside the platform it reports on |
| Incident records | Store incidents, postmortems and action items with search | Links to your normal issue tracker instead of replacing it |

The Google SRE book notes that some teams keep incident documents outside the systems they might need to fix. Apply the same rule to every tool here: a tool that depends on the failing platform is not available when you need it.

The steps above are a starting point for one team. Across an organization, keep one shared severity table and one template, and let teams add fields without removing any. [The Platform Engineering manual](/docs/platform_engineering/#runbooks-that-work-under-pressure) covers runbooks, and [Design Alerts People Can Act On](/docs/observability/#design-alerts-people-can-act-on) in the Observability manual covers the alerts that start most incidents.

## Failure Modes and Fixes

Incident practice fails in recognizable ways. Each entry gives the symptom as you would notice it, the likely causes, how to confirm, and the fix.

### The Same Incident Keeps Happening

**Symptom:** a postmortem reads like one from a few months ago.

**Cause:** the earlier action items were not done, were done only for the exact trigger, or were "be more careful" items that changed nothing.

**Check:** search the archive for the service or the failure, and read the earlier action items:

```console
$ grep -ril '<service-or-symptom>' docs/incidents/postmortems/
```

**Fix:** reopen the earlier action items and raise their priority. Rewrite any item at the documentation or training level as a guardrail or a check, as [Prefer Fixes That Remove a Class of Failure](#prefer-fixes-that-remove-a-class-of-failure) describes. Draw a fault tree and look for the OR branches the first fix did not cover.

### Action Items Rot in the Backlog

**Symptom:** postmortems are written on time, and months later most of their action items are still open.

**Cause:** items have no single owner or due date, nobody reviews them on a schedule, or planning gives them no time.

**Check:** count the open items that are past their due date. The issue form stores the due date in the issue body under `### Due date`, so the command reads the body, takes a `YYYY-MM-DD` date from it, and compares it with today's date in UTC. It counts items with a missing or malformed date separately, because those cannot be overdue or on time until someone fixes them. `--limit 1000` replaces the CLI's default of 30 results; raise it if you have more open items:

```console
$ gh issue list --label postmortem-action --state open --limit 1000 --json number,title,body --jq '.[] | "\(.number)\t\((.body | capture("### Due date\\s+(?<d>[0-9]{4}-[0-9]{2}-[0-9]{2})").d) // "missing")\t\(.title)"' | awk -F'\t' -v today="$(date -u +%F)" '$2 == "missing" {m++; next} $2 < today {o++} END {print "overdue: " o+0 ", missing or invalid due date: " m+0}'
```

**Fix:** add the review from [Review Open Items on a Fixed Schedule](#review-open-items-on-a-fixed-schedule) to a meeting that already happens. Give every item one owner. Report open and overdue counts to the people who set priorities, so the cost of not doing the work is visible.

### Postmortems Turn Into Blame

**Symptom:** reviews focus on who made the mistake, people defend themselves, and engineers stop volunteering what they did.

**Cause:** leaders ask "who?", postmortems affect performance reviews, or the template asks for a single root cause, which invites a single culprit.

**Check:** read the last three postmortems. Count contributing factors that name a person's action without the conditions behind it.

**Fix:** rewrite those factors as conditions. Use the "how" questions from [Ask How and What Made Sense, Not Who](#ask-how-and-what-made-sense-not-who). Pick a facilitator who was not in the response. Leaders follow [Leadership Actions That Sustain Blameless Reviews](#leadership-actions-that-sustain-blameless-reviews), and postmortems stay out of performance reviews.

### Postmortems Are Never Written

**Symptom:** incidents close and nothing follows, or drafts sit unfinished for weeks.

**Cause:** nobody was assigned when the incident closed, the triggers are not written down, or the team has no time for reviews.

**Check:** compare the incidents declared in the last quarter with the postmortems in the archive.

**Fix:** make "assign a postmortem owner and due date" a step in [Close the Incident](#close-the-incident). Write down the triggers from [Decide Which Incidents Get a Postmortem](#decide-which-incidents-get-a-postmortem). For smaller incidents, allow a short form: summary, impact, timeline and action items.

### Everyone Joins the Call and Nobody Leads

**Symptom:** many people on the call, several of them changing things, and nobody can say who decides.

**Cause:** no incident commander was named, or the commander is debugging instead of leading.

**Check:** ask in the channel "who is incident commander?" If there is no fast, single answer, nobody is.

**Fix:** the most senior person present names a commander now, or takes the role. The commander assigns an operations lead and asks everyone else to report to that lead or leave the call. See [Name the Roles](#name-the-roles) and [The Commander Leads and Does Not Fix](#the-commander-leads-and-does-not-fix).

### Customers Learn About the Outage Before the Team Does

**Symptom:** the first report comes from a customer, a support ticket or social media, not from an alert.

**Cause:** alerts watch causes inside the system instead of what users see, an alert fired but was not delivered, or the status page waited for the incident to be understood.

**Check:** look for the alert in the alert history for the outage window, as [An Outage Happened and Nothing Paged](/docs/observability/#an-outage-happened-and-nothing-paged) shows. If it fired, follow [Prove Alert Delivery Separately From Detection](/docs/platform_triage/#prove-alert-delivery-separately-from-detection).

**Fix:** add black-box probes and SLO alerts on what users see. Post a customer update as soon as users can see the problem, even before the cause is known; the template in [Send Status Updates on a Fixed Rhythm](#send-status-updates-on-a-fixed-rhythm) needs no cause.

### The Timeline Cannot Be Rebuilt

**Symptom:** the postmortem has gaps of hours, or responders disagree about the order of events.

**Cause:** nobody kept a timeline, work happened in direct messages and calls, or logs and events expired before anyone saved them.

**Check:** list the sources in [Rebuild a Timeline After the Fact](#rebuild-a-timeline-after-the-fact) and note which ones still cover the incident window.

**Fix:** rebuild what you can and mark the gaps as gaps. For the next incident, assign a scribe early and keep all incident talk in the channel. Ship logs centrally and keep alert history and audit logs longer than your postmortem deadline.

### The Postmortem Concludes "Human Error"

**Symptom:** the contributing factors section says "human error," "operator mistake" or "did not follow the procedure," and the action items are training or reminders.

**Cause:** the review stopped at the first story.

**Check:** for each factor that names a person's action, ask whether the postmortem explains what made that action reasonable at the time. If it does not, the review stopped early.

**Fix:** go back to [Treat "Human Error" as the Start of the Questions](#treat-human-error-as-the-start-of-the-questions) and find the second story. Interview the people involved with the "how" questions. Replace training items with system changes.

### The Fix Was "Add a Step to the Runbook" and It Failed Again

**Symptom:** after the last incident, the runbook gained a step. The same failure happened again because the step was missed.

**Cause:** a runbook step is a written rule, and a written rule depends on someone reading and remembering it under pressure.

**Check:** read the runbook step and ask whether a program could do it or check it.

**Fix:** automate the step or add a check that fails when it is missed, using [The Enforcement Ladder](/docs/executable_standards/#the-enforcement-ladder). [A Documented Rule Is Broken Every Week](/docs/executable_standards/#a-documented-rule-is-broken-every-week) describes the same pattern for code rules. Keep a runbook step only for what cannot be automated, and say why in the runbook.

## Quick Reference

### The First Five Minutes

1. Declare the incident and set a severity. When unsure, choose the higher one.
2. Name one incident commander. The commander does not type fixes.
3. Open one channel and one timeline document. Use UTC.
4. Stabilize before you diagnose: roll back, turn off the flag, fail over.
5. Send the first status update, with the time of the next one.

### Roles

| Role | One-Line Job |
| --- | --- |
| Incident commander | Leads, decides, approves changes; holds every role not handed off |
| Operations lead | Directs and makes the changes to production |
| Communications lead | Sends updates internally and to customers |
| Scribe | Keeps the timeline |
| Subject matter experts | Investigate and report to the operations lead |

### Severity Levels

| Level | Short Meaning | Update Every |
| --- | --- | --- |
| SEV-1 | Core service down for many users, data loss, or active breach | 30 minutes |
| SEV-2 | Major degradation, or a SEV-1 likely within hours | 60 minutes |
| SEV-3 | Minor impact with a workaround | At start, major changes and close |
| SEV-4 | No user impact; a near miss or reduced margin | Ticket only |

### Postmortem Headings

Summary, Impact, Timeline, Contributing Factors, Detection and Response, What Went Well, What Was Hard, Where We Were Lucky, Action Items, Lessons, Supporting Information.

### Good and Bad Action Items

| Bad | Good |
| --- | --- |
| Improve monitoring | Alert on any failed WAL archive attempt or a 5-minute archive backlog |
| Be more careful | Fail the pipeline when the check fails |
| Add a runbook step | Automate the step, or check that it was done |
| Owner: the team | Owner: one person, with a due date |
| Done: code merged | Done: the result was tested and seen |

### Commands

| Task | Command |
| --- | --- |
| Validate the issue form schema | `pipx run --spec check-jsonschema==0.40.0 check-jsonschema --builtin-schema vendor.github-issue-forms .github/ISSUE_TEMPLATE/postmortem.yml` |
| Create the action item label | `gh label create postmortem-action --color D93F0B --description "Action item from a postmortem"` |
| List open action items, oldest first | `gh issue list --label postmortem-action --state open --search "sort:created-asc"` |
| List action items with no owner | `gh issue list --label postmortem-action --state open --search "no:assignee"` |
| Search the postmortem archive | `grep -ril '<term>' docs/incidents/postmortems/` |
| List production changes in a window | `git log --since='<YYYY-MM-DD HH:MM> UTC' --until='<YYYY-MM-DD HH:MM> UTC' --format='%h %ci %an %s' -- envs/prod/` |

## Sources

- [Google SRE book, Postmortem Culture: Learning from Failure](https://sre.google/sre-book/postmortem-culture/): postmortem triggers, the blameless assumption, "no postmortem left unreviewed", and rewarding people for doing the right thing.
- [Google SRE book, Managing Incidents](https://sre.google/sre-book/managing-incidents/): incident roles, the three questions for declaring an incident, explicit handoff of command, and the live incident document.
- [Google SRE book, Example Postmortem](https://sre.google/sre-book/example-postmortem/): the postmortem sections used in the template, including "where we got lucky".
- [Google SRE workbook, Incident Response](https://sre.google/workbook/incident-response/): incident commander, communications lead and operations lead roles, and "declare incidents early and often".
- [Google SRE workbook, Postmortem Culture](https://sre.google/workbook/postmortem-culture/): good and bad postmortem examples, action items with owners, priorities and tracking, and the cost of blameful language.
- [Incident Metrics in SRE](https://sre.google/resources/practices-and-processes/incident-metrics-in-sre/): why MTTR and similar averages are poorly suited for trend analysis.
- [PagerDuty Incident Response Guide](https://docs.pagerduty.com/ops-guides/incident-response-guide): incident roles including scribe and liaisons; its [Incident Commander](https://docs.pagerduty.com/ops-guides/incident-response-guide/incident-commander) page (the commander does not perform fixes; regular, short, factual updates; handovers) and [Severity Levels](https://docs.pagerduty.com/ops-guides/incident-response-guide/severity-levels) page (when unsure, treat it as the higher level).
- [Howie: The Post-Incident Guide](https://docs.pagerduty.com/ops-guides/howie-guide): investigation steps, interviews, calibration before the review meeting, and running the review. Originally published by Jeli, now hosted by PagerDuty.
- [John Allspaw, Blameless PostMortems and a Just Culture](https://www.etsy.com/codeascraft/blameless-postmortems) (2012): blameless postmortems, just culture, and giving a full account without fear of punishment.
- [John Allspaw, The Infinite Hows](https://www.oreilly.com/radar/the-infinite-hows/) (2014): the limits of the 5 Whys, "how" questions, second stories, and local rationality.
- [Richard Cook, How Complex Systems Fail](https://how.complexsystems.fail/): why attributing an accident to one root cause is wrong, and hindsight bias.
- [James Reason, Human error: models and management](https://pmc.ncbi.nlm.nih.gov/articles/PMC1117770/) (BMJ, 2000): the person and system approaches, active failures and latent conditions, and the Swiss cheese model.
- [Sidney Dekker, The Field Guide to Understanding 'Human Error', third edition](https://www.routledge.com/The-Field-Guide-to-Understanding-Human-Error/Dekker/p/book/9781472439055) (CRC Press, 2014): human error as a symptom of deeper trouble, not a cause.
- [Amy Edmondson, Psychological Safety and Learning Behavior in Work Teams](https://dash.harvard.edu/handle/1/37968728) (Administrative Science Quarterly, 1999): the definition of team psychological safety and its link to learning behavior.
- [Lean Enterprise Institute, 5 Whys](https://www.lean.org/lexicon-terms/5-whys/): the method and its origin in Taiichi Ohno's Toyota Production System.
- [Institute for Healthcare Improvement, Cause and Effect Diagram](https://www.ihi.org/library/tools/cause-and-effect-diagram): the Ishikawa or fishbone diagram and its classic categories.
- [NASA, Fault Tree Handbook with Aerospace Applications](https://extapps.ksc.nasa.gov/reliability/Documents/Fault_Tree_Handbook_with_Aerospace_Applications_August_2002.pdf) (2002): fault tree analysis, AND and OR gates.
- [NASA Aviation Safety Reporting System](https://asrs.arc.nasa.gov/): confidential, voluntary, non-punitive incident and near-miss reporting.
- [DORA, Software delivery performance metrics](https://dora.dev/guides/dora-metrics/): the five current delivery metrics and the definition of failed deployment recovery time.
- [GitHub Docs, Syntax for issue forms](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms) and [Syntax for GitHub's form schema](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-githubs-form-schema): top-level keys, element types, `required` enforced only in public repositories, labels that must already exist, and the public preview status.
- [check-jsonschema on PyPI](https://pypi.org/project/check-jsonschema/): the schema checker and its built-in `vendor.github-issue-forms` schema.
- [GitHub CLI manual: gh label create](https://cli.github.com/manual/gh_label_create) and [gh issue list](https://cli.github.com/manual/gh_issue_list): the label and issue listing commands, including the `no:assignee` and `sort:created-asc` search qualifiers, and the default limit of 30 results.
- [Git pretty formats](https://git-scm.com/docs/pretty-formats): `%ci` as the committer date in its own time zone, and `%cd` following `--date`.
- [PostgreSQL 19, Write Ahead Log configuration](https://www.postgresql.org/docs/19/runtime-config-wal.html#GUC-ARCHIVE-TIMEOUT): archiving of completed segments and `archive_timeout` for quiet databases.
- [PostgreSQL 19, Continuous Archiving and Point-in-Time Recovery](https://www.postgresql.org/docs/19/continuous-archiving.html): a restore needs a base backup plus an unbroken WAL sequence from it.
