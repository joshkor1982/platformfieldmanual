"""Object Storage: clients call one S3 endpoint over HTTPS; the bucket holds whole objects under flat keys."""
from pfmfig import Flow


def build():
    f = Flow(760, height=400, alt=(
        "Object storage in three lanes. In the clients lane, the AWS CLI or the MinIO client mc, "
        "and a backup tool such as restic or Velero, each send HTTPS requests to one S3 endpoint: "
        "PUT, GET, LIST and DELETE. The endpoint is Amazon S3 or a self-hosted server such as "
        "RustFS; a client reaches either one by changing only the endpoint URL. The endpoint "
        "stores whole objects in the bucket example-bucket, each one bytes plus metadata under a "
        "key such as backups/site1/a.tar. The bucket is flat: the slashes in a key are part of "
        "its name, not folders, and a shared beginning such as backups/site1/ is a prefix that "
        "commands and rules select by. The highlighted path follows one PUT that writes the "
        "object backups/site1/b.tar."),
        cell_w=190, cell_h=112, top=34)
    f.lane(0, "Clients")
    f.lane(1, "S3 API")
    f.lane(2, "Bucket")
    f.card("cli", 0, 0, "aws CLI or mc", "aws s3, mc cp", w=0.86, h=0.55)
    f.card("job", 2, 0, "backup tool", "restic, Velero", w=0.86, h=0.55)
    f.card("ep", 1, 1, "S3 endpoint", "AWS S3 or RustFS", style="accent", w=0.86, h=0.55)
    f.card("o1", 0, 2, "object", "backups/site1/a.tar", w=0.86, h=0.55)
    f.card("o2", 1, 2, "object", "backups/site1/b.tar", w=0.86, h=0.55)
    f.card("o3", 2, 2, "object", "reports/q3.pdf", w=0.86, h=0.55)
    f.arrow("cli", "ep", style="flow_acc", route="h")
    f.arrow("job", "ep", style="flow_acc", route="h")
    f.arrow("ep", "o1", route="h")
    f.arrow("ep", "o2", "PUT", style="flow_acc")
    f.arrow("ep", "o3", route="h")
    f.note(1.5, 0.16, "HTTPS: PUT GET LIST DELETE", anchor="middle")
    f.note(1.5, 2.76, "example-bucket is flat: a slash is part of the key, not a folder", anchor="middle")
    f.legend("accent", "the endpoint and the request path")
    f.legend("neutral", "clients and stored objects")
    f.legend("flow", "who connects to whom")
    return f
