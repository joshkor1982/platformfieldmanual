"""Falco: the path of one event, from a system call to an alert someone reads."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The path of one event through Falco. 1: a process in a workload makes a system call such "
        "as execve or connect. 2: the kernel driver, the modern eBPF probe or the kernel module, "
        "copies the call into a ring buffer shared with Falco; the call itself is never blocked. "
        "3: Falco reads the event from the buffer in userspace and evaluates it against its rules, "
        "with plugins adding container and Kubernetes fields. 4: a matching rule fires and Falco "
        "writes one alert to its outputs. 5: the HTTP output posts the alert as JSON to "
        "Falcosidekick on port 2801. 6: Falcosidekick forwards it to destinations such as Slack, "
        "a webhook or Falco Talon."),
        cell_w=200, cell_h=100, top=34)
    f.lane(0, "Workload")
    f.lane(1, "Kernel")
    f.lane(2, "Falco")
    f.lane(3, "Delivery")
    f.card("proc", 0, 0, "Process", "execve, open, connect", w=0.74)
    f.card("drv", 0, 1, "Driver", "modern_ebpf or kmod", style="accent", w=0.74)
    f.card("buf", 1, 1, "Ring buffer", "kernel to userspace", style="accent", w=0.74)
    f.card("out", 0, 2, "Outputs", "stdout, syslog, http", w=0.74)
    f.card("eng", 1, 2, "Rules engine", "condition matches?", style="accent", w=0.74)
    f.card("plug", 2, 2, "Plugins", "container, k8smeta", w=0.74)
    f.card("side", 0, 3, "Falcosidekick", ":2801", w=0.74)
    f.card("dest", 1, 3, "Destinations", "Slack, webhook, Talon", w=0.74)
    f.arrow("proc", "drv", "1 syscall")
    f.arrow("drv", "buf", "2", style="flow_acc")
    f.arrow("buf", "eng", "3 read", style="flow_acc")
    f.arrow("eng", "out", "4", style="flow_acc")
    f.arrow("plug", "eng", "fields")
    f.arrow("out", "side", "5 JSON")
    f.arrow("side", "dest", "6")
    f.note(1.0, 0.36, "a copy only: the call is")
    f.note(1.0, 0.54, "never blocked or delayed")
    f.legend("accent", "the detection path")
    f.legend("neutral", "supporting parts")
    f.legend("flow", "an event, in order")
    return f
