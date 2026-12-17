"""Google Cloud CLI: how one gcloud command becomes an API call, and the separate ADC path."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How one gcloud command becomes an API call. "
        "1: you type a command such as gcloud compute instances list, with flags and CLOUDSDK_ environment variables. "
        "2: gcloud resolves its settings: a flag beats an environment variable, which beats the active configuration. "
        "3: gcloud picks a credential: an access token, a credential file, or the account you signed in with gcloud auth login. "
        "4: if impersonation is set, gcloud trades that credential for a short-lived service account token. "
        "5: gcloud sends an HTTPS request to the service API, such as compute.googleapis.com, which checks that the API "
        "is enabled in the project and that IAM allows the call. "
        "6: gcloud applies --filter and --format to the response, prints it, and exits 0 on success or non-zero on error. "
        "Separately, Terraform and the client libraries never read the gcloud sign-in; they read Application Default "
        "Credentials, a different file written by gcloud auth application-default login."),
        cell_w=158, cell_h=98, top=34)
    f.lane(0, "Shell")
    f.lane(1, "gcloud")
    f.lane(2, "Google")
    f.lane(3, "ADC")
    f.card("cmd", 0, 0, "Your command", "flags, env vars", style="accent")
    f.card("out", 3, 0, "Output", "stdout, exit code", style="accent")
    f.card("props", 0, 1, "Settings", "flag, env, config")
    f.card("cred", 1, 1, "Credential", "token or login")
    f.card("imp", 2, 1, "Impersonate", "optional")
    f.card("fmt", 3, 1, "Shape output", "--filter, --format")
    f.card("api", 2, 2, "Service API", "enabled? IAM?", style="accent")
    f.card("adc", 0, 3, "ADC file", "separate login", style="ghost")
    f.card("libs", 1, 3, "Terraform, SDKs", "client libraries", style="ghost")
    f.arrow("cmd", "props", "1")
    f.arrow("props", "cred", "2")
    f.arrow("cred", "imp", "3")
    f.arrow("imp", "api", "4 HTTPS", style="flow_acc")
    f.arrow("api", "fmt", "5", style="flow_acc")
    f.arrow("fmt", "out", "6", style="flow_acc")
    f.arrow("adc", "libs", "")
    f.arrow("libs", "api", "own token", style="dashed")
    f.legend("accent", "your command and its result")
    f.legend("flow_acc", "the request and response")
    f.legend("ghost", "a separate credential path")
    return f
