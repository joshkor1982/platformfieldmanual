---
title: "Site Reliability Engineering Field Manual"
description: "Read and compute the reliability numbers (SLIs, SLOs, SLAs, error budgets, burn rates, nines and MTTx) and use them to decide when to ship, when to fix, and what to page on."
sidebar:
  label: "Site Reliability Engineering"
  order: 105
---

Download the [Site Reliability Engineering PDF](/field-manuals/sre.pdf) for offline use, the [EPUB](/field-manuals/epub/sre.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#site-reliability-engineering-field-manual).

:::tip[Fast answers]
- **SLI** (service level indicator): what you measure, such as the share of requests that succeed.
- **SLO** (service level objective): the target you set for yourself, such as 99.9 percent over 30 days.
- **SLA** (service level agreement): an agreement with defined consequences for missed commitments. Teams usually set a stricter internal SLO.
- **Error budget**: 1 minus the SLO. At 99.9 percent: failures on 0.1 percent of valid requests (request-based), or 43.2 unavailable minutes in 30 days (time-based).
- **Availability**: good events divided by valid events, or uptime divided by total time.
- **MTTF** (mean time to failure): average running time until a part fails.
- **MTBF** (mean time between failures): average running time between failures of something you repair.
- **MTTR** (mean time to repair, recover, restore or respond): average time back to normal. Say which one.
- **MTTD** (mean time to detect): average time from failure until someone knows.
- **MTTA** (mean time to acknowledge): average time from alert until a person accepts it.
- **Downtime for a target**: see [The Nines Table](#the-nines-table).
:::

## About This Manual

This quick guide covers the vocabulary and arithmetic of site reliability engineering (SRE): SLIs, SLOs, SLAs, error budgets, burn rates, the nines, composite availability and the failure and repair metrics. It is for platform engineers who also carry SRE work, are on call, own the dashboards and get asked "how reliable is it?" The words in that answer sound alike and mean different things, so the guide gives you definitions and math you can defend. It summarizes the practices those numbers drive and links the manuals that own them, starting with [Observability](/docs/observability/#define-slis-and-slos) for SLI queries and alerts and [Platform Engineering](/docs/platform_engineering/#reliability-basics) for reliability design. For a number now, use the box above and [Uptime Math](#uptime-math). For a first SLO, start at [The Reliability Vocabulary](#the-reliability-vocabulary).

SRE is a practice, not one tool. Definitions and guidelines were checked against the Google SRE book and workbook on 2026-12-13. The deploy section was run with **Sloth v0.16.0** and **promtool** from **Prometheus v3.17.0**, the current releases that day. Every number in a worked example was computed with Python 3.

## SRE Definition and Core Principle

Site reliability engineering is running production systems with software engineering methods. Its central idea: 100 percent reliability is the wrong target. Users cannot tell the difference above some level, and each extra step costs more and slows change. So you pick a target below 100 percent and spend the gap on change.

For example, a checkout service targets 99.9 percent successful requests. Last month it achieved 99.97 percent, so the team ships features at full speed. This month a bad release drops it to 99.85 percent, so the team pauses features and fixes reliability. The numbers make the decision. The figure shows the chain from one measurement to that decision.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/sre-light.svg" alt="How the reliability numbers drive a decision for a checkout service. 1: the load balancer counts checkout requests. 2: the SLI is good events divided by valid events, and it is compared with the SLO, 99.9 percent over 30 days. The SLA in the contract is set looser, at 99.5 percent, so the team acts before it owes credits. 3: the error budget is 1 minus the SLO, 0.1 percent of valid requests; under constant traffic that equals 43.2 minutes of complete outage in 30 days. 4: bad events spend the budget; a burn rate of 14.4 over one hour pages the on-call engineer. With budget left, as at an SLI of 99.97 percent, the team ships features. With the budget spent, as at 99.85 percent, the team stops feature releases and fixes reliability." width="760" height="452" loading="lazy" />
  <img class="fig-d" src="/diagrams/sre-dark.svg" alt="" aria-hidden="true" width="760" height="452" loading="lazy" />
  <figcaption>Notice that the SLO, not the SLA, sets the error budget, and that what is left of the budget decides whether the team ships or fixes. In this example the SLA is set looser so the team reacts long before it owes credits.</figcaption>
</figure>

## The Reliability Vocabulary

Three terms form a chain: you measure an SLI, set an SLO on it, and may promise an SLA based on it.

| Term | Purpose and Scope | Who Sets It | What Happens on a Miss |
| --- | --- | --- | --- |
| SLI | A measurement of what users feel, usually good events / valid events | The team, with product owners | Nothing; it is a measurement |
| SLO | A target for an SLI over a time window | The team that runs the service | The team changes its priorities ([error budget policy](#write-an-error-budget-policy)) |
| SLA | An agreement with users that includes defined consequences | The business, with legal and sales | The agreed consequence applies, often a service credit |

### SLI, SLO and SLA for One Service

All three for one checkout API:

- **SLI:** the share of checkout requests, measured at the load balancer, that return without a server error (HTTP 5xx) in under 2 seconds.
- **SLO:** 99.9 percent of those requests are good, over a rolling 30 days.
- **SLA:** below 99.5 percent in a calendar month, the customer gets a 10 percent service credit.

The SLA is looser here by choice, a common one rather than part of the definition. The SRE book says a tighter internal SLO "gives you room to respond to chronic problems before they become visible externally." The 10 percent credit is this example's contract term. The margin between 99.9 and 99.5 percent is real only when both measure the same way, so compare the measurement point, exclusions and windows as well as the percentages (this SLO uses a rolling window, the SLA a calendar month).

### Measure Availability by Requests, Not Only by Time

**Time-based** availability counts minutes up or down. **Request-based** availability counts events. A **valid event** is a request you are responsible for; health checks and synthetic test traffic are usually excluded.

```text
time-based availability    = uptime / (uptime + downtime)
request-based availability = good events / valid events
```

Request-based is usually better, because it weights each failure by the users it hurt. Take a service averaging 200 requests per second, or 200 x 30 x 86,400 = 518,400,000 requests in 30 days:

| Failure | Time-Based | Request-Based |
| --- | --- | --- |
| Full outage for 20 minutes at night, at 20 requests per second | 1 - 20 / 43,200 = 99.9537% | 20 x 1,200 = 24,000 failed, 99.9954% |
| 2 percent errors for 10 hours at 400 requests per second, health check green | 100% ("up" the whole time) | 0.02 x 400 x 36,000 = 288,000 failed, 99.9444% |

The second failure spent 288,000 / 518,400 = 56 percent of a 99.9 percent budget while time-based availability showed nothing wrong. Use time-based availability only where you cannot count requests.

## Uptime Math

All the numbers follow from a few formulas. This section computes downtime, the error budget, burn rate and the availability of systems built from several parts.

### The Nines Table

"Three nines" is 99.9 percent; "four nines" is 99.99 percent. The table counts time: it gives the unavailable minutes a time-based SLO allows.

```text
allowed downtime (time-based) = (1 - SLO) x minutes in the period
```

A year is 525,600 minutes (365 days), 30 days is 43,200, a week 10,080 and a day 1,440. For 99.9 percent over 30 days, (1 - 0.999) x 43,200 = 43.2 minutes. Every row was computed the same way:

| SLO | Error Budget | Per Year | Per 30 Days | Per Week | Per Day |
| --- | --- | --- | --- | --- | --- |
| 99% | 1% | 3.65 days | 7.2 hours | 1.68 hours | 14.4 minutes |
| 99.5% | 0.5% | 1.83 days | 3.6 hours | 50.4 minutes | 7.2 minutes |
| 99.9% | 0.1% | 8.76 hours | 43.2 minutes | 10.08 minutes | 1.44 minutes |
| 99.95% | 0.05% | 4.38 hours | 21.6 minutes | 5.04 minutes | 43.2 seconds |
| 99.99% | 0.01% | 52.56 minutes | 4.32 minutes | 1.01 minutes | 8.64 seconds |
| 99.999% | 0.001% | 5.26 minutes | 25.92 seconds | 6.05 seconds | 0.86 seconds |

Use it as a reality check. At four nines the month allows 4.32 minutes, so one five-minute manual rollback misses the SLO. At five nines only automation reacts in time.

### Error Budget in Minutes and in Requests

The **error budget** is 1 minus the SLO: the failure you may spend in the window. A time-based SLO counts it in unavailable minutes (the table). A request-based SLO counts it in failed requests, out of the valid requests the window actually carries:

```text
error budget (requests) = (1 - SLO) x valid requests in the window
```

Worked example, 99.9 percent over 30 days at an average of 200 requests per second:

| Quantity | Formula | Result |
| --- | --- | --- |
| Error budget | 1 - 0.999 | 0.001 (0.1 percent) |
| Requests in 30 days | 200 x 30 x 86,400 | 518,400,000 |
| Failed requests allowed | 0.001 x 518,400,000 | 518,400 |
| Full outage allowed, at constant traffic | 0.001 x 43,200 minutes | 43.2 minutes |

The last row holds only when traffic is steady. An outage at a busy hour spends more of a request budget per minute than one at night, as the 20-minute night outage in the previous section shows.

[Run the Error Budget Calculator](#run-the-error-budget-calculator) prints these for any SLO and traffic level.

### Burn Rate

**Burn rate** is how fast you spend the budget compared with spending it evenly. At 1, the budget runs out exactly at the end of the window; at 2, halfway through.

```text
burn rate       = observed error ratio / (1 - SLO)
budget consumed = burn rate x time elapsed / window          (constant traffic)
time to exhaust = window / burn rate                         (full budget, rate persists)
```

The last two lines assume traffic is constant across the window. For actual request-budget accounting, use event counts: budget consumed = bad requests in the interval / ((1 - SLO) x valid requests in the SLO window). A 14.4 burn rate during an hour that carries 1 percent of the month's traffic consumes 14.4 percent of the budget, not 2 percent.

Worked example: a 99.9 percent SLO over 30 days (720 hours), with 1.44 percent errors over the last hour. The burn rate is 0.0144 / 0.001 = 14.4. Check the budget consumed in that hour:

```console
$ python3 -c 'print(f"{14.4 * 1 / 720:.3f} of the budget")'
```

```text
0.020 of the budget
```

At constant traffic, two percent of the month's budget is gone in one hour. If the rate persists and the whole budget was still there, all of it goes in 720 / 14.4 = 50 hours; subtract budget already spent, and remember that old events leave a rolling window as new ones arrive. This is the first paging threshold in the Google SRE workbook chapter "Alerting on SLOs": page when the burn rate exceeds 14.4 over both the last hour and the last 5 minutes. Its other thresholds follow from the same formula and the same constant-traffic normalization: 6 x 6 / 720 = 5 percent (page) and 1 x 72 / 720 = 10 percent (ticket). They remain good starting thresholds for alerting.

A slow burn matters too. A steady 0.5 percent error ratio is a burn rate of 0.005 / 0.001 = 5, so the budget lasts 30 / 5 = 6 days. [Alert on Burn Rate](/docs/observability/#alert-on-burn-rate) gives the Prometheus queries and explains the two windows.

### Composite Availability: Series and Parallel

How parts connect decides the availability of the whole.

**In series**, a request needs every part (load balancer, then API, then database). When the parts fail independently, multiply their availabilities:

```text
series (independent):   A = A1 x A2 x ... x An
parallel (independent): A = 1 - (1 - A1) x (1 - A2) x ... x (1 - An)
```

Two parts at 99.9 percent: 0.999 x 0.999 = 0.998001, about 99.8 percent. Five parts at 99.9 percent: 0.999^5 = 0.99501, about 215.6 minutes of downtime in 30 days, nearly five times the 43.2 minutes of any one part.

**In parallel**, redundant copies serve the same request, which fails only if every copy fails at once. Two replicas at 99 percent:

```console
$ python3 -c 'print(f"{1 - (1 - 0.99) ** 2:.4f}")'
```

```text
0.9999
```

Behind a 99.99 percent load balancer, the series rule applies again: 0.9999 x 0.9999 = 0.9998, or 99.98 percent.

Both formulas assume independent failures. In series, correlation helps: two parts at 99.9 percent that are down in exactly the same minutes give 99.9 percent together, not 99.8 percent, so use joint failure data when parts fail together. In parallel, correlation hurts: replicas on one host, on one bad release, or sharing one database fail together, so count a copy as redundant only in a separate failure domain ([Failure Domains](/docs/platform_engineering/#failure-domains)).

### Your SLO Cannot Beat Your Dependencies

Hard dependencies limit the availability your service can observe. Ten independent hard dependencies at 99.95 percent give 0.9995^10 = 99.50 percent before your own code fails once, so a 99.99 percent SLO on top is out of reach. Multiplying dependency SLO targets is a planning model: targets are not measured availabilities, so the product is an estimate of the ceiling, not proof of it. Lower your SLO, ask the owners for stronger SLOs, or remove the hard dependency: cache results, degrade gracefully (serve the page without recommendations when that service is down), or make the call asynchronous.

## Failure and Repair Metrics

SLOs describe what users feel over a window. The MTTx metrics describe individual failures: how often and how long. You meet them in contracts, hardware datasheets and incident reports.

### MTTF, MTBF, MTTR, MTTD and MTTA

Each metric measures one stretch of the same sequence:

1. The service runs. Operating time between failures averages to MTBF.
2. A failure starts. Time until it is noticed averages to MTTD.
3. An alert reaches a person. Time until they accept it averages to MTTA.
4. Users are served normally again. Time from step 2 to here averages to MTTR, in its most common meaning.

MTTF applies to parts you replace rather than repair, such as disks. MTTD measures your alerting, and MTTA measures your on-call rotation.

### MTTR Has Four Meanings

| Meaning | Clock Stops When | Typical Use |
| --- | --- | --- |
| Mean time to **repair** | The broken part is fixed | Hardware maintenance |
| Mean time to **recover** | The system works again | General operations |
| Mean time to **restore** | Users are served normally | Incident reports, service contracts |
| Mean time to **respond** | A person starts work | On-call and support contracts |

For software services, teams usually mean **restore**: from the start of user impact until users are served normally, even if the fault is not repaired. A rollback restores service in minutes; repairing the bug may take a week. The International Electrotechnical Vocabulary (IEC 60050-192) uses "mean time to restoration." Write the definition beside every MTTR you report: when the clock starts, when it stops, which incidents count.

### Availability From MTBF and MTTR

```text
availability = MTBF / (MTBF + MTTR)
```

Here MTBF is operating time between failures, as IEC 60050-192 defines it. Some datasheets define MTBF as the whole cycle (MTTF + MTTR); then availability is MTTF / MTBF. Check which one you have.

Worked example: a service fails on average every 30 days (MTBF = 720 hours) and takes 2 hours to restore:

```console
$ python3 -c 'print(f"{720 / (720 + 2):.5f}")'
```

```text
0.99723
```

That is 99.72 percent, below a 99.9 percent SLO. Cut restore time to 30 minutes and you get 720 / 720.5 = 0.99931, or 99.93 percent, without preventing one failure. Restoring faster (rollback, failover, feature flags) is often cheaper than failing less.

### Means Hide the Tail

Incident durations are skewed: many short incidents and a few long ones. Ten incidents lasting 10, 12, 15, 18, 20, 22, 25, 30, 35 and 600 minutes have a mean of 787 / 10 = 78.7 minutes, a median of 21 minutes and a worst case of 600. The mean describes no real incident. Report the median and the worst case beside it, and read long incidents one by one.

Trends are worse. The Google report "Incident Metrics in SRE" (Stepan Davidovic, 2021) used Monte Carlo simulation (many random trials) to show that MTTR and similar statistics are poorly suited for decision making or trend analysis: durations vary so much, and teams have so few incidents, that neither mean nor median shows a real trend. If your incident count doubled with the same durations, reliability got worse while MTTR barely moved. Judge improvement with the error budget instead; [Read Incident Trends With Care](/docs/incidents_postmortems/#read-incident-trends-with-care) covers incident counts.

DORA (DevOps Research and Assessment) measures two related numbers for deployments only: **failed deployment recovery time**, which replaced the older "time to restore service" (often quoted as MTTR), and **change fail rate**, the share of deployments that need immediate intervention. [The DORA Metrics](/docs/software_teams/#the-dora-metrics) owns their definitions.

## Deploy SLO Rules and a Calculator

SRE has no single tool to install, so Helm, Kubernetes manifests and Docker Compose do not apply. You deploy two artifacts: an SLO written as code that generates Prometheus rules, and a calculator. You need Docker and Python 3. Nothing here touches a cluster.

### Generate Burn-Rate Rules With Sloth

[Sloth](https://sloth.dev/) turns a short SLO specification into the multiwindow, multi-burn-rate rules from [Alert on Burn Rate](/docs/observability/#alert-on-burn-rate). This lab implements the availability half of the checkout SLI only: it counts status codes, not the 2-second latency limit. Cover latency with a second SLO built on the request duration histogram buckets. Save this as `slo-checkout.sloth.yaml`:

```yaml
version: "prometheus/v1"
service: "checkout"
labels:
  owner: "payments-team"
slos:
  # Availability only: 99.9 percent of checkout requests succeed over the default 30-day window.
  - name: "requests-availability"
    objective: 99.9
    description: "Checkout requests that do not fail with a server error or throttling."
    sli:
      events:
        # Bad events: server errors (5xx) and throttling (429). Other 4xx codes count as good here;
        # classify each code your service returns. The "or 0 *" branch reports zero errors while
        # requests arrive but no error series exists yet; with no requests at all it stays empty.
        error_query: |
          sum(rate(http_requests_total{job="checkout",code=~"5..|429"}[{{.window}}]))
          or
          0 * sum(rate(http_requests_total{job="checkout"}[{{.window}}]))
        # Valid events: every request to the checkout job, the same traffic as the error query.
        total_query: sum(rate(http_requests_total{job="checkout"}[{{.window}}]))
    alerting:
      name: CheckoutAvailability
      annotations:
        summary: "Checkout is spending its error budget too fast"
        runbook_url: "https://runbooks.example.org/checkout/error-budget"
      page_alert:
        labels:
          severity: page
      ticket_alert:
        labels:
          severity: ticket
```

Generate the rules with the Sloth container, from the directory that holds the file:

```console
$ docker run --rm -v "$PWD":/work -w /work ghcr.io/slok/sloth:v0.16.0 \
    generate -i slo-checkout.sloth.yaml -o checkout-rules.yaml
```

Many clients create the error series only when the first error happens. Without the `or 0 *` branch, the error query returns nothing until then, and the division produces no SLI sample instead of a zero error ratio. The branch borrows its labels from the total-request query, so missing telemetry still shows up as a missing SLI rather than a healthy one. Unit-test four cases before you rely on the rules: successful traffic with no error series, real errors, zero traffic, and a failed scrape.

The output holds eight error-ratio recording rules, seven metadata rules (budget, burn rate, budget remaining) and two alerts. The page alert uses the workbook's 14.4 and 6 thresholds; the ticket alert fires at 3 times over 1 day or 1 time over 3 days. Change the specification and regenerate rather than editing the output.

Check the result with `promtool` from the Prometheus image:

```console
$ docker run --rm -v "$PWD":/work -w /work --entrypoint promtool prom/prometheus:v3.17.0 check rules checkout-rules.yaml
```

```text
Checking checkout-rules.yaml
  SUCCESS: 17 rules found
```

Load the file through `rule_files` and unit-test it as [Test Rules With `promtool`](/docs/prometheus/#test-rules-with-promtool) shows. With the Prometheus Operator, Sloth reads a `PrometheusServiceLevel` resource and writes `PrometheusRule` objects. [OpenSLO](https://openslo.com/) is a vendor-neutral SLO format (stable version v1); Sloth reads only its older `v1alpha` form, without alerts.

### Run the Error Budget Calculator

This script prints the time-based downtime allowed for any SLO and, given an average request rate, the failed requests allowed in 30 days. It rejects inputs that are not finite numbers, an SLO outside 0 to 100, and a request rate of zero or less: with no traffic there is nothing to measure a request-based SLO against. Save it as `slo_calc.py`:

```python
#!/usr/bin/env python3
"""Usage: python3 slo_calc.py <slo-percent> [requests-per-second]"""
import math
import sys

PERIODS = {"year": 525_600, "30 days": 43_200, "week": 10_080, "day": 1_440}  # minutes


def number(text, name):
    try:
        value = float(text)
    except ValueError:
        sys.exit(f"{name} must be a number, got {text!r}")
    if not math.isfinite(value):
        sys.exit(f"{name} must be a finite number, got {text!r}")
    return value


if len(sys.argv) not in (2, 3):
    sys.exit(__doc__)
slo = number(sys.argv[1], "SLO")
if not 0 < slo < 100:
    sys.exit("SLO must be between 0 and 100, exclusive")
rps = number(sys.argv[2], "requests per second") if len(sys.argv) == 3 else None
if rps is not None and rps <= 0:
    sys.exit("requests per second must be above 0; with no traffic there is no request-based measurement")
budget = 1 - slo / 100
print(f"error budget: {budget:.4%}")
for name, minutes in PERIODS.items():
    print(f"time-based downtime per {name}: {budget * minutes:.2f} min ({budget * minutes * 60:,.1f} s)")
if rps is not None:
    requests = rps * 30 * 86_400
    print(f"failed requests allowed in 30 days: {budget * requests:,.0f} of {requests:,.0f}")
```

Run it for 99.9 percent at 200 requests per second:

```console
$ python3 slo_calc.py 99.9 200
```

```text
error budget: 0.1000%
time-based downtime per year: 525.60 min (31,536.0 s)
time-based downtime per 30 days: 43.20 min (2,592.0 s)
time-based downtime per week: 10.08 min (604.8 s)
time-based downtime per day: 1.44 min (86.4 s)
failed requests allowed in 30 days: 518,400 of 518,400,000
```

Treat both as a lab starting point. In production, keep SLO specifications in the service's repository, generate and check rules in CI (continuous integration), and route `page` and `ticket` through Alertmanager as [Alertmanager Routing](/docs/prometheus/#alertmanager-routing) shows.

## Put SLOs to Work

The numbers matter only when they change what the team does. Each practice gets a short summary and a link to the manual that owns it.

### Choose SLOs People Use

- **Start from user journeys** ("sign in", "pay"), one to three SLIs each.
- **Measure at the edge closest to users** ([Define SLIs and SLOs](/docs/observability/#define-slis-and-slos)).
- **Set targets from history and need.** The SRE workbook says current performance "can be a good place to start," then asks whether users would notice the difference.
- **Use a rolling window for alerting.** The workbook calls a four-week rolling window "a good general-purpose interval"; calendar windows fit business reporting and SLAs.
- **Review monthly at first**, then quarterly.
- **Price each extra nine.** The SRE book notes an increment of reliability "may cost 100x more than the previous increment," and a user on a 99 percent reliable phone cannot tell 99.99 from 99.999 percent.

### Write an Error Budget Policy

An **error budget policy** says, in advance, what happens when the budget runs out. The SRE workbook's example halts "all changes and releases other than P0 issues or security fixes" (P0 is the highest priority) until the service is back within its SLO. A short template:

```text
Error budget policy: checkout
SLO: 99.9 percent of requests succeed, rolling 30 days.
Signed by: team lead, product owner, engineering manager.

Budget remains: releases follow the normal process.
Budget spent:   feature releases stop; security fixes and SLO fixes continue;
                reliability work from postmortems goes first;
                releases resume when the 30-day SLI is above 99.9 percent.
One incident over 20 percent of budget: postmortem with a high-priority action item.
Exceptions:     cause outside the team's control (provider outage, load test),
                agreed by team lead and product owner.
Disputes:       <named decision maker> decides within two working days.
Review:         every quarter.
```

To keep it from becoming a fight, get product owners to sign it, show the budget on a dashboard both sides read ([Design Dashboards for Incidents](/docs/grafana/#design-dashboards-for-incidents)), and treat a spent budget as data, not blame.

### Cap Toil

**Toil**, in the SRE book's words, is work that is "manual, repetitive, automatable, tactical, devoid of enduring value, and that scales linearly as a service grows." The book's goal keeps it "below 50% of each SRE's time." Log toil for two weeks (date, task, minutes, trigger, could a script do it), sort by total minutes, and automate from the top. [Toil and the Operations Ceiling](/docs/platform_engineering/#toil-and-the-operations-ceiling) has more. If other teams start sending all their operations work to SRE, the log is your evidence for handing it back.

### Keep On-Call Sustainable

The SRE book's limits: at most 25 percent of an SRE's time on call, and at most 2 incidents per 12-hour shift (each takes about 6 hours with follow-up). Its example rotation keeps a primary and a secondary on call at all times with week-long shifts, so one site needs at least eight engineers to hold each person's on-call share to 25 percent. For two sites it recommends at least six per site, which also keeps each team large enough to stay practiced. Model your own roles, shift coverage, leave, handovers and workload before adopting those numbers. A two-site follow-the-sun rotation, where each site covers its daytime, removes night shifts only when the sites' time zones and staffed hours together cover the whole day.

- Every page needs an action ([Design Alerts People Can Act On](/docs/observability/#design-alerts-people-can-act-on)).
- Set a page budget, such as two per shift, and review any week over it.
- Hand off in writing: open issues, silences, anything likely to page.
- Review on-call health monthly: pages per shift, night pages, pages with no action.

[Run an Incident](/docs/incidents_postmortems/#run-an-incident) owns what happens once a page becomes an incident.

### Pass a Production Readiness Review

A **production readiness review** (PRR), from the SRE book, checks that a service can be operated before anyone accepts its pages. It passes when every item is true:

- [ ] SLIs and SLOs are defined, with an owner who reviews them.
- [ ] A dashboard shows the SLO, the remaining budget and the golden signals (latency, traffic, errors, saturation).
- [ ] Paging alerts are tied to SLO burn rate, each with a runbook link.
- [ ] Runbooks for known failures were tested by someone other than the author.
- [ ] A capacity plan covers growth and losing one node or zone ([Growth and Headroom](/docs/capacity_math/#growth-and-headroom)), and autoscaling limits are known ([the Cluster Autoscaling manual](/docs/cluster_autoscaling/)).
- [ ] A restore from backup was tested and timed ([Testing Restores on a Schedule](/docs/backup_recovery/#testing-restores-on-a-schedule)).
- [ ] A rollback was run in staging.
- [ ] Every dependency is listed with its SLO and failure behavior.
- [ ] On-call engineers are trained and have access.

### Test Reliability on Purpose

- **Load tests**, with a tool such as k6 from Grafana Labs, find the breaking point before users do.
- **Chaos experiments** break part of a system on purpose: define the steady state (SLI above the SLO), state a hypothesis ("losing one replica does not move the SLI"), limit the blast area to one namespace, set abort conditions, and start in staging. Chaos Mesh and LitmusChaos are both incubating projects of the CNCF (Cloud Native Computing Foundation); [Observability and Chaos](/docs/cncf_landscape/#observability-and-chaos) compares them.
- **Game days** rehearse a failure scenario and the incident process as a team.
- **Disaster recovery drills** restore onto clean infrastructure and measure recovery against the RTO (recovery time objective); see [RPO and RTO](/docs/backup_recovery/#rpo-and-rto).

### Release Safely

The SRE workbook's example policy attributes "roughly 70%" of outages to changes. A **canary** sends a change to a small share of traffic first. **Progressive delivery** widens it step by step while metrics stay healthy and rolls back when they do not. A **feature flag** turns a feature off without a deploy. [Stage 9: Verify in Production](/docs/golden_path/#stage-9-verify-in-production) and [Stage 10: Roll Back](/docs/golden_path/#stage-10-roll-back) show the mechanics; [Roll Out and Roll Back a Change](/docs/kubernetes/#roll-out-and-roll-back-a-change) covers the Kubernetes commands.

### Work With Product Teams

The SRE book describes three engagement models: a PRR before SRE takes over a service, early engagement during design, and shared frameworks that make services production-ready by default; platform teams usually work through the third, the [golden path](/docs/golden_path/). Keep a reliability roadmap fed by postmortem action items and the toil log. Report SLO compliance and budget spent to leadership, not raw uptime: "met its SLO in 11 of 12 weeks, spent 40 percent of its budget, mostly on one release" leads to a decision.

## Failure Modes and Fixes

Each entry gives the cause, a check that tells causes apart, and the fix. For a live outage, use [the Platform Triage manual](/docs/platform_triage/).

### The Pager Never Stops

Usual causes: alerts on causes (CPU, one pod restart) instead of user symptoms, thresholds with no `for` duration (the time a condition must hold before the alert fires), or several alerts per outage. Find the alert names with the most firing samples over 30 days:

```text
topk(10, sum by (alertname) (count_over_time(ALERTS{alertstate="firing"}[30d])))
```

The query counts samples, so it favors long-lived alerts and alerts that fire on many instances; it does not count pages. To measure pager noise, count the notification or incident records in your paging tool, with an explicit rule for deduplication, and track duration separately. Demote alerts that led to no action, and replace raw thresholds with burn-rate alerts. [Pages Nobody Acts On](/docs/observability/#pages-nobody-acts-on) has the procedure.

### SLA Penalties Hit While the SLO Was Green

The SLA and the SLO measured different things: time against requests, a calendar month against a rolling window, or the customer's side against yours. Put the SLA wording beside the SLI query and compare window, event definition and measurement point. Add an SLI that matches the contract, and keep the internal SLO tighter.

### The 99.99 Target Is Missed Every Month

The dependencies cannot support it. Estimate the ceiling by multiplying the availability of every hard dependency in the request path, which assumes they fail independently:

```console
$ python3 -c 'print(f"{0.9995 ** 10:.4%}")'
```

```text
99.5011%
```

If the product is below your SLO, lower the SLO or remove hard dependencies ([Your SLO Cannot Beat Your Dependencies](#your-slo-cannot-beat-your-dependencies)).

### MTTR Improved but Users Are Angrier

Many short incidents pulled the mean down while long ones hurt users, or the definition changed. Compare budget spent per period: if it rose, users had a worse period whatever MTTR says. Report budget spent, and write the MTTR definition beside the number ([Means Hide the Tail](#means-hide-the-tail)).

### The Error Budget Runs Out and Nothing Changes

No signed policy exists, or the SLO is wrong. Check whether a written policy exists and who approved it, then compare the SLO with three months of the SLI. Write the policy with the product owner ([Write an Error Budget Policy](#write-an-error-budget-policy)), and either fix reliability or set an SLO the team will defend.

## Quick Reference

The vocabulary is in the box at the top of this page, and allowed downtime for common targets is in [The Nines Table](#the-nines-table). The formulas, with their assumptions:

```text
allowed downtime (time-based) = (1 - SLO) x minutes in period
error budget (requests)       = (1 - SLO) x valid requests in window
burn rate                     = observed error ratio / (1 - SLO)
budget consumed               = burn rate x time elapsed / window   (constant traffic)
budget consumed (counted)     = bad requests in interval / ((1 - SLO) x valid requests in window)
series availability           = A1 x A2 x ... x An                     (independent failures)
parallel availability         = 1 - (1 - A1) x ... x (1 - An)          (independent failures)
availability                  = MTBF / (MTBF + MTTR)
page alerts (30 days)         = 14.4x over 1h and 5m; 6x over 6h and 30m
ticket alert (30 days)        = 1x over 3d and 6h
```

## Sources

- [Google SRE book, Service Level Objectives](https://sre.google/sre-book/service-level-objectives/): SLI, SLO and SLA definitions; the tighter internal SLO.
- [Google SRE book, Embracing Risk](https://sre.google/sre-book/embracing-risk/): time and request availability, the cost of each nine, error budgets.
- [Google SRE book, Eliminating Toil](https://sre.google/sre-book/eliminating-toil/): the toil definition and the 50 percent goal.
- [Google SRE book, Being On-Call](https://sre.google/sre-book/being-on-call/): the 25 percent limit, 2 incidents per shift, rotation sizes, follow the sun.
- [Google SRE book, The Evolving SRE Engagement Model](https://sre.google/sre-book/evolving-sre-engagement-model/): the production readiness review and the three engagement models.
- [Google SRE workbook, Implementing SLOs](https://sre.google/workbook/implementing-slos/): good events over total events, rolling windows, starting from current performance, review cadence.
- [Google SRE workbook, Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/): burn rate and the 14.4, 6 and 1 thresholds with 2, 5 and 10 percent of budget.
- [Google SRE workbook, Example Error Budget Policy](https://sre.google/workbook/error-budget-policy/): the release halt, the 20 percent rule, and the share of outages from changes.
- [Incident Metrics in SRE](https://sre.google/resources/practices-and-processes/incident-metrics-in-sre/) (Stepan Davidovic, O'Reilly, 2021): skewed incident durations and why MTTx statistics mislead.
- [IEC 60050-192, International Electrotechnical Vocabulary: Dependability](https://electropedia.org/iev/iev.nsf/IEVref_xref/en:192-07-23): mean time to restoration, MTBF for repairable items, MTTF.
- [DORA, Software delivery performance metrics](https://dora.dev/guides/dora-metrics/): failed deployment recovery time and change fail rate.
- [Sloth documentation](https://sloth.dev/) and [Sloth v0.16.0 release](https://github.com/slok/sloth/releases/tag/v0.16.0): the spec, container image, default windows and OpenSLO limits.
- [OpenSLO](https://openslo.com/): the vendor-neutral SLO specification, stable version v1.
- [Prometheus, Operators](https://prometheus.io/docs/prometheus/latest/querying/operators/): the `or` operator and label matching behind the zero-error branch of the error query.
- [Prometheus, Functions](https://prometheus.io/docs/prometheus/latest/querying/functions/): `count_over_time` counts samples in the interval.
- [Prometheus v3.17.0 release](https://github.com/prometheus/prometheus/releases/tag/v3.17.0): the `promtool` that checked the generated rules.
- [CNCF, Chaos Mesh](https://www.cncf.io/projects/chaosmesh/) and [CNCF, Litmus](https://www.cncf.io/projects/litmus/): both at the incubating maturity level.
