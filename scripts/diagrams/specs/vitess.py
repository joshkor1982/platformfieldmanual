"""Vitess: the path of a query from the application to a shard, and where the routing map lives."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The path of a query through a Vitess keyspace split into two shards, -80 and 80-. 1: the "
        "application connects to vtgate over the MySQL protocol on port 3306, as it would to one "
        "MySQL server. 2: vtgate reads the VSchema and the tablet locations from the topology "
        "service, an etcd cluster. 3: vtgate sends the query over gRPC to the primary tablet of "
        "the shard whose keyspace ID range holds the row. A tablet is a vttablet beside one "
        "mysqld. Each shard also has a replica tablet, which copies the binary log from its "
        "primary."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Client")
    f.lane(1, "Routing")
    f.lane(2, "Primary")
    f.lane(3, "Replica")
    f.card("app", 1, 0, "Application", "MySQL client")
    f.card("gate", 1, 1, "vtgate", "MySQL :3306", style="accent")
    f.card("topo", 2, 1, "Topology (etcd)", "VSchema, tablets")
    f.card("p1", 0, 2, "Primary tablet", "shard -80", style="accent")
    f.card("p2", 2, 2, "Primary tablet", "shard 80-", style="accent")
    f.card("r1", 0, 3, "Replica tablet", "shard -80")
    f.card("r2", 2, 3, "Replica tablet", "shard 80-")
    f.arrow("app", "gate", "1", style="flow_acc")
    f.arrow("gate", "topo", "2")
    f.arrow("gate", "p1", "3 gRPC", style="flow_acc", route="v")
    f.arrow("gate", "p2", "3 gRPC", style="flow_acc", route="v")
    f.arrow("r1", "p1", "binlog", style="dashed")
    f.arrow("r2", "p2", "binlog", style="dashed")
    f.legend("accent", "the query path")
    f.legend("flow", "who connects to whom, in order")
    return f
