"""Python: where a project's packages live, and how uv builds the environment from the project files."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How a Python project gets its own environment. 1: uv sync reads the dependencies declared "
        "in pyproject.toml. 2: it writes the exact resolved versions to uv.lock, which you commit. "
        "3: it installs those versions into the project's .venv directory, which has its own "
        "site-packages folder and links to a base interpreter instead of copying it. The system "
        "Python belongs to the operating system and gets no project packages. Command-line tools "
        "such as ruff and mypy run through pipx or uvx, each in its own separate environment."),
        cell_w=190, cell_h=104, top=34)
    f.lane(0, "Project files")
    f.lane(1, "Tools")
    f.lane(2, "On the host")
    f.card("pyproj", 0, 0, "pyproject.toml", "deps you declare", w=0.82)
    f.card("lock", 1, 0, "uv.lock", "exact versions, commit", w=0.82)
    f.card("sync", 1, 1, "uv sync", "resolve and install", style="accent", w=0.82)
    f.card("uvx", 2, 1, "pipx / uvx", "one env per tool", w=0.82)
    f.card("sys", 0, 2, "System Python", "OS owns it, no pip", w=0.82)
    f.card("venv", 1, 2, ".venv", "own site-packages", style="accent", w=0.82)
    f.card("tools", 2, 2, "Tool envs", "ruff, mypy", w=0.82)
    f.arrow("pyproj", "sync", "1 read", route="v")
    f.arrow("sync", "lock", "2 write")
    f.arrow("sync", "venv", "3 install", style="flow_acc")
    f.arrow("venv", "sys", "links", style="dashed")
    f.arrow("uvx", "tools", "")
    f.note(1.92, 0.28, "dashed: .venv links to")
    f.note(1.92, 0.46, "an interpreter, no copy")
    f.legend("accent", "the project environment")
    f.legend("flow", "uv sync, in order")
    return f
