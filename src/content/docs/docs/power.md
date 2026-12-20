---
title: "Power Field Manual"
description: "Read a power label, budget a kit's power and cooling for any country, size a UPS and its runtime, keep running on generators and dirty power, shut hosts down cleanly with NUT, watch UPS health in Prometheus, and ship batteries within the rules."
sidebar:
  label: "Power"
  order: 42
---

Download the [Power PDF](/field-manuals/power.pdf) for offline use, the [EPUB](/field-manuals/epub/power.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#power-field-manual).

## About This Manual

This manual covers electrical power for computers outside a well-run data center: edge sites, field deployments, small server rooms and kits shipped between countries, from power units and plugs to UPS sizing, generators, coordinated shutdown with Network UPS Tools (NUT), UPS monitoring and shipping batteries. It leaves out building wiring and three-phase design (an electrician's work), small-board power and watchdogs ([the Edge Hardware manual](/docs/edge_hardware/)), power control through a server's baseboard management controller (BMC) ([the Servers and Out-of-Band Management manual](/docs/servers_oob/)) and Prometheus itself ([the Prometheus manual](/docs/prometheus/)). It is for platform engineers who run hardware where power is unreliable or unfamiliar; [the Linux and systemd manual](/docs/linux_systemd/) covers the service management the shutdown sections assume. If power is failing now, start at [First Moves in a Power Event](#first-moves-in-a-power-event). To plan a kit, read [Budget a Kit](#budget-a-kit) and [Choose and Size a UPS](#choose-and-size-a-ups). To make hosts shut down on their own before the battery runs out, read [Shut Down and Recover in Order](#shut-down-and-recover-in-order), then [Deploy NUT and Power Monitoring](#deploy-nut-and-power-monitoring).

Every command, configuration key, default and shipping limit was checked against official sources on 2026-12-12. It was written against **Network UPS Tools 2.8.5** (released 2026-04-03), the Prometheus exporter **nut_exporter 3.3.0** (released 2026-05-15, image `ghcr.io/druggeri/nut_exporter:3.3.0`) with its Helm chart **nut-exporter 1.0.1**, and the **67th edition (2026) of the IATA Dangerous Goods Regulations**. Neither NUT nor the exporter is a CNCF (Cloud Native Computing Foundation) project. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

:::caution
You are not an electrician, and this manual does not make you one. Anything behind a wall plate, inside a breaker panel, UPS or generator, or wired to a battery bank larger than a portable unit is work for a qualified electrician under local code. This manual teaches you to plan, measure, plug in and monitor safely, and to know when to call one.
:::

## Purpose and Scope

Every computer turns electrical energy into computation and heat. Between the wall and the processor sits a chain: the utility or a generator, a breaker, a socket, a cord, often a UPS (uninterruptible power supply, a battery that carries the load through an outage) and a PDU (power distribution unit, a rack power strip), and the power supply unit (PSU) in each device, which turns alternating current (AC) into the low-voltage direct current (DC) the electronics use. A failure anywhere in the chain stops the machine, and an abrupt stop can corrupt a filesystem, a database or a cluster's quorum (the majority of members a cluster needs to keep working).

In the field, the grid browns out (sags below normal voltage), a generator drifts off frequency, a breaker trips when ten servers start at once, a UPS battery loses capacity with age until it cannot carry the load, or a kit built for one country is plugged into another. Each has a cheap fix if you plan for it and an expensive one if you discover it on site.

The rest of this manual builds on four ideas:

| Idea | Plain Meaning | Example |
| --- | --- | --- |
| Power is a budget | Devices draw watts; circuits, UPSes and generators each supply a limited number. | A 15 A circuit at 120 V cannot run a 2,000 W rack. |
| Heat equals power | Every watt drawn becomes heat the room must remove. | A rack drawing 1,500 W is a 1,500 W heater. |
| Batteries buy time, not uptime | A UPS gives minutes: enough to carry the load through dips and shut down cleanly. | A 15-minute UPS does not survive a 2-hour outage. |
| Shutdown and recovery are designed | Hosts stop in order before the battery dies and start in order when power returns. | Storage stops after the workloads that write to it, and starts before them. |

## First Moves in a Power Event

When power goes wrong, a few decisions matter in the first minutes. This table gives them in order of urgency, each with the section that explains it.

| You See | First Move | Read Next |
| --- | --- | --- |
| Smoke, a burning smell, a hot cord or plug | Cut power at the source if it is safe to reach. Do not touch damaged equipment. Call an electrician. | [Distribute Power in the Rack](#distribute-power-in-the-rack) |
| The UPS is beeping | Check its status: `upsc <ups>@localhost ups.status`. `OB` means on battery, `OVER` means overloaded. | [The UPS Shows Overload](#the-ups-shows-overload) |
| On battery with no generator coming | Shut down what you do not need, workloads first, so the battery lasts for what matters. Do not wait for the low-battery alarm. | [Shut Down and Recover in Order](#shut-down-and-recover-in-order) |
| The generator has started | Watch whether the UPS returns to line power and stays there. If it keeps switching back to battery, the generator's power is too rough for it. | [The Generator Keeps Sending the UPS to Battery](#the-generator-keeps-sending-the-ups-to-battery) |
| Power came back after an outage | Confirm every host powered on. Start network, then storage, then workloads. | [Hosts Stay Off After Power Returns](#hosts-stay-off-after-power-returns) |
| A breaker tripped as the rack powered up | Do not reset it again and again. Start devices a few at a time. | [A Breaker Trips When the Rack Powers Up](#a-breaker-trips-when-the-rack-powers-up) |
| You are packing a kit for another country | Read the input rating on every power supply, pack local cords, and check battery shipping limits. | [Power Around the World](#power-around-the-world) |

## Power Basics in Plain Terms

Every later section uses a handful of units, defined here once.

- **Volts (V)** measure electrical pressure. Mains power is 100 V to 240 V depending on the country.
- **Amps (A)** measure current, how much electricity flows. Breakers, cords and sockets are rated in amps, and exceeding the rating heats the copper.
- **Watts (W)** measure real power: the rate a device uses energy and turns it into work and heat.
- **Volt-amperes (VA)** measure apparent power, volts multiplied by amps. In alternating current, voltage and current do not always rise and fall together, so VA can exceed W.
- **Power factor (PF)** is W divided by VA, between 0 and 1. A supply with active power factor correction (active PFC), a circuit that keeps the current in step with the voltage, keeps it near 1; the 80 PLUS efficiency program requires 0.9 or higher.
- **Watt-hours (Wh) and kilowatt-hours (kWh)** measure energy, power multiplied by time. Batteries are rated in Wh, utility bills in kWh.
- **Amp-hours (Ah)** measure the charge a battery holds, current multiplied by time. Multiply Ah by the battery's voltage to get Wh.
- **Hertz (Hz)** measures complete cycles per second. Mains supplies run at 50 or 60 Hz, and the current changes direction twice in each cycle.

For single-phase power:

```text
VA = V x A
W  = V x A x PF
PF = W / VA
Wh = W x hours
```

**Worked example.** A server's power supply label reads `100-240V~ 50/60Hz 7.4-3.7A`. Through a plug-in power meter on a 230 V socket, it shows 1.6 A, 350 W and 368 VA. Its power factor is 350 / 368 = 0.95. Running all day, it uses 350 W x 24 h = 8.4 kWh. The label's 3.7 A is the supply's maximum input current, not what this server draws today.

Three-phase power, common in larger rooms, uses different arithmetic and safety rules; have an electrician size it.

## Power Around the World

A kit that works in one country can fail, or burn, in another. This section covers what changes at the border.

### Voltage, Frequency and Plugs

The world splits into two voltage families: 100 V to 127 V (North America, Japan and a few others) and 220 V to 240 V (most of the rest). IEC 60038, the International Electrotechnical Commission (IEC) standard for nominal voltages, sets 230 V for most low-voltage systems. Frequency is 60 Hz in the Americas and parts of Asia and 50 Hz in most other places; Japan uses 50 Hz in the east and 60 Hz in the west. North American server rooms also offer 208 V or 240 V circuits, where server supplies draw less current and run slightly more efficiently.

Wall sockets differ by country. IEC TR 60083 documents the plug systems standardized in IEC member countries, and engineers name them by letter, Type A through Type N. The device end is universal: IEC 60320 standardizes the couplers between a cord and a device, up to 250 V and 16 A.

| Connector | Rating Under IEC 60320 | Typical Use |
| --- | --- | --- |
| C13 cord into C14 inlet | 10 A | Servers, switches, monitors |
| C19 cord into C20 inlet | 16 A | High-power and GPU servers, PDU inputs |
| C14 to C13 jumper | 10 A | From a PDU outlet to a device |
| C5 or C7 | 2.5 A | Laptop bricks and small adapters |

North American listings often rate the same connectors higher (C13 up to 15 A, C19 up to 20 A); use the lowest rating among cord, connector and socket. Because the device end is universal, moving a server between countries usually means changing only the cord.

| Region or Country | Nominal Voltage | Frequency | Common Socket Types |
| --- | --- | --- | --- |
| United States, Canada | 120 V (208 V and 240 V in server rooms) | 60 Hz | A, B |
| Japan | 100 V | 50 Hz east, 60 Hz west | A, B |
| Most of continental Europe | 230 V | 50 Hz | C, F (E in France and Belgium) |
| United Kingdom, Ireland | 230 V | 50 Hz | G |
| Australia, New Zealand | 230 V | 50 Hz | I |
| China | 220 V | 50 Hz | A, C, I |
| India | 230 V | 50 Hz | C, D, M |
| Brazil | 127 V or 220 V, by city | 60 Hz | C, N |
| South Korea | 220 V | 60 Hz | C, F |

Treat this table as a planning start. Voltage and sockets vary within some countries and between buildings, so ask for a photo of the actual sockets and PDU labels before you ship.

### Auto-Ranging Supplies, Transformers and Adapters

Read the input line on every power supply before you pack. `100-240V~ 50/60Hz` marks an **auto-ranging** supply that accepts either family and frequency and needs only the right cord. Almost all server, switch and laptop supplies are auto-ranging. A single voltage, such as `120V~ 60Hz`, marks **fixed-voltage** gear: some small UPSes, monitors, chargers, fans and older appliances.

A **plug adapter** changes only the plug's shape, never the voltage: a 120 V-only device on a 230 V socket gets nearly double its rated voltage and usually dies within seconds. A **step-up or step-down transformer** changes voltage but not frequency; rate it well above the load in VA. The safer fix is to replace fixed-voltage gear with a local or auto-ranging equivalent, and buy a UPS for the destination's voltage.

## Budget a Kit

Before a kit ships you need two numbers: the most it can draw at once, which sizes circuits, UPS and generator, and what it draws most of the time, which sets runtime, cooling and energy.

### Measure Real Draw, Not the Nameplate

The **nameplate** on the label is a ceiling, not a forecast: a server with two 800 W supplies does not draw 1,600 W, because redundant supplies share the load. Measure each device idle and under its heaviest realistic load:

- A **plug-in power meter** reads W, VA, PF and accumulated kWh for any device. Pack one.
- A **metered PDU** shows the total current on a feed.
- The **BMC** (baseboard management controller, the out-of-band computer on a server's motherboard) reports the server's own draw. [The Servers and Out-of-Band Management manual](/docs/servers_oob/) covers connecting to it.

Read a server's power over IPMI (Intelligent Platform Management Interface, the older BMC protocol) with its DCMI (Data Center Manageability Interface) extension. The `-E` option reads the BMC password from the `IPMI_PASSWORD` environment variable, so the password stays out of your shell history:

```console
$ ipmitool -I lanplus -H <bmc-address> -U <bmc-user> -E dcmi power reading
```

The `Instantaneous power reading` line in the output is the current draw in watts. Redfish is the newer REST API for BMCs, published by the DMTF (Distributed Management Task Force). Over Redfish, current BMCs report the draw as `PowerWatts` in the chassis's `EnvironmentMetrics` resource:

```console
$ curl -s --cacert bmc-ca.pem -u <bmc-user> https://<bmc-address>/redfish/v1/Chassis/<chassis-id>/EnvironmentMetrics | jq '.PowerWatts.Reading'
```

Older BMCs offer only the deprecated `Power` resource, where the number is `PowerControl[0].PowerConsumedWatts`.

### Inrush and the 80 Percent Rule

When a power supply connects, it charges its input capacitors and for a few milliseconds draws far more than its running current. This short surge is called **inrush**. Twenty servers starting together when power returns can trip a breaker. Under IEC 60898-1, the standard for household circuit breakers, a Type B breaker trips instantly at 3 to 5 times its rating, Type C at 5 to 10 times and Type D at 10 to 20 times. Sites with many supplies on one circuit need staggered startup, covered in [Shut Down and Recover in Order](#shut-down-and-recover-in-order).

A breaker is not meant to carry its full rating all day. In North America the National Electrical Code (NFPA 70) sizes circuits at 125 percent of any continuous load (one lasting three hours or more), so a continuous load may use only 80 percent of the breaker rating. Servers are continuous loads. Use 80 percent as your planning limit everywhere unless a local electrician gives you another number.

| Circuit | Raw Capacity | 80 Percent Planning Limit |
| --- | --- | --- |
| 120 V, 15 A | 1,800 VA | 1,440 VA |
| 120 V, 20 A | 2,400 VA | 1,920 VA |
| 208 V, 30 A | 6,240 VA | 4,992 VA |
| 230 V, 10 A | 2,300 VA | 1,840 VA |
| 230 V, 16 A | 3,680 VA | 2,944 VA |

### The Power Budget Is the Cooling Budget

All the power a device draws becomes heat. Air conditioners are rated in BTU (British thermal units) per hour. One watt is 3.412 BTU per hour, and one "ton" of cooling is 12,000 BTU per hour, about 3.5 kW. A sealed cabinet, small room or vehicle has a cooling limit the same way a circuit has a current limit. [The Edge Hardware manual](/docs/edge_hardware/) covers thermal throttling in small devices.

**Worked example.** A kit has three servers, a switch and a router, measured under heavy load at 400 W per server, 60 W and 20 W:

```text
Peak power       = 3 x 400 W + 60 W + 20 W       = 1,280 W
Apparent power   = 1,280 W / 0.95 (measured PF)  = about 1,350 VA
Current at 120 V = 1,350 VA / 120 V              = about 11.2 A
Current at 230 V = 1,350 VA / 230 V              = about 5.9 A
Heat             = 1,280 W x 3.412               = about 4,370 BTU/h (0.36 ton)
Energy per day at a typical 900 W = 0.9 kW x 24 h = 21.6 kWh
```

On a 120 V, 15 A circuit, 1,350 VA fits the 1,440 VA planning limit with almost no room to grow; on a 230 V, 16 A circuit it uses under half. To roll these totals up across many racks, see [the Capacity Math manual](/docs/capacity_math/).

## Choose and Size a UPS

A UPS keeps devices running through short dips and gives them time to shut down cleanly in long outages. This section covers the designs, sizing, runtime, batteries and testing.

### The Three UPS Designs

Every design has an **inverter**, the part that turns battery DC back into AC. IEC 62040-3, the UPS performance standard, classifies UPSes by how much of the input's behavior reaches the load:

| Design | IEC 62040-3 Class | How It Works | Choose It For |
| --- | --- | --- | --- |
| Standby (offline) | VFD: output follows input voltage and frequency | The load runs on filtered mains; a relay switches it to the inverter when mains fails. | A modem or a single small device |
| Line-interactive | VI: voltage regulated, frequency follows input | Adds an autotransformer that boosts low and trims high voltage without the battery. | Small racks on a reasonably clean grid |
| Online double-conversion | VFI: output independent of input voltage and frequency | Converts all input to DC and back to AC continuously, so there is no switchover. | Generators, dirty power, anything critical |

Standby and line-interactive units switch over in a few milliseconds, which most power supplies tolerate. An online unit isolates the load from drift and noise, at higher cost and heat. Many online units also offer an "eco" mode that bypasses the conversion to save energy, which passes generator drift straight to the load; turn it off on generator power. Buy "pure sine wave" output, for the reason in [Survive Generators and Dirty Power](#survive-generators-and-dirty-power).

### Size It in Both W and VA

A UPS has two ratings, for example 1500 VA / 1350 W, and the load must fit under both. Cheaper units often rate far fewer watts than VA, such as 1500 VA / 900 W. The worked example's kit, 1,280 W and 1,350 VA, fits the first unit and overloads the second, though both say "1500 VA" on the box. Keep the steady load at or below about 80 percent of the watt rating, so inrush and growth do not overload it.

Many UPSes have battery-backed outlets and surge-only outlets. Gear on a surge-only outlet loses power the instant mains fails, so label which is which.

### Estimate Runtime

The vendor's runtime chart, measured for that model at each load, is the authority. Use this estimate to check it:

```text
Battery energy (Wh) = battery voltage x capacity (Ah) x number of batteries
Runtime (hours)     = battery Wh x usable fraction x inverter efficiency / load W
```

**Worked example.** A UPS holds two 12 V, 9 Ah lead-acid batteries: 12 x 9 x 2 = 216 Wh. A lead-acid battery's Ah rating is measured over a slow 20-hour discharge, and it delivers much less at a UPS's fast rate; assume a usable fraction of 0.6 and an inverter efficiency of 0.90, and take real figures from the battery's constant-power table. For a 400 W load:

```text
Runtime = 216 Wh x 0.6 x 0.90 / 400 W = 0.29 hours, about 17 minutes
```

For lead-acid, halving the load usually more than doubles the runtime. Measure the real runtime once in a planned test and compare it with what NUT reports as `battery.runtime`.

### Battery Chemistry and Aging

Most UPSes use **VRLA** (valve-regulated lead-acid) batteries: sealed, cheap and tolerant of constant charging. Schneider Electric gives its VRLA batteries a 3 to 5 year forecast life at 25 degrees Celsius (25 C), and its guideline is that life halves for every 8.3 C above that: a battery good for 4 years at 25 C lasts about 2 years at 33 C. The inside of a UPS is warmer than the room.

**Lithium iron phosphate (LiFePO4)** batteries are lighter, tolerate more cycles and usually carry a longer rated life, but cost more, often refuse to charge below freezing, and are dangerous goods to ship.

Record each battery's install date, and replace on the vendor's schedule or when the UPS reports `RB` (replace battery), whichever comes first.

### Test the Battery

A self-test briefly runs the load on battery and reports whether it held. Run one after installing or moving a UPS and on a schedule. With NUT installed, list the commands your UPS supports:

```console
$ upscmd -l rack-ups@localhost
```

Start a quick test as a NUT user allowed instant commands (`upsadmin` in [Deploy NUT and Power Monitoring](#deploy-nut-and-power-monitoring)):

```console
$ upscmd -u upsadmin rack-ups@localhost test.battery.start.quick
```

Read the result when it finishes:

```console
$ upsc rack-ups@localhost ups.test.result
```

A deep test (`test.battery.start.deep`) discharges the battery further than a quick test and leaves little reserve until it recharges, so run it only in a maintenance window. It is not a universal runtime calibration command: NUT names runtime calibration separately as `calibrate.start`, and what each command does depends on the driver and the UPS. Check the `upscmd -l` list above for the commands your UPS supports, follow the manufacturer's calibration procedure, and confirm what it changes before you rely on the runtime estimate.

## Survive Generators and Dirty Power

Grid power at many field sites, and nearly all generator power, is "dirty": voltage that sags and surges, frequency that wanders, and spikes from motors. This section explains what each does to computers.

| Problem | What Happens | Protection |
| --- | --- | --- |
| Brownout | Supplies draw more current; weak ones reset; a line-interactive UPS boosts, then goes to battery. | Line-interactive or online UPS |
| Surge or spike | A short overvoltage from lightning or switching damages input stages. | Surge protection, UPS input protection, a grounded site |
| Frequency drift | Generators slow under sudden load and speed up when it drops. | Online double-conversion UPS |
| Distortion and noise | The waveform is not a clean sine wave, and some supplies and UPSes reject it. | Online UPS, pure sine wave inverter, larger generator |

### UPS Transfers to Battery on Generator Power

A line-interactive UPS goes to battery when input voltage or frequency leaves its acceptance window. A small or loosely regulated generator wanders outside that window as the load changes, so the UPS flips between battery and line and drains the battery while the generator runs fine. Fix it, in order of preference, with an online double-conversion UPS, a larger and better-regulated generator, or the UPS's low-sensitivity or wide-input setting. Compare the generator's frequency regulation with the UPS's input range before you pair them, and size the generator generously above the UPS following both vendors' guidance. Connecting a generator to building wiring needs a transfer switch so it can never feed the utility lines: an electrician's job every time.

### Simulated Sine Waves and Active PFC

An inverter turns battery DC into AC. Cheap inverters and many small UPSes produce a **simulated** (or modified, or stepped) **sine wave**. CyberPower documents that the gap in a simulated sine wave can make active PFC power supplies shut down when the UPS goes to battery. Servers, switches and most recent computers use active PFC, so buy pure sine wave UPSes and inverters for IT gear.

## Run Off Grid and From Vehicles

Some sites have no grid. This section covers what you need to plan the kit and brief the installer.

### Battery Banks and Inverters

Size the inverter's continuous rating above the kit's peak watts and its surge rating above the inrush. Choose a higher bank voltage for larger loads: 600 W is 50 A at 12 V but 12.5 A at 48 V, and lower current means thinner, cooler cables. Size the bank from daily energy and the days of autonomy (how long the kit runs with no charging):

```text
Bank energy (Wh) = daily energy (Wh) x days of autonomy / (usable depth of discharge x discharge efficiency)
```

Usable depth of discharge is the fraction of the bank you plan to use; lead-acid ages fast when discharged deeply, LiFePO4 tolerates more. Take it from the datasheet. Discharge efficiency covers the losses between the battery and the AC load, mainly the inverter; take it from the inverter datasheet.

:::danger
A battery bank delivers enough current into a short circuit to weld tools and start fires. Every bank needs a fuse or breaker on the positive conductor close to the battery, correctly sized cable and a disconnect. Have a qualified installer build anything larger than a portable power station.
:::

### Solar and a Daily Energy Budget

A panel's watt rating is its output under standard test conditions. Real output depends on the site's **peak sun hours**, the hours per day of sunlight equivalent to that condition, which vary by place and season. The free PVWatts calculator, from a US Department of Energy laboratory, gives estimates for any location and uses a default of 14 percent for system losses such as soiling, shading and wiring (temperature losses come on top).

**Worked example.** A kit averages 150 W all day:

```text
Daily energy    = 150 W x 24 h                                   = 3,600 Wh
Panel watts     = 3,600 Wh / (4 sun hours x 0.86 after losses)  = about 1,050 W
After charge and discharge losses (assume 0.85 combined)        = about 1,240 W
Bank for 2 days = 3,600 Wh x 2 / (0.8 usable x 0.9 discharge)   = 10,000 Wh
```

The 4 sun hours, 0.85, 0.8 (a LiFePO4 depth of discharge) and 0.9 (the inverter's discharge efficiency) are assumptions, and the bank figure has no reserve. Use your site's worst month, not the yearly average. The month with the fewest sun hours decides whether the kit keeps running.

### Vehicle Power

An alternator charges the starter battery only while the engine runs, and an inverter on the starter battery can leave you unable to start. Use a separate auxiliary battery charged through a DC-to-DC charger, which isolates it from the starter battery, and a low-voltage disconnect that cuts the load before the battery is damaged. Budget the kit against the auxiliary battery's Wh as you would a UPS.

## Distribute Power in the Rack

Inside the rack, power reaches each device through PDUs and cords. This section covers PDUs, dual feeds, cords and grounding.

### PDU Types

| Type | What It Adds | Use It For |
| --- | --- | --- |
| Basic | Outlets and a breaker | Simple, low-cost racks |
| Metered | Total current on a display or network interface | Knowing how close a feed is to its limit |
| Monitored per outlet | Current per outlet | Measuring each device |
| Switched | Remote on, off and cycle per outlet, often with startup sequencing | Rebooting a device with no BMC, staggered startup |

A switched PDU is a second out-of-band path, a way to control hardware that does not depend on the server's own operating system; secure its management port as you would a BMC's.

### A and B Feeds

Servers with two power supplies survive losing one feed only if the feeds are independent: supply 1 to PDU A, supply 2 to PDU B, on different circuits and ideally different UPSes. When feed A fails, feed B carries everything, so size each feed to carry the whole load within its planning limit. In normal operation each side then runs at no more than half its limit. A rack that loads both sides to 70 percent works every day until feed A fails, then trips feed B. Alert on lost power supply redundancy with the BMC monitoring in [the Servers and Out-of-Band Management manual](/docs/servers_oob/).

### Cords

Replace any cord that is warm, discolored or cut. Do not chain power strips, run cords under rugs or through doors, or leave a heavily loaded cord coiled, which sheds heat poorly.

### Grounding and Earthing

The ground (earth) conductor gives fault current a path back to the breaker, so a fault trips the breaker instead of making the chassis live, and gives surge protectors somewhere to send a spike. Power supplies also leak a small current to ground by design.

A missing ground, from a two-pin adapter, a broken socket or a site with no earth, shows up as a tingle from a chassis, surge protection that does nothing, and errors or damaged ports on copper cables between devices on different grounds. Check every unfamiliar socket with a plug-in socket tester for that socket type, and never use an adapter that drops the ground pin. Between buildings, which may sit at different ground potentials, use fiber rather than copper.

A residual current device (RCD), called a ground-fault circuit interrupter (GFCI) in North America, trips when current leaks to ground. Each supply's small leakage adds up, so a full rack on one RCD-protected circuit can trip it at power-on with nothing faulty. Spread the load across circuits and ask an electrician.

:::caution
Call an electrician when a socket tests wrong, a breaker or RCD trips repeatedly, a cord or plug is hot, you need a new circuit or socket, a generator must connect to building wiring, or anything smells of burning. Do not open a PDU, UPS or power supply.
:::

## Shut Down and Recover in Order

A UPS buys minutes, and what you do with them decides whether the site comes back cleanly. This section designs the shutdown and the recovery; [Deploy NUT and Power Monitoring](#deploy-nut-and-power-monitoring) turns the design into configuration.

### NUT Shutdown Sequence and Roles

Network UPS Tools (NUT) is open-source software that watches a UPS and shuts hosts down in order. It has three layers:

| Part | Runs On | What It Does |
| --- | --- | --- |
| Driver, such as `usbhid-ups` | The host cabled to the UPS | Talks to the UPS over USB, serial or network and reads its variables. |
| `upsd` | The same host | Shares the UPS's status with authorized clients on TCP port 3493. |
| `upsmon` | Every host the UPS feeds | Watches the status and shuts its host down when the UPS becomes critical. |

One host's `upsmon` is the **primary**: cabled to the UPS, last to shut down, and the one that tells the UPS to cut power. Every other host runs a **secondary**. NUT 2.8.0 replaced the old master and slave names with primary and secondary; the old keywords still work.

When mains fails, the UPS reports `OB` (on battery). When it reports `LB` (low battery), or crosses thresholds you set, it is critical and this runs:

1. The primary sets the forced shutdown flag (`FSD`) on the UPS.
2. Every secondary sees `FSD`, logs out of `upsd` and shuts its host down.
3. The primary waits up to `HOSTSYNC` seconds (default 15) for the secondaries to log out, then shuts itself down. A secondary logs out when its shutdown starts, not when it finishes.
4. The primary writes the power-down flag file (`POWERDOWNFLAG`, usually `/etc/killpower`). At the very end of its shutdown, the `nutshutdown` hook that NUT installs for systemd sees the flag and runs `upsdrvctl shutdown`, which tells the UPS to cut its output after `offdelay` seconds.
5. The UPS cuts power to everything it feeds. When mains returns, it waits `ondelay` seconds and restores power, and every host starts as if it had been unplugged.

Cutting power in step 5 is deliberate: a host that shut itself down cleanly otherwise waits for its power button.

The figure shows these parts on a small site, with the order in which each host stops.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/power-light.svg" alt="One UPS and the hosts it feeds, in three lanes: the secondaries, the network, and the primary with the UPS. A workload host and a storage host each run upsmon as NUT secondaries. Both connect through the network switch to upsd on the NUT primary, on TCP port 3493. The switch is on the UPS too, because a secondary that loses contact while on battery shuts down. The NUT primary is cabled to the UPS over USB: its driver reads the UPS status, OB for on battery and LB for low battery. The workload host stops first, after a timer on battery; the storage host stops when the UPS goes critical; the primary stops last and, at the end of its shutdown, tells the UPS to cut power to everything it feeds." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/power-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Every secondary reaches upsd on the primary through the switch, so the switch must stay on the UPS. Only the primary talks to the UPS, and it stops last.</figcaption>
</figure>

### Order the Shutdown: Workloads, Storage, Network

Stop what writes data before what stores it, and what stores it before the network that connects them:

1. **Workloads first.** Application and compute hosts shut down after a few minutes on battery, using NUT's `upssched` timer, which saves battery and leaves storage idle.
2. **Storage next.** Storage and database hosts shut down when the UPS goes critical, after their clients are gone.
3. **The NUT primary last.** The UPS then cuts power after `offdelay`.
4. **Network gear at the end.** Switches have nothing to shut down, but they must be on the UPS: secondaries reach `upsd` through them, and a secondary that loses contact while on battery treats the UPS as critical after `DEADTIME` (default 15 seconds) and shuts down.

Because the primary does not wait for secondaries to finish, the slowest secondary's shutdown must fit inside the primary's own shutdown plus `offdelay`. Set the low-battery threshold from the same budget:

```text
Low-battery runtime threshold >= slowest host's shutdown time + offdelay + safety margin
```

A storage host that needs 4 minutes, an `offdelay` of 180 seconds and a 3-minute margin give a threshold of at least 600 seconds.

### Make Shutdown Safe for Data

A clean shutdown protects data only if every layer finishes inside the budget:

- **Databases** flush and close on the service manager's stop signal, unless a stop timeout (`TimeoutStopSec=` in systemd) runs past the battery. [The Databases manual](/docs/databases/) covers how PostgreSQL recovers from its write-ahead log after an abrupt stop.
- **Kubernetes nodes** stop their pods during shutdown only when the kubelet's graceful node shutdown is configured: the feature is enabled, but both settings default to zero, which turns it off. Add them to each node's kubelet configuration file, with the total inside your battery budget. The kubelet then holds a systemd inhibitor lock to delay shutdown; [the Kubernetes manual](/docs/kubernetes/) covers the file.

  ```yaml
  # Added to the existing KubeletConfiguration file on each node.
  # Total time the node delays shutdown to stop its pods.
  shutdownGracePeriod: 120s
  # The last part of that time, reserved for critical pods.
  shutdownGracePeriodCriticalPods: 30s
  ```

- **Disks and controllers** can hold acknowledged writes in volatile cache. Prefer SSDs with power-loss protection for state, and never force a RAID controller's write-back cache on when its battery has failed ([the Servers and Out-of-Band Management manual](/docs/servers_oob/) explains why).
- **Backups** are the last protection; [the Backup and Recovery manual](/docs/backup_recovery/) covers testing the restore.

### Power On After the Outage

Set every host to power on when power returns, or the UPS's power cycle does nothing. On servers, the BMC's power restore policy is `PowerRestorePolicy` in Redfish, with values `AlwaysOn`, `AlwaysOff` and `LastState`. Use `AlwaysOn` for hosts NUT shuts down: NUT turned them off before the power cut, so `LastState` keeps them off. With IPMI:

```console
$ ipmitool -I lanplus -H <bmc-address> -U <bmc-user> -E chassis policy always-on
```

On small boxes the same option is in firmware setup, named something like "Restore on AC Power Loss".

### Start in Reverse Order, a Few at a Time

Bring power back in the reverse order of shutdown, spreading the inrush: network, then storage, then workloads. A switched PDU's per-outlet sequencing, a BMC power-on delay (Redfish defines `PowerOnDelaySeconds`, and many firmwares offer a fixed or random delay), and service dependencies that make a workload wait for its storage all serve this.

## Deploy NUT and Power Monitoring

This section installs what the previous section designed. NUT runs from the operating system's packages on each host, because its driver needs the UPS's cable and `upsmon` must be able to shut the host down, which a container cannot do reliably. The Prometheus exporter for NUT (an exporter is a small service that reads a system and serves its values in the Prometheus metrics format) is a stateless network service, so Kubernetes with Helm, Kubernetes with manifests and Docker Compose all apply to it.

The examples use one UPS named `rack-ups`, a NUT primary at `192.0.2.10`, and secondaries on the same management network. Debian and Ubuntu keep the configuration in `/etc/nut`; Fedora and RHEL packages use `/etc/ups`.

### On the Hosts With Packages

Install the server and client on the NUT primary:

```console
$ sudo apt install nut-server nut-client
```

Install only the client on each secondary:

```console
$ sudo apt install nut-client
```

With the UPS's USB cable connected to the primary, find it and print a ready-made `ups.conf` section:

```console
$ sudo nut-scanner -U
```

Write `/etc/nut/ups.conf` on the primary. `ignorelb` and the `override` lines make NUT declare low battery from your thresholds instead of the UPS's own warning, which many units raise too late:

```ini
maxretry = 3

[rack-ups]
    driver = usbhid-ups
    port = auto
    desc = "Rack UPS feeding three hosts and the switch"
    # Declare low battery from these thresholds, not the UPS's own late flag.
    ignorelb
    override.battery.charge.low = 30
    override.battery.runtime.low = 600
    # After the kill-power command, wait this many seconds before cutting output.
    offdelay = 180
    # When mains returns, wait this many seconds before restoring output.
    # Keep ondelay greater than offdelay.
    ondelay = 240
```

The driver's defaults are 20 seconds for `offdelay` and 30 for `ondelay`. For CyberPower units the defaults are 60 and 120, because many CyberPower models divide these delays by 60 and round down. Read the `usbhid-ups` manual page for your model before you change them.

Write `/etc/nut/upsd.conf` so `upsd` answers on loopback and on the management address. Name specific addresses: `0.0.0.0` beside `127.0.0.1` makes `upsd` fail to start, because the wildcard already covers loopback.

```ini
LISTEN 127.0.0.1 3493
LISTEN 192.0.2.10 3493
```

Write `/etc/nut/upsd.users` with one account per role. The `upsmon` line grants a monitor's actions, and `instcmds` lets the admin start battery tests:

```ini
[upsmon-primary]
    password = <primary-password>
    upsmon primary

[upsmon-secondary]
    password = <secondary-password>
    upsmon secondary

[upsadmin]
    password = <admin-password>
    instcmds = test.battery.start.quick
    instcmds = test.battery.start.deep
```

Write `/etc/nut/upsmon.conf` on the primary. `HOSTSYNC` gives secondaries longer than the default to start their shutdown:

```ini
MONITOR rack-ups@localhost 1 upsmon-primary <primary-password> primary
MINSUPPLIES 1
SHUTDOWNCMD "/sbin/shutdown -h +0"
POWERDOWNFLAG "/etc/killpower"
HOSTSYNC 60
FINALDELAY 5
NOTIFYFLAG ONBATT SYSLOG+WALL
NOTIFYFLAG ONLINE SYSLOG+WALL
NOTIFYFLAG LOWBATT SYSLOG+WALL
NOTIFYFLAG FSD SYSLOG+WALL
NOTIFYFLAG REPLBATT SYSLOG+WALL
```

Write `/etc/nut/nut.conf` on the primary. `MODE=netserver` starts the driver, `upsd` and `upsmon` and allows network clients. `POWEROFF_WAIT` handles the power race in [Hosts Stay Off After Power Returns](#hosts-stay-off-after-power-returns): if the UPS never cuts power, the host reboots after this wait instead of staying halted. Set it longer than the battery could last.

```ini
MODE=netserver
POWEROFF_WAIT=15m
```

The files hold passwords, so give them to root and the `nut` group:

```console
$ sudo chown root:nut /etc/nut/nut.conf /etc/nut/ups.conf /etc/nut/upsd.conf /etc/nut/upsd.users /etc/nut/upsmon.conf
```

Remove access for everyone else:

```console
$ sudo chmod 640 /etc/nut/nut.conf /etc/nut/ups.conf /etc/nut/upsd.conf /etc/nut/upsd.users /etc/nut/upsmon.conf
```

On systemd hosts NUT runs one driver service per UPS section, named `nut-driver@<section>.service`. Register `rack-ups`:

```console
$ sudo upsdrvsvcctl resync
```

Restart the server and the monitor:

```console
$ sudo systemctl restart nut-server.service nut-monitor.service
```

Confirm the UPS reports `OL` (on line), usually with `CHRG` (charging):

```console
$ upsc rack-ups@localhost ups.status
```

Allow TCP port 3493 on the primary from the management network only.

On each secondary, set `MODE=netclient` in `/etc/nut/nut.conf`, and write `/etc/nut/upsmon.conf` pointing at the primary:

```ini
MONITOR rack-ups@192.0.2.10 1 upsmon-secondary <secondary-password> secondary
MINSUPPLIES 1
SHUTDOWNCMD "/sbin/shutdown -h +0"
NOTIFYFLAG ONBATT SYSLOG+WALL
NOTIFYFLAG ONLINE SYSLOG+WALL
```

Restrict both files as on the primary, then restart the monitor:

```console
$ sudo systemctl restart nut-monitor.service
```

Confirm the secondary reads the UPS across the network:

```console
$ upsc rack-ups@192.0.2.10 ups.status
```

#### Shut Workload Hosts Down Early

Workload hosts should not wait for low battery. NUT's `upssched` runs timers on UPS events. On each workload secondary, add these lines to `upsmon.conf` so `upsmon` hands the two events to `upssched`:

```ini
NOTIFYCMD /usr/sbin/upssched
NOTIFYFLAG ONBATT SYSLOG+WALL+EXEC
NOTIFYFLAG ONLINE SYSLOG+WALL+EXEC
```

Write `/etc/nut/upssched.conf`:

```ini
CMDSCRIPT /usr/local/sbin/upssched-cmd
PIPEFN /run/nut/upssched.pipe
LOCKFN /run/nut/upssched.lock

# Five minutes on battery: shut this host down early.
AT ONBATT * START-TIMER early-shutdown 300
# Mains came back first: cancel the timer.
AT ONLINE * CANCEL-TIMER early-shutdown
```

Write `/usr/local/sbin/upssched-cmd` and make it executable (`sudo chmod 755`). It runs as the unprivileged `nut` user and cannot call `shutdown` itself, so it asks the local `upsmon` to run the shutdown with `upsmon -c fsd`. On a secondary this shuts down only that host and leaves the UPS alone. Never use it on the primary, where it shuts down every host on the UPS and cuts the UPS's power.

```sh
#!/bin/sh
# upssched passes the expired timer's name as the first argument.
case "$1" in
  early-shutdown)
    logger -t upssched-cmd "On battery for 5 minutes, shutting this host down early"
    /usr/sbin/upsmon -c fsd
    ;;
  *)
    logger -t upssched-cmd "Unrecognized timer: $1"
    ;;
esac
```

Reload `upsmon` to pick up the change:

```console
$ sudo systemctl reload nut-monitor.service
```

#### Rehearse a Power Failure

Never trust a shutdown chain you have not watched work. First rehearse on a lab VM with NUT's `dummy-ups` driver, which reads UPS variables from a text file. Point the lab's `ups.conf` at it:

```ini
[rack-ups]
    driver = dummy-ups
    port = rack-ups.dev
    desc = "Simulated UPS for rehearsals"
```

Create `/etc/nut/rack-ups.dev` with the UPS on line power:

```text
ups.status: OL CHRG
battery.charge: 100
battery.runtime: 1800
ups.load: 35
```

Set the lab's `SHUTDOWNCMD` to `"/usr/bin/logger -t upsmon SHUTDOWN"` so nothing powers off. Edit the file to `ups.status: OB DISCHRG` (on battery, discharging) to watch `upssched` timers start, then to `ups.status: OB DISCHRG LB` to watch the primary set `FSD` and call its shutdown command. Follow it in the journal:

```console
$ journalctl -u nut-monitor.service -f
```

Then rehearse with the real UPS in a maintenance window, with current backups: unplug it from the wall, time each host's shutdown and return, and compare the times with your low-battery threshold.

### On Kubernetes With Helm

Choose Helm when the cluster already runs Prometheus with it. The exporter's author publishes the chart from the project repository, [`charts/` in DRuggeri/nut_exporter](https://github.com/DRuggeri/nut_exporter/tree/master/charts), served from `https://druggeri.github.io/nut_exporter`; it is not listed on Artifact Hub. The exporter is maintained, Apache 2.0 licensed, and reads any UPS `upsd` serves.

Add the chart repository:

```console
$ helm repo add nut-exporter https://druggeri.github.io/nut_exporter
```

Update your local copy of the chart index:

```console
$ helm repo update nut-exporter
```

Save `values.yaml`. Three settings fix defaults that fail as shipped: chart 1.0.1's default image tag (its `appVersion`, 3.2.6) was never published, its sample Secret holds a placeholder password, and its probes query the UPS, restarting the pod whenever `upsd` is briefly unreachable.

```yaml
image:
  # Pin a published release. The chart's default tag, its appVersion 3.2.6,
  # does not exist in the registry, so leaving this empty fails the image pull.
  tag: "3.3.0"

# The chart ships a sample password here. Reading UPS variables from upsd
# needs no login, so remove the sample Secret entirely.
envSecret: null

env:
  # The NUT server (upsd) that owns the UPS. Use its management address.
  - name: NUT_EXPORTER_SERVER
    value: "192.0.2.10"
  # Variables to export. Add any your UPS reports; `upsc <ups>` lists them.
  - name: NUT_EXPORTER_VARIABLES
    value: "battery.charge,battery.runtime,battery.voltage,input.voltage,input.frequency,output.voltage,ups.load,ups.realpower,ups.status"

# Probe the exporter's own endpoint. The chart default probes /ups_metrics,
# which fails (and restarts the pod) whenever upsd is unreachable or serves
# more than one UPS.
livenessProbe:
  httpGet:
    path: /metrics
    port: http
readinessProbe:
  httpGet:
    path: /metrics
    port: http

podSecurityContext:
  runAsNonRoot: true
  runAsUser: 65534
  runAsGroup: 65534

securityContext:
  allowPrivilegeEscalation: false
  readOnlyRootFilesystem: true
  capabilities:
    drop: ["ALL"]

resources:
  requests:
    cpu: 10m
    memory: 32Mi
  limits:
    memory: 64Mi
```

Install the chart, pinned to the version this manual checked:

```console
$ helm upgrade --install nut-exporter nut-exporter/nut-exporter --version 1.0.1 --namespace power-monitoring --create-namespace -f values.yaml
```

Wait for the pod to report ready:

```console
$ kubectl get pods --namespace power-monitoring
```

In a separate terminal, forward the exporter's port to your workstation:

```console
$ kubectl port-forward --namespace power-monitoring svc/nut-exporter 9199:9199
```

Ask the exporter for the UPS's metrics:

```console
$ curl -s 'http://127.0.0.1:9199/ups_metrics?ups=rack-ups'
```

A working exporter returns lines such as `network_ups_tools_battery_runtime 1800` and `network_ups_tools_ups_status{flag="OL"} 1`. The pods need network reach to TCP 3493 on the primary.

### On Kubernetes With Manifests

The exporter needs no operator, so plain YAML works as well. Its image runs as root unless told otherwise; this manifest sets a non-root user, which the exporter supports. Save it as `nut-exporter.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: power-monitoring
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: nut-exporter
  namespace: power-monitoring
  labels:
    app: nut-exporter
spec:
  replicas: 1
  selector:
    matchLabels:
      app: nut-exporter
  template:
    metadata:
      labels:
        app: nut-exporter
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 65534
        runAsGroup: 65534
      containers:
        - name: nut-exporter
          image: ghcr.io/druggeri/nut_exporter:3.3.0
          env:
            # The NUT server (upsd) that owns the UPS.
            - name: NUT_EXPORTER_SERVER
              value: "192.0.2.10"
            - name: NUT_EXPORTER_VARIABLES
              value: "battery.charge,battery.runtime,battery.voltage,input.voltage,input.frequency,output.voltage,ups.load,ups.realpower,ups.status"
          ports:
            - name: http
              containerPort: 9199
          resources:
            requests:
              cpu: 10m
              memory: 32Mi
            limits:
              memory: 64Mi
          readinessProbe:
            httpGet:
              path: /metrics
              port: http
            initialDelaySeconds: 5
            periodSeconds: 10
          livenessProbe:
            httpGet:
              path: /metrics
              port: http
            initialDelaySeconds: 10
            periodSeconds: 20
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
---
apiVersion: v1
kind: Service
metadata:
  name: nut-exporter
  namespace: power-monitoring
  labels:
    app: nut-exporter
spec:
  selector:
    app: nut-exporter
  ports:
    - name: http
      port: 9199
      targetPort: http
```

Apply it:

```console
$ kubectl apply -f nut-exporter.yaml
```

Wait for the rollout to finish:

```console
$ kubectl rollout status deployment/nut-exporter --namespace power-monitoring
```

Prove it answers with the `port-forward` and `curl` commands from the Helm subsection.

### With Docker Compose

Compose fits a single host outside Kubernetes, such as the NUT primary or a small monitoring box at the site. The exporter keeps no state, so it needs no volume. Save this as `compose.yaml`:

```yaml
services:
  nut-exporter:
    image: ghcr.io/druggeri/nut_exporter:3.3.0
    environment:
      # The NUT server (upsd) that owns the UPS. Use an address upsd LISTENs on.
      NUT_EXPORTER_SERVER: "192.0.2.10"
      NUT_EXPORTER_VARIABLES: "battery.charge,battery.runtime,battery.voltage,input.voltage,input.frequency,output.voltage,ups.load,ups.realpower,ups.status"
    ports:
      - "9199:9199"
    user: "65534:65534"
    read_only: true
    cap_drop:
      - ALL
    healthcheck:
      test: ["CMD", "wget", "-q", "--spider", "http://localhost:9199/metrics"]
      interval: 30s
      timeout: 3s
      retries: 3
    restart: unless-stopped
```

The image is built on Alpine Linux, whose BusyBox provides the healthcheck's `wget`. Even on the primary, point `NUT_EXPORTER_SERVER` at the management address: inside the container, `127.0.0.1` is the container itself.

Start the deployment:

```console
$ docker compose up -d
```

Check its status; `STATUS` reads `healthy` once the healthcheck passes:

```console
$ docker compose ps
```

Confirm it reads the UPS:

```console
$ curl -s 'http://localhost:9199/ups_metrics?ups=rack-ups'
```

### Scrape and Alert From Prometheus

The exporter reads the UPS only when scraped, one UPS per scrape, named in the `ups` parameter. Add one job per UPS to `prometheus.yml`. For Compose with Prometheus on the same host, use `127.0.0.1:9199` as the target:

```yaml
scrape_configs:
  - job_name: nut
    metrics_path: /ups_metrics
    params:
      ups: [rack-ups]
    scrape_interval: 15s
    static_configs:
      - targets: ["nut-exporter.power-monitoring.svc:9199"]
        labels:
          ups: rack-ups
rule_files:
  - ups-alerts.yml
```

Save the alert rules as `ups-alerts.yml`. Each status flag is its own series, 1 when set:

```yaml
groups:
  - name: ups
    rules:
      - alert: UPSOnBattery
        expr: network_ups_tools_ups_status{flag="OB"} == 1
        for: 1m
        labels:
          severity: warning
        annotations:
          summary: "UPS {{ $labels.ups }} is on battery"
      - alert: UPSLowBattery
        expr: network_ups_tools_ups_status{flag="LB"} == 1
        labels:
          severity: critical
        annotations:
          summary: "UPS {{ $labels.ups }} reports low battery; shutdown is imminent"
      - alert: UPSRuntimeShort
        expr: network_ups_tools_battery_runtime < 600
        for: 2m
        labels:
          severity: warning
        annotations:
          summary: "UPS {{ $labels.ups }} estimates under 10 minutes of runtime"
      - alert: UPSReplaceBattery
        expr: network_ups_tools_ups_status{flag="RB"} == 1
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "UPS {{ $labels.ups }} asks for a battery replacement"
      - alert: UPSLoadHigh
        expr: network_ups_tools_ups_load > 80 or network_ups_tools_ups_status{flag="OVER"} == 1
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "UPS {{ $labels.ups }} load is above 80 percent"
      - alert: UPSMonitoringDown
        expr: up{job="nut"} == 0
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "Prometheus cannot read UPS {{ $labels.ups }} through NUT"
```

Check the configuration and the rules it loads:

```console
$ promtool check config prometheus.yml
```

When the exporter cannot reach `upsd`, the scrape fails with HTTP 500, `up` drops to 0 and `UPSMonitoringDown` fires. Not every UPS reports every flag; watch yours through one rehearsal to learn which it sets. [The Prometheus manual](/docs/prometheus/) covers routing alerts.

These deployments are a lab starting point. For production, add TLS and basic authentication to the exporter with `--web.config.file` if anything besides Prometheus can reach it ([the TLS Certificates manual](/docs/tls_certificates/)), move NUT passwords into your secret store ([the Secrets manual](/docs/secrets/)), and keep `upsd` reachable only from the management network.

## Ship a Kit and Its Batteries

Batteries are the part of a kit regulators care about: lithium cells can enter thermal runaway, a self-sustaining fire, and the air rules change often. This section summarizes the rules in force on 2026-12-12. Confirm with the carrier or airline before every shipment; they may be stricter.

### UN Numbers and Air Cargo

Dangerous goods carry a UN number, a four-digit United Nations identification number that tells every handler what is in the box. **UN3480** is lithium-ion batteries shipped alone, such as spare UPS packs. **UN3481** is lithium-ion batteries packed with or contained in equipment, such as a UPS with spare packs in the same box, or a laptop. **UN3090** and **UN3091** are the lithium metal equivalents. Every lithium battery offered for air transport must be of a type that passed the UN Manual of Tests and Criteria, Part III, subsection 38.3; ask the vendor for the test summary before you buy.

Airlines apply the Dangerous Goods Regulations of IATA (the International Air Transport Association), which build on the rules of ICAO (the International Civil Aviation Organization, the United Nations agency for air transport). Under the 67th edition of the IATA regulations, in force from 1 January 2026:

- **UN3480** is forbidden as cargo on passenger aircraft, must carry a Cargo Aircraft Only label, and ships at a state of charge (SoC) of at most 30 percent.
- **UN3481 packed with equipment** must ship at most at 30 percent SoC for batteries above 2.7 Wh, mandatory since 1 January 2026.
- **UN3481 contained in equipment**: IATA strongly recommends 30 percent SoC but does not require it.

Fully regulated shipments need a trained shipper, approved packaging, labels and a dangerous goods declaration. Plan weeks ahead and use a freight forwarder certified for dangerous goods. Lead-acid UPS batteries follow different rules; ask the forwarder.

### Batteries in Passenger Baggage

IATA's passenger guidance (revised 31 March 2026) and the PackSafe guidance of the US Federal Aviation Administration (FAA) (updated 11 August 2026) agree on the core limits:

| Lithium-Ion Battery | Carry-On | Checked | Airline Approval |
| --- | --- | --- | --- |
| Up to 100 Wh, in a device | Yes | Yes, fully off | No |
| Up to 100 Wh, spare | Yes | No | No |
| Over 100 Wh to 160 Wh, in a device | Yes | Yes, fully off | Yes |
| Over 100 Wh to 160 Wh, spare | Yes, at most two | No | Yes |
| Over 160 Wh | No: ship as cargo | No | Not applicable |

The IATA guidance also sets conditions the table abbreviates. A device in checked baggage must be completely switched off (not in sleep or hibernation), protected from damage and protected from accidental activation. Each passenger may carry at most 15 portable electronic devices and 20 spare batteries; the airline may approve more.

Power banks now have their own rule. Under the ICAO addendum of 27 March 2026, which IATA applies, a passenger may carry at most two power banks of 100 Wh or less, in carry-on only, and may not recharge them in flight; IATA forbids power banks above 100 Wh. FAA guidance still treats power banks as spare batteries, so the rules differ for a 100 to 160 Wh power bank. Follow the stricter rule on any international trip. The 68th edition of the IATA regulations takes effect on 1 January 2027 with these power bank changes.

When a label shows only amp-hours, compute watt-hours:

```text
Wh = Ah x V      (mAh / 1000 x V)
Example: 10,000 mAh at 3.7 V = 10 Ah x 3.7 V = 37 Wh
```

Tape exposed terminals or bag each spare, and keep spares and power banks with you if a carry-on is checked at the gate.

### Power Kit Packing Checklist

- C13 and C19 cords with the destination's plugs, and C13-to-C14 jumpers.
- A plug-in power meter and a socket tester for the destination's socket type.
- A spare power supply for each server model and each small device.
- The UPS's USB or serial data cable, which NUT needs and which often goes missing.
- Spare UPS batteries only when you can ship them legally and the site can store them cool.
- A printed First Moves table and the site's shutdown order.

## Failure Modes and Fixes

Each entry gives the symptom, likely causes in order, the command that tells them apart, and the fix. Commands use the UPS `rack-ups` and the primary at `192.0.2.10`.

### The UPS Shows Overload

Symptom: the UPS beeps continuously, shows overload, or NUT reports `OVER`.

Causes, most likely first: the load exceeds the watt rating though it fits the VA rating; inrush after power returned; a device added without updating the budget; a printer or heater plugged into the UPS. Read the load as a percentage of capacity:

```console
$ upsc rack-ups@localhost ups.load
```

Many UPSes also report `ups.realpower` in watts; compare it with the watt rating. Move non-critical devices off, split the load across a second UPS, or replace the UPS with a larger watt rating. An overloaded UPS on battery shuts off far sooner than its chart says.

### Runtime Is Far Shorter Than Calculated

Symptom: the UPS reaches low battery minutes after mains fails.

Causes, most likely first: aged batteries, especially in a warm room; an estimate based on the 20-hour Ah rating; load growth; an uncalibrated runtime estimate. Read every battery variable, including charge, runtime and dates:

```console
$ upsc rack-ups@localhost | grep -E '^battery\.'
```

Run a quick test and read `ups.test.result`. Replace batteries that are past their rated life or fail. Then, in a maintenance window, measure the runtime at your real load, calibrate the estimate if the UPS supports it (see [Test the Battery](#test-the-battery)), and recompute the low-battery threshold from the measured runtime.

### Hosts Lose Power the Instant Mains Fails

Symptom: the instant mains drops, some hosts lose power with no NUT shutdown.

Causes, most likely first: the host is on a surge-only outlet; the UPS battery is dead or disconnected; a simulated sine wave UPS and an active PFC supply; an overload that tripped the UPS on transfer. Check whether the UPS wants a new battery:

```console
$ upsc rack-ups@localhost ups.status
```

`RB` means replace the battery. Trace each cord to a battery-backed outlet. If hosts drop while the UPS stays up, check the datasheet for pure sine wave output, and replace the UPS if it is not.

### A Device Fails After a Move to Another Country

Symptom: a device that worked at home will not power on, trips the breaker, or smells burnt.

Causes, most likely first: a fixed-voltage device (often a UPS, monitor, charger or fan) on the wrong voltage through a plug adapter; an undersized transformer; frequency-sensitive gear. Read the device's input label: a single voltage that differs from the site's confirms it. Do not power a damaged unit again; replace it with a local or auto-ranging model and add every power label to the packing checklist.

### The Generator Keeps Sending the UPS to Battery

Symptom: on generator power, the UPS switches between battery and line, and the battery drains while the generator runs.

Causes, most likely first: generator frequency or voltage outside a line-interactive UPS's window; a generator too small for the load plus the UPS's charging; heavy loads on the same generator. Follow the transfers as they happen:

```console
$ journalctl -u nut-monitor.service -f
```

In another terminal, read the input frequency, if the UPS reports it:

```console
$ upsc rack-ups@localhost input.frequency
```

A frequency swinging away from 50 or 60 Hz confirms it. Use an online UPS on generator power, move heavy loads off the generator, use a larger or better-regulated generator, or, as a stopgap, set the UPS to low sensitivity.

### Hosts Shut Down as Soon as the UPS Goes to Battery

Symptom: seconds after mains fails, the hosts shut down, though the battery was fully charged. NUT often reports `LB` (low battery) at once.

Causes, most likely first: the low-battery threshold `override.battery.runtime.low` is higher than the runtime the UPS estimates at this load, so `ignorelb` declares low battery at once; the UPS's runtime estimate is wrong because it was never calibrated; a secondary lost contact with `upsd` while on battery and treated the UPS as critical after `DEADTIME`. Read the charge, the runtime and their thresholds:

```console
$ upsc rack-ups@localhost | grep -E '^battery\.(charge|runtime)'
```

If `battery.runtime` on line power is already close to `battery.runtime.low`, the UPS cannot carry this load for the time your shutdown needs. Move load off the UPS or add battery capacity. Lower the threshold only if the slowest shutdown still fits, as [Order the Shutdown: Workloads, Storage, Network](#order-the-shutdown-workloads-storage-network) shows. If the estimate looks wrong, calibrate it in a maintenance window with the manufacturer's procedure, using `calibrate.start` only where the UPS supports it. If only some secondaries shut down early, check that the switch between them and the primary is on a battery-backed outlet.

### Hosts Stay Off After Power Returns

Symptom: mains is back and the UPS is on line, but hosts stay off until someone presses their power buttons.

Causes, most likely first: a power restore policy of `LastState` or `AlwaysOff`; mains returned during the shutdown, so the UPS never cycled power (the "power race"); a UPS that does not restore its output automatically. Read the host's policy from its BMC; the output names the `Power Restore Policy`:

```console
$ ipmitool -I lanplus -H <bmc-address> -U <bmc-user> -E chassis status
```

Set it to `always-on` as [Power On After the Outage](#power-on-after-the-outage) shows. For the power race, set `POWEROFF_WAIT` in the primary's `nut.conf`. Read the primary's `upsmon` log from the previous boot to confirm it reached the forced shutdown (the journal must be persistent):

```console
$ journalctl -b -1 -u nut-monitor.service
```

The final step, commanding the UPS off, runs after the journal stops and prints only to the console, so watch the primary's console during the next rehearsal.

### A Breaker Trips When the Rack Powers Up

Symptom: the breaker or RCD trips as power returns or the rack starts, and holds when devices start a few at a time.

Causes, most likely first: combined inrush on one circuit; summed leakage tripping an RCD; a steady load over the limit; a faulty device. Start devices one at a time with a plug-in meter on the feed. If the steady total fits and only startup trips, stagger startup with PDU sequencing or BMC power-on delays. If an RCD trips with a healthy load, spread the rack across circuits and call an electrician. If one device trips it alone, take it out of service.

### `upsc` Reports "Driver Not Connected" or "Data Stale"

Symptom: `upsc` prints `Error: Driver not connected` or `Error: Data stale`.

Causes, most likely first: the driver service stopped or crashed; a loose or unplugged USB cable; the driver lacks permission on the USB device; another program, such as `apcupsd` or a vendor agent, owns the UPS. Read the driver service's status and recent log:

```console
$ systemctl status nut-driver@rack-ups.service
```

Reseat the cable, run `sudo upsdrvsvcctl resync` and restart the driver. If the log shows a permission error after a fresh install, unplug and reconnect the USB cable so the udev rules (the device permission rules) that the NUT package installed apply to it. Remove any other UPS agent; only one program can own the UPS. `apcupsd` serves only APC units and its last release, 3.14.14, dates from 2016; NUT's `usbhid-ups` supports APC USB models.

### Secondaries Do Not Shut Down With the Primary

Symptom: in a test, the primary shuts down but some secondaries run until the UPS cuts their power.

Causes, most likely first: the secondary cannot reach `upsd` (no `LISTEN` on the management address, or a firewall on TCP 3493); credentials that do not match `upsd.users`; a switch that is not on the UPS; `upsmon` not running. From the secondary, read the status across the network:

```console
$ upsc rack-ups@192.0.2.10 ups.status
```

A connection error points at `LISTEN` or the firewall. If `upsc` works, read the secondary's `nut-monitor` journal for login errors, compare its `MONITOR` line with `upsd.users`, and confirm the switch is on a battery-backed outlet.

### The Exporter Scrape Fails With an HTTP 500 Error

Symptom: the `nut` target is down, and `/ups_metrics` returns `An error has occurred while serving metrics`.

Causes, most likely first: the exporter cannot reach `upsd` (the error ends in `connect: connection refused` or a timeout); `upsd` serves several UPSes and the scrape named none; a wrong UPS name. Fetch the endpoint and read the error:

```console
$ curl -s 'http://<exporter-address>:9199/ups_metrics?ups=rack-ups'
```

Fix `NUT_EXPORTER_SERVER`, make `upsd` listen on the primary's local management address that the exporter can reach, permit the exporter's source address or subnet in the firewall, or add the `ups` parameter to the scrape job. `LISTEN` names local addresses only; do not put client addresses or networks in it. In Kubernetes, a network policy can also block the pod's egress.

## Quick Reference

| Quantity | Formula or Value |
| --- | --- |
| Apparent and real power | VA = V x A; W = V x A x PF |
| Power factor | PF = W / VA |
| Energy | Wh = W x hours; kWh = Wh / 1000 |
| Battery energy | Wh = Ah x V |
| Heat | BTU/h = W x 3.412; 1 ton = 12,000 BTU/h, about 3.5 kW |
| Continuous circuit limit | 80 percent of the breaker rating |
| A/B feeds | The total load fits on one feed's planning limit |
| UPS runtime estimate | hours = battery Wh x usable fraction x inverter efficiency / load W |
| Low-battery threshold | runtime >= slowest shutdown + offdelay + margin |
| UPS sizing | Load under both the W and the VA rating; steady load at most about 80 percent of W |
| Solar panel watts | daily Wh / (sun hours x (1 - losses)) / battery and inverter efficiency |
| IEC 60320 ratings | C13/C14 10 A; C19/C20 16 A |

| Task | Command |
| --- | --- |
| Find a USB UPS | `sudo nut-scanner -U` |
| Register driver services | `sudo upsdrvsvcctl resync` |
| Restart NUT on the primary | `sudo systemctl restart nut-server.service nut-monitor.service` |
| Read all or one UPS variable | `upsc <ups>@<host>`, `upsc <ups>@<host> ups.status` |
| List instant commands | `upscmd -l <ups>@<host>` |
| Quick battery test | `upscmd -u <user> <ups>@<host> test.battery.start.quick` |
| Reload `upsmon` | `sudo systemctl reload nut-monitor.service` |
| Follow `upsmon` | `journalctl -u nut-monitor.service -f` |
| Server power reading | `ipmitool -I lanplus -H <bmc> -U <user> -E dcmi power reading` |
| Power on after AC loss | `ipmitool -I lanplus -H <bmc> -U <user> -E chassis policy always-on` |
| Install the exporter chart | `helm upgrade --install nut-exporter nut-exporter/nut-exporter --version 1.0.1 --namespace power-monitoring --create-namespace -f values.yaml` |
| Apply the exporter manifests | `kubectl apply -f nut-exporter.yaml` |
| Start the exporter with Compose | `docker compose up -d` |
| Read UPS metrics | `curl -s 'http://<exporter>:9199/ups_metrics?ups=<ups>'` |

| Flag | Meaning |
| --- | --- |
| `OL`, `OB`, `LB` | On line, on battery, low battery |
| `RB` | Replace battery |
| `CHRG` | Charging |
| `OVER` | Overloaded |
| `FSD` | Forced shutdown in progress |

| NUT Setting | Value |
| --- | --- |
| `upsd` port | TCP 3493 |
| `DEADTIME`, `HOSTSYNC`, `FINALDELAY` | Defaults 15, 15 and 5 seconds |
| `usbhid-ups` `offdelay`, `ondelay` | Defaults 20 and 30 seconds (60 and 120 for CyberPower) |
| `POWERDOWNFLAG` on Debian | Default `/etc/killpower` |
| `MODE` in `nut.conf` | `netserver` on the primary, `netclient` on secondaries |
| Low battery from your thresholds | `ignorelb` with `override.battery.charge.low` and `override.battery.runtime.low` in `ups.conf` |

## Sources

- [NUT v2.8.5 release](https://github.com/networkupstools/nut/releases/tag/v2.8.5) and [release notes](https://github.com/networkupstools/nut/blob/v2.8.5/NEWS.adoc): the release, and the primary and secondary names introduced in 2.8.0.
- NUT manual pages for [ups.conf](https://networkupstools.org/docs/man/ups.conf.html), [upsmon](https://networkupstools.org/docs/man/upsmon.html), [upsmon.conf](https://networkupstools.org/docs/man/upsmon.conf.html), [nut.conf](https://networkupstools.org/docs/man/nut.conf.html), [usbhid-ups](https://networkupstools.org/docs/man/usbhid-ups.html), [upsd.users](https://networkupstools.org/docs/man/upsd.users.html), [upssched](https://networkupstools.org/docs/man/upssched.html) and [dummy-ups](https://networkupstools.org/docs/man/dummy-ups.html): every directive, default and mode used here, including `ignorelb`, `upsmon -c fsd`, `POWEROFF_WAIT` and the CyberPower delay defaults.
- [NUT FAQ](https://networkupstools.org/docs/FAQ.html): power races and shutdown behavior.
- [nut_exporter repository](https://github.com/DRuggeri/nut_exporter) and [v3.3.0 release](https://github.com/DRuggeri/nut_exporter/releases/tag/v3.3.0): flags, environment variables, `/ups_metrics`, status flag metrics, license and images.
- [nut_exporter chart source](https://github.com/DRuggeri/nut_exporter/tree/master/charts) and [chart repository index](https://druggeri.github.io/nut_exporter/index.yaml): chart 1.0.1, its default values and `appVersion`.
- [Kubernetes graceful node shutdown](https://kubernetes.io/docs/concepts/cluster-administration/node-shutdown/): `shutdownGracePeriod`, `shutdownGracePeriodCriticalPods` and their zero defaults.
- [DMTF Redfish schemas](https://redfish.dmtf.org/schemas/v1/): `EnvironmentMetrics.PowerWatts`, the deprecated `Power` resource, `PowerRestorePolicy` and `PowerOnDelaySeconds`.
- [IATA guidance for passengers with lithium batteries](https://www.iata.org/contentassets/6fea26dd84d24b26a7a1fd5788561d6e/passengers_travelling_with_lithium_batteries.pdf): passenger Wh limits and power bank rules, revised 31 March 2026.
- [IATA guidance to operators on power banks](https://www.iata.org/contentassets/90f8038b0eea42069554b2f4530f49ea/guidance-to-operators---power-banks.pdf): the ICAO addendum of 27 March 2026 and the 68th edition date.
- [IATA lithium battery guidance document](https://www.iata.org/contentassets/05e6d8742b0047259bf3a700bc9d42b9/lithium-battery-guidance-document.pdf): UN3480 and UN3481 cargo rules and 2026 state of charge limits.
- [FAA PackSafe: lithium batteries](https://www.faa.gov/hazmat/packsafe/lithium-batteries): US passenger limits and the Wh calculation.
- [IEC 60320-1:2021](https://webstore.iec.ch/en/publication/64901), [IEC TR 60083:2015](https://webstore.iec.ch/en/publication/23628) and [IEC 62040-3:2021](https://webstore.iec.ch/en/publication/60140): appliance couplers up to 250 V and 16 A, plug systems by country, and UPS performance classes.
- [ABB: MCB trip curves](https://library.e.abb.com/public/b5acf03b2a1f42e3b08ed2fc27672c30/What%20you%20need%20to%20know%20about%20MCB%20trip%20curves.pdf): IEC 60898-1 Type B, C and D trip ranges.
- [NFPA 70, National Electrical Code](https://www.nfpa.org/codes-and-standards/nfpa-70-standard-development/70): continuous loads and the sizing rule behind the 80 percent limit.
- [NIST Special Publication 811](https://www.nist.gov/pml/special-publication-811): the BTU per hour to watt conversion.
- [80 PLUS program details](https://www.clearesult.com/80plus/program-details): the 0.9 power factor requirement.
- [NREL PVWatts](https://pvwatts.nrel.gov/): solar estimates and the 14 percent default system losses.
- [Schneider Electric: VRLA battery life and temperature](https://www.se.com/ww/en/faqs/FA158934/): 3 to 5 year forecast life and halving per 8.3 C above 25 C.
- [CyberPower: active PFC compatibility](https://www.cyberpowersystems.com/glossary/active-pfc-compatibility/): why simulated sine wave output can shut down active PFC supplies.
- [apcupsd stable releases](https://sourceforge.net/projects/apcupsd/files/apcupsd%20-%20Stable/): the last release, 3.14.14, from 2016.
